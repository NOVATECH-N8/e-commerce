# Thiết kế Hệ thống Tự động hóa Quản lý Dự án n8n Local + Jira (MVP & Lộ trình Mở rộng)

> **Ngày chốt thiết kế:** 2026-12-10
> **Cơ sở tham chiếu:** `Ke_hoach_trien_khai_n8n_Jira.md`
> **Kiến trúc đã chọn:** Phương án 1 — Data-Table Hub + Gom Email theo người nhận (Digest)
> **Chiến lược triển khai:** MVP cuốn chiếu (Pha 1: Hạ tầng + WF01 + WF02 + WF09 → Pha 2: Google Sheets + WF03–WF08)

---

## 1. Thông số Dự án & Môi trường đã xác nhận

| Hạng mục | Giá trị đã chốt |
|---|---|
| Nền tảng Jira | Jira Cloud — `https://quanlyduan01.atlassian.net` |
| Project Key & Board | `SCRUM` / Scrum Board ID `1` |
| Hạ tầng chạy | Windows + Docker Desktop (đã cài sẵn), thư mục đặt ngay trong repo: `n8n-project/` |
| Image n8n | `n8nio/n8n:latest`, cổng `5678`, múi giờ `Asia/Ho_Chi_Minh`, named volume `n8n_data` |
| Lưu trữ dữ liệu phụ trợ | **n8n Data Tables** (5 bảng, không cần database ngoài) |
| Kênh thông báo | **Gmail SMTP** (App Password 16 ký tự) |
| Lịch chạy chính | Thứ 2 & Thứ 6 hằng tuần (WF01: `08:00`, WF02: `08:05`) |
| Quy tắc phân loại task nhóm (WF02) | Gắn label `team` → gửi cả nhóm; có `Assignee` (không có label `team`) → gửi riêng thành viên; trống `Assignee` và không có label `team` → `UNASSIGNED`, gửi Trưởng nhóm |
| Ngưỡng cảnh báo đình trệ (WF06 - Pha 2) | 2 ngày (Theo dõi) / 4 ngày (Cảnh báo) tính theo **ngày làm việc** (bỏ Thứ 7, CN) |
| Tích hợp GitHub (WF04 - Pha 2) | **Polling GitHub API** (không cần mở cổng/tunnel ở Local) |
| Đồng bộ Google Sheet kế hoạch (Pha 2) | Đồng bộ 1 chiều `Jira → n8n → Google Sheets` (`1zuW8drO8P3YxrlUX7UO4D8zky-wjWgFYIdccRc8Hxxw`) qua Google Service Account |

---

## 2. Cấu trúc thư mục trong Repo

```text
n8n-project/
├── compose.yaml                 # Docker Compose chạy n8n Local
├── .env.example                 # Mẫu cấu hình biến môi trường (commit lên git)
├── .env                         # Biến môi trường thật gồm N8N_ENCRYPTION_KEY (gitignored)
├── scripts/
│   ├── logic/                   # Các hàm JS chuẩn hóa/nghiệp vụ cho Code Node (có unit test)
│   ├── backup-volume.ps1        # Script sao lưu Docker Volume
│   └── restore-volume.ps1       # Script khôi phục Docker Volume
├── backups/
│   ├── workflows/               # File JSON xuất từ n8n (WF01..WF09)
│   └── volume/                  # File nén backup volume (gitignored)
└── documents/
    ├── setup-and-operations.md  # Hướng dẫn cài đặt, Credentials, vận hành & khôi phục
    └── test-cases.md            # Bảng kiểm thử nghiệm thu
```

**Bảo mật Git (`.gitignore`):**
- Giữ ignore `.env` / `**/.env`, cho phép commit `!n8n-project/.env.example`.
- Bỏ qua `n8n-project/backups/volume/` để không đẩy dữ liệu nhạy cảm/file nặng lên Git.

---

## 3. Mô hình dữ liệu (5 n8n Data Tables)

1. **`Project_Issues`** *(Khóa duy nhất: `Issue_Key`)*
   - `Issue_Key`, `Summary`, `Issue_Type`, `Status`, `Status_Category`, `Assignee_ID`, `Assignee_Name`, `Labels` *(chuỗi ngăn cách dấu phẩy, ví dụ `team,backend`)*, `Priority`, `Due_Date`, `Sprint_ID`, `Sprint_Name`, `Parent_Key`, `Created_At`, `Updated_At`, `Synced_At`.
2. **`Team_Members`** *(Khóa duy nhất: `Assignee_ID`)*
   - `Assignee_ID` (Atlassian Account ID), `Member_Name`, `Email`, `Role` (`Lead` | `Member`), `Active` (`true` | `false`).
3. **`Sync_State`** *(Khóa duy nhất: `Workflow_Key`)*
   - `Workflow_Key` (`WF01`, `WF04`...), `Last_Successful_Sync`, `Last_Run_Status`, `Updated_At`.
