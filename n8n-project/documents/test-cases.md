# Bộ Kiểm thử Nghiệm thu MVP — n8n Local + Jira (`SCRUM`)

> **Ngày nghiệm thu Pha 1 (MVP):** 2026-12-10
> **Phạm vi:** Hạ tầng Docker + n8n 3.5.5, 5 Data Tables (`WF00`), WF09 (Error Monitoring), WF01 (Jira Issue Sync), WF02 (Deadline Reminder Email Digest), Unit Tests JS (`node --test`), Volume Backup.

---

## 1. Kiểm thử Môi trường (`ENV-01` → `ENV-05`)

| Mã | Hạng mục kiểm thử | Kết quả mong đợi | Trạng thái | Ghi chú / Bằng chứng |
|---|---|---|---|---|
| `ENV-01` | Khởi chạy Docker (`docker compose up -d`) | Container `n8n-jira-local` ở trạng thái `Up` | **PASS** | `n8nio/n8n:latest` (v3.5.5), cổng `5678` |
| `ENV-02` | Truy cập `http://localhost:5678/healthz` | HTTP `200 {"status":"ok"}` | **PASS** | Xác nhận trước & sau recreate |
| `ENV-03` | Khởi động lại container | Tài khoản Owner & DB vẫn còn | **PASS** | `database.sqlite` lưu trong volume |
| `ENV-04` | Kiểm tra Docker Volume | `n8n_jira_local_data` gắn vào `/home/node/.n8n` | **PASS** | `docker volume inspect` hợp lệ |
| `ENV-05` | Xem Docker Logs | Đọc được log khởi động & migration sạch | **PASS** | Đã cập nhật `N8N_WEBHOOK_URL` |

---

## 2. Kiểm thử Tích hợp Jira Cloud (`JIRA-01` → `JIRA-06`)

| Mã | Hạng mục kiểm thử | Kết quả mong đợi | Trạng thái | Ghi chú / Bằng chứng |
|---|---|---|---|---|
| `JIRA-01` | Basic Auth (`Jira Cloud - SCRUM`) hợp lệ | Gọi `/rest/api/3/search/jql` trả về HTTP 200 | **PASS** | Kết nối thành công `quanlyduan01.atlassian.net` |
| `JIRA-03` | JQL `project = SCRUM ORDER BY updated ASC` | Trả về danh sách Issue của dự án `SCRUM` | **PASS** | Chuẩn hóa đầy đủ 16 cột |
| `JIRA-05` | Kết quả nhiều trang (`nextPageToken`) | Vòng lặp `IF - Has Next Page` lấy đủ các trang | **PASS** | Thực tế đã lặp qua 2 trang thành công trong 5.3s |
| `JIRA-06` | Issue cập nhật trên Jira | Upsert cập nhật đúng bản ghi trong `Project_Issues` | **PASS** | Match theo `Issue_Key`, cập nhật `Sync_State` |

---

## 3. Kiểm thử Unit Tests Logic JS (`node --test`)

| Test Suite | Số lượng test | Kết quả |
|---|---|---|
| `n8n-project/scripts/logic/logic.test.js` (`jira-sync.js`, `deadline-reminder.js`, `error-monitor.js`) | 6 / 6 | **PASS** |

---

## 4. Kiểm thử Workflow MVP (`WF00`, `WF09`, `WF01`, `WF02`)

| Mã | Workflow | Tình huống | Kết quả mong đợi | Trạng thái |
|---|---|---|---|---|
| `WF00-01` | `WF00_Setup_DataTables.json` | Chạy 1 lần tạo 5 bảng + seed Trưởng nhóm | Tạo đủ 5 Data Tables & 1 dòng `Lead` | **PASS** |
| `WF09-01` | `WF09_Error_Monitor.json` | Kích hoạt Error Trigger | Ghi `Workflow_Error_Log` & gửi email `[n8n ERROR]` (`accepted: taolahieu1503@gmail.com`) | **PASS** |
| `WF01-01` | `WF01_Jira_Sync.json` | Đồng bộ lần đầu (`Sync_State` trống) | Kéo đủ toàn bộ Issue `SCRUM`, lưu `Sync_State = SUCCESS` | **PASS** |
| `WF01-03` | `WF01_Jira_Sync.json` | Chạy lại lần 2 liên tiếp | Không tạo bản ghi trùng trong `Project_Issues` & `Sync_State` | **PASS** |
| `WF02-01` | `WF02_Deadline_Reminder.json` | Nhắc hạn task cá nhân & task gắn label `team` | Gom 1 email HTML/người nhận, gắn link mở thẳng Jira | **PASS** |
| `WF02-02` | `WF02_Deadline_Reminder.json` | Task trống Assignee (không có label `team`) | Báo `UNASSIGNED` về Trưởng nhóm (`Role = Lead`) | **PASS** |
| `WF02-03` | `WF02_Deadline_Reminder.json` | Task đã `Done` hoặc chạy lại lần 2 cùng ngày | Bỏ qua `Done`; `Notification_Log` chặn gửi trùng | **PASS** |

---

## 5. Kiểm thử Sao lưu & Bảo mật Git

| Hạng mục | Lệnh kiểm chứng | Trạng thái |
|---|---|---|
| Sao lưu Docker Volume | `powershell -ExecutionPolicy Bypass -File n8n-project/scripts/backup-volume.ps1` | **PASS** |
| Không lộ `.env` và `backups/volume/` lên Git | `git check-ignore -v` & `git status` | **PASS** |

