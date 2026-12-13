# Hướng dẫn Cấu hình, Vận hành & Khôi phục n8n Local + Jira

> **Dự án Jira:** `https://quanlyduan01.atlassian.net` (`SCRUM`, Board `1`)
> **Môi trường:** Docker Compose (`n8n-project/compose.yaml`), cổng `5678`, múi giờ `Asia/Ho_Chi_Minh`

---

## 1. Cấu hình Credentials trong n8n (`Settings → Credentials → Add credential`)

### 1.1. Jira Cloud (`HTTP Basic Auth`)
1. Chọn loại credential: **Basic Auth** (`HTTP Basic Auth`).
2. Đặt tên chính xác: **`Jira Cloud - SCRUM`**
3. Điền thông tin:
   - **User:** Email tài khoản Atlassian có quyền truy cập dự án `SCRUM`.
   - **Password:** Atlassian API Token — tạo tại https://id.atlassian.com/manage-profile/security/api-tokens (*Create API token* → đặt tên `n8n-local` → copy dán vào).
4. Bấm **Save**.

### 1.2. Gmail SMTP (`SMTP`)
1. Chọn loại credential: **SMTP**.
2. Đặt tên chính xác: **`Gmail SMTP - Project Bot`**
3. Điền thông tin:
   - **User:** Email Gmail dùng để gửi thông báo.
   - **Password:** **App Password 16 ký tự** (vào https://myaccount.google.com/security → bật *2-Step Verification* → tìm *App passwords* → tạo mật khẩu mới tên `n8n-local` → copy 16 ký tự bỏ dấu cách).
   - **Host:** `smtp.gmail.com`
   - **Port:** `465`
   - **SSL/TLS:** `ON` (bật)
4. Bấm **Save**.

---

## 2. Tạo 5 bảng Data Table trong n8n (`Data tables` trên thanh menu trái)

> **Quan trọng:** Giữ đúng chính tả và chữ hoa/thường của tên bảng & tên cột để WF01, WF02, WF09 khớp 100%.

### Bảng 1: `Project_Issues`
| Tên cột | Kiểu (Type) | Ghi chú |
|---|---|---|
| `Issue_Key` | String | Khóa định danh duy nhất (VD: `SCRUM-12`) |
| `Summary` | String | Tên công việc |
| `Issue_Type` | String | Epic / Story / Task / Bug / Sub-task |
| `Status` | String | Trạng thái hiện tại trên Jira |
| `Status_Category` | String | `To Do`, `In Progress`, `Done` |
| `Assignee_ID` | String | Atlassian Account ID |
| `Assignee_Name` | String | Tên hiển thị người thực hiện |
| `Labels` | String | Danh sách label nối bằng dấu phẩy (VD: `team,backend`) |
| `Priority` | String | Mức ưu tiên |
| `Due_Date` | String | Hạn hoàn thành (`YYYY-MM-DD`) |
| `Sprint_ID` | String | Mã Sprint |
| `Sprint_Name` | String | Tên Sprint |
| `Parent_Key` | String | Mã Issue cha |
| `Created_At` | String | Thời điểm tạo (`Asia/Ho_Chi_Minh`) |
| `Updated_At` | String | Thời điểm cập nhật gần nhất |
| `Synced_At` | String | Thời điểm n8n đồng bộ gần nhất |

### Bảng 2: `Team_Members`
| Tên cột | Kiểu (Type) | Ghi chú |
|---|---|---|
| `Assignee_ID` | String | Atlassian Account ID (VD: `712020:e6a03628-...`) |
| `Member_Name` | String | Họ tên thành viên |
| `Email` | String | Email nhận thông báo |
| `Role` | String | `Lead` (Trưởng nhóm) hoặc `Member` |
| `Active` | Boolean | `true` (đang hoạt động) / `false` |

> **Cách lấy `Assignee_ID` nhanh:** Mở Jira Board → lọc theo từng thành viên trên thanh filter, nhìn tham số `assignee=...` trên URL (đoạn sau `assignee%3D`, đổi `%3A` thành `:`), hoặc chạy WF01 lần đầu rồi copy trực tiếp từ cột `Assignee_ID` của bảng `Project_Issues`.

### Bảng 3: `Sync_State`
| Tên cột | Kiểu (Type) | Ghi chú |
|---|---|---|
| `Workflow_Key` | String | VD: `WF01`, `WF04` |
| `Last_Successful_Sync` | String | Mốc ISO gần nhất đồng bộ thành công |
| `Last_Run_Status` | String | `SUCCESS` / `FAILED` |
| `Updated_At` | String | Thời điểm cập nhật bản ghi |

### Bảng 4: `Notification_Log`
| Tên cột | Kiểu (Type) | Ghi chú |
|---|---|---|
| `Notification_Key` | String | Khóa chống gửi trùng (`SCRUM-12\|DUE_1D\|2026-12-10`) |
| `Issue_Key` | String | Mã Issue |
| `Notification_Type` | String | `DUE_3D`, `DUE_1D`, `OVERDUE`, `UNASSIGNED` |
| `Recipient` | String | Email người nhận |
| `Sent_At` | String | Thời điểm gửi |
| `Result` | String | `SENT` / `FAILED` |

### Bảng 5: `Workflow_Error_Log`
| Tên cột | Kiểu (Type) | Ghi chú |
|---|---|---|
| `Workflow_Name` | String | Tên Workflow gặp lỗi |
| `Execution_ID` | String | Mã lần chạy bị lỗi |
| `Node_Name` | String | Tên Node phát sinh lỗi |
| `Error_Message` | String | Nội dung lỗi |
| `Created_At` | String | Thời điểm xảy ra lỗi |
| `Resolved_Status` | String | `OPEN` / `RESOLVED` |
| `Execution_URL` | String | Link mở Execution trên `http://localhost:5678` |

> **Khởi tạo nhanh 1 click:** Thay vì tạo tay 5 bảng trên, bạn có thể import và bấm *Execute workflow* file `n8n-project/backups/workflows/WF00_Setup_DataTables.json` — hệ thống sẽ tự tạo đủ cả 5 bảng đúng tên cột và thêm sẵn dòng Trưởng nhóm vào `Team_Members`.

---

## 2.5. Thứ tự Import Workflow MVP (`n8n-project/backups/workflows/`)
1. `WF00_Setup_DataTables.json` — chạy 1 lần duy nhất để tạo 5 bảng Data Table.
2. `WF09_Error_Monitor.json` — chọn Credential `Gmail SMTP - Project Bot`, **Save & Publish** *(không gắn Error Workflow cho chính WF09)*.
3. `WF01_Jira_Sync.json` — chọn Credential `Jira Cloud - SCRUM`, gắn *Settings → Error Workflow = WF09*, **Save & Publish**.
4. `WF02_Deadline_Reminder.json` — chọn Credential `Gmail SMTP - Project Bot`, gắn *Settings → Error Workflow = WF09*, **Save & Publish**.

---

## 3. Quy ước vận hành trên Jira
- **Task giao cho cả nhóm:** Gắn label `team` lên Issue → WF02 gửi email cho toàn bộ thành viên `Active = true` trong `Team_Members`.
- **Task giao cho cá nhân:** Chọn `Assignee` cụ thể (không gắn label `team`) → WF02 gửi riêng 1 email tổng hợp cho thành viên đó.
- **Task chưa phân công:** Trống `Assignee` và không có label `team` → WF02 báo về email có `Role = Lead`.

---

## 4. Lệnh vận hành, Sao lưu & Khôi phục

```powershell
# Khởi chạy / Dừng / Khởi động lại n8n
docker compose -f n8n-project/compose.yaml up -d
docker compose -f n8n-project/compose.yaml down
docker compose -f n8n-project/compose.yaml restart

# Xem log
docker logs --tail 50 n8n-jira-local

# Sao lưu Docker Volume
powershell -ExecutionPolicy Bypass -File n8n-project/scripts/backup-volume.ps1

# Khôi phục Docker Volume từ bản sao lưu
powershell -ExecutionPolicy Bypass -File n8n-project/scripts/restore-volume.ps1 -ArchivePath "n8n-project\backups\volume\<ten-file>.tar.gz"
```

> **Lưu ý bảo mật:** Luôn giữ bản sao an toàn của `N8N_ENCRYPTION_KEY` trong `n8n-project/.env` (không commit lên Git). Nếu mất khóa này khi khôi phục sang máy mới, n8n sẽ không giải mã được Credentials đã lưu.

---

## 5. Cấu hình Google Sheets Sync (Pha 2 — Task 9 / `WF01B`)

1. **Tạo Google Service Account:**
   - Vào https://console.cloud.google.com → chọn/tạo Project → **APIs & Services → Enable APIs** → bật **Google Sheets API**.
   - Vào **IAM & Admin → Service Accounts → Create Service Account** (VD: `n8n-jira-sync`) → vào tab **Keys → Add Key → Create new key (JSON)** để tải file khóa.
2. **Chia sẻ quyền cho file Google Sheet kế hoạch:**
   - Mở file Google Sheet (`1zuW8drO8P3YxrlUX7UO4D8zky-wjWgFYIdccRc8Hxxw`) → bấm **Share** → dán email `...@...iam.gserviceaccount.com` của Service Account với quyền **Editor**.
3. **Tạo tab `Jira_Sync` trên Google Sheet:**
   - Tạo 1 tab mới tên chính xác **`Jira_Sync`** và dán 12 tiêu đề cột vào **Dòng 1** (`A1:L1`):
     `Issue_Key`, `Summary`, `Issue_Type`, `Status`, `Status_Category`, `Assignee_Name`, `Labels`, `Priority`, `Due_Date`, `Sprint_Name`, `Updated_At`, `Synced_At`
   - Ở tab Plan chính của bạn, chỉ cần dùng công thức tại cột Status (giả sử cột `A` chứa `SCRUM-xx`):
     `=IFERROR(XLOOKUP(A2, Jira_Sync!$A:$A, Jira_Sync!$D:$D), "")`
4. **Tạo Credential trong n8n:**
   - `Credentials → Add credential` → tìm **`Google Service Account`** → đặt tên **`Google Service Account - Plan Sheet`** → điền `Service Account Email` và `Private Key` từ file JSON tải về → **Save**.
5. **Import `WF01B_GoogleSheets_Sync.json`:**
   - Chọn Credential **`Google Service Account - Plan Sheet`** trong node `Google Sheets - Append or Update Jira_Sync`.
   - Gắn *Settings → Error Workflow = WF09* → **Save & Publish** → bấm **Execute workflow** để kiểm thử.