4. **`Notification_Log`** *(Khóa duy nhất: `Notification_Key`)*
   - `Notification_Key` (`<Issue_Key>|<Notification_Type>|<YYYY-MM-DD>`), `Issue_Key`, `Notification_Type`, `Recipient`, `Sent_At`, `Result`.
5. **`Workflow_Error_Log`**
   - `Workflow_Name`, `Execution_ID`, `Node_Name`, `Error_Message`, `Created_At`, `Resolved_Status`.

---

## 4. Thiết kế Luồng 3 Workflow MVP (Pha 1)

### 4.1. WF01 — Jira Issue Synchronization
- **Trigger:** `Schedule Trigger` (`0 8 * * 1,5` — 08:00 Thứ 2 & Thứ 6) + `Manual Trigger`.
- **API:** `POST https://quanlyduan01.atlassian.net/rest/api/3/search/jql` với cơ chế phân trang `nextPageToken` (tránh endpoint `/rest/api/3/search` đã bị Jira Cloud deprecate).
- **Đồng bộ tăng dần:** Đọc `Sync_State` (`WF01`). Nếu chưa có mốc → `project = SCRUM ORDER BY updated ASC`; nếu đã có mốc → trừ lùi 10 phút overlap rồi truy vấn `project = SCRUM AND updated >= "<mốc>" ORDER BY updated ASC`.
- **Đầu ra:** Upsert `Project_Issues` theo `Issue_Key` và cập nhật `Sync_State`.

### 4.2. WF02 — Deadline Reminder (Email Digest)
- **Trigger:** `Schedule Trigger` (`5 8 * * 1,5` — 08:05 Thứ 2 & Thứ 6) + `Manual Trigger`.
- **Nguồn dữ liệu:** Đọc `Project_Issues` (`Status_Category != Done`), `Team_Members` (`Active = true`), `Notification_Log` (ngày hiện tại).
- **Phân loại hạn (`Asia/Ho_Chi_Minh`):**
  - `diffDays < 0` → `OVERDUE`
  - `0 <= diffDays <= 1` → `DUE_1D`
  - `2 <= diffDays <= 3` → `DUE_3D`
- **Phân tuyến người nhận:**
  - `Labels` chứa `team` (case-insensitive) → **Cả nhóm** (mọi email trong `Team_Members`).
  - Không có `team` & có `Assignee_ID` → **Thành viên đó** (fallback Trưởng nhóm nếu chưa khai báo email trong `Team_Members`).
  - Không có `team` & trống `Assignee_ID` → `UNASSIGNED`, gửi **Trưởng nhóm** (`Role = Lead`).
- **Chống trùng & Gom email:** Lọc theo `Notification_Key` đã có trong `Notification_Log`, sau đó gom tất cả task cần nhắc của mỗi `Recipient` thành **1 email HTML duy nhất**, gửi qua Gmail SMTP và ghi `Notification_Log`.

### 4.3. WF09 — Workflow Error Monitoring
- **Trigger:** `Error Trigger` (gắn trong *Settings → Error Workflow* của WF01, WF02 và các WF Pha 2; **không** tự gắn lên chính WF09).
- **Xử lý:** Chuẩn hóa `Workflow_Name`, `Execution_ID`, `Node_Name`, `Error_Message`, `Created_At`, `Resolved_Status = OPEN` → ghi `Workflow_Error_Log` → gửi email báo Trưởng nhóm kèm link `http://localhost:5678/workflow/<id>/executions/<executionId>`.

---

## 5. Lộ trình Pha 2 (Mở rộng sau khi MVP ổn định)
1. **Google Sheets Sync:** Gắn bước đồng bộ 1 chiều sang Google Sheet (`1zuW8drO8P3YxrlUX7UO4D8zky-wjWgFYIdccRc8Hxxw`) qua Google Service Account (tab `Jira_Sync` hoặc đối chiếu cột `Issue_Key`).
2. **WF03 — Sprint Progress Tracking:** Lấy Sprint Active từ Board `1` (`GET /rest/agile/1.0/board/1/sprint?state=active`) và tổng hợp tỷ lệ hoàn thành gửi Email.
3. **WF05 — Assignment Monitoring & WF06 — Stalled Issue Alert:** Kiểm tra thiếu Assignee/Due Date/Priority và cảnh báo đình trệ 2/4 ngày làm việc (bỏ Thứ 7, CN).
4. **WF04 — GitHub–Jira Integration (Polling):** Quét PR qua GitHub API, trích `SCRUM-\d+`, comment link PR lên Jira Issue và chống comment trùng.
5. **WF07 — Project Report Generator & WF08 — Worklog Synchronization:** Báo cáo tổng hợp tuần/Sprint và tổng hợp Jira Worklog qua Email.

