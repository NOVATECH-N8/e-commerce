# n8n Local + Jira Automation Implementation Plan

> **For Antigravity:** REQUIRED WORKFLOW: Use `.agent/workflows/execute-plan.md` to execute this plan in single-flow mode.

**Goal:** Xây dựng hoàn chỉnh hệ thống tự động hóa quản lý dự án trên Jira Cloud (`SCRUM`, Board `1`) bằng n8n Local chạy Docker trong repo — chia làm **Pha 1 (MVP: Hạ tầng + 5 Data Tables + WF01, WF02, WF09)** và **Pha 2 (Google Sheets Sync + WF03, WF04, WF05, WF06, WF07, WF08)**.

**Architecture:** Đặt toàn bộ hạ tầng và bản sao lưu Workflow trong `n8n-project/` ngay tại repo. Dùng `n8nio/n8n:latest` với 5 n8n Data Tables (`Project_Issues`, `Team_Members`, `Sync_State`, `Notification_Log`, `Workflow_Error_Log`) làm trung tâm dữ liệu. Các hàm xử lý nghiệp vụ trong n8n Code Node được viết tách thành module JS có unit test (`node --test`) trước khi nhúng vào Workflow JSON để đảm bảo độ chính xác và dễ bảo trì.

**Tech Stack:** Docker Desktop, Docker Compose, `n8nio/n8n:latest`, Jira Cloud REST API v3 (`/rest/api/3/search/jql`, `/rest/agile/1.0`), Gmail SMTP (App Password), Node.js built-in test runner (`node --test`), GitHub REST API (Pha 2), Google Sheets API / Service Account (Pha 2).

---

## PHẦN I — PHA 1 (MVP): HẠ TẦNG, DỮ LIỆU & 3 WORKFLOW CỐT LÕI (WF01, WF02, WF09)

---

### Task 1: Cấu hình `.gitignore` & Khởi tạo hạ tầng `n8n-project/`

**Files:**
- Modify: `.gitignore`
- Create: `n8n-project/compose.yaml`
- Create: `n8n-project/.env.example`
- Create: `n8n-project/backups/workflows/.gitkeep`
- Create: `n8n-project/scripts/backup-volume.ps1`
- Create: `n8n-project/scripts/restore-volume.ps1`

**Step 1: Cập nhật `.gitignore` để bảo vệ bí mật và cho phép commit `.env.example`**

Thêm vào cuối file `.gitignore`:
```gitignore
# n8n Local automation
!n8n-project/.env.example
n8n-project/.env
n8n-project/backups/volume/
```

**Step 2: Tạo `n8n-project/.env.example`**

```env
# Múi giờ chuẩn Việt Nam
GENERIC_TIMEZONE=Asia/Ho_Chi_Minh
TZ=Asia/Ho_Chi_Minh

# Khóa mã hóa Credentials của n8n (Tạo chuỗi ngẫu nhiên >= 32 ký tự trước khi chạy lần đầu)
# PowerShell: -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object {[char]$_})
N8N_ENCRYPTION_KEY=CHANGE_ME_TO_A_32_CHAR_RANDOM_SECRET

# Cổng chạy Local
N8N_PORT=5678
N8N_HOST=localhost
N8N_PROTOCOL=http

# Thông số dự án Jira (tham chiếu)
JIRA_BASE_URL=https://quanlyduan01.atlassian.net
JIRA_PROJECT_KEY=SCRUM
JIRA_BOARD_ID=1
```

**Step 3: Tạo `n8n-project/compose.yaml`**

```yaml
services:
  n8n:
    image: n8nio/n8n:latest
    container_name: n8n-jira-local
    restart: unless-stopped
    ports:
      - "${N8N_PORT:-5678}:5678"
    environment:
      - GENERIC_TIMEZONE=${GENERIC_TIMEZONE:-Asia/Ho_Chi_Minh}
      - TZ=${TZ:-Asia/Ho_Chi_Minh}
      - N8N_HOST=${N8N_HOST:-localhost}
      - N8N_PORT=5678
      - N8N_PROTOCOL=${N8N_PROTOCOL:-http}
      - WEBHOOK_URL=http://${N8N_HOST:-localhost}:${N8N_PORT:-5678}/
      - N8N_ENCRYPTION_KEY=${N8N_ENCRYPTION_KEY}
      - N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=true
    volumes:
      - n8n_data:/home/node/.n8n

volumes:
  n8n_data:
    name: n8n_jira_local_data
```

**Step 4: Tạo script sao lưu & khôi phục Docker Volume**

`n8n-project/scripts/backup-volume.ps1`:
```powershell
$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = Join-Path $PSScriptRoot "..\backups\volume"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$resolvedBackupDir = (Resolve-Path $backupDir).Path
$archiveName = "n8n_data_$timestamp.tar.gz"

docker run --rm `
  -v n8n_jira_local_data:/data:ro `
  -v "${resolvedBackupDir}:/backup" `
  alpine tar czf "/backup/$archiveName" -C /data .

if ($LASTEXITCODE -ne 0) { throw "Backup failed with exit code $LASTEXITCODE" }
Write-Host "Backup created: $resolvedBackupDir\$archiveName"
```

`n8n-project/scripts/restore-volume.ps1`:
```powershell
param(
  [Parameter(Mandatory=$true)]
  [string]$ArchivePath
)
$ErrorActionPreference = "Stop"
$resolvedArchive = (Resolve-Path $ArchivePath).Path
$archiveDir = Split-Path $resolvedArchive -Parent
$archiveFile = Split-Path $resolvedArchive -Leaf

docker compose -f (Join-Path $PSScriptRoot "..\compose.yaml") down
docker run --rm `
  -v n8n_jira_local_data:/data `
  -v "${archiveDir}:/backup:ro" `
  alpine sh -c "rm -rf /data/* && tar xzf /backup/$archiveFile -C /data"

if ($LASTEXITCODE -ne 0) { throw "Restore failed with exit code $LASTEXITCODE" }
Write-Host "Restored volume from $resolvedArchive. Run 'docker compose up -d' to start n8n."
```

**Step 5: Kiểm tra cú pháp Docker Compose**

Run: `docker compose -f n8n-project/compose.yaml --env-file n8n-project/.env.example config`
Expected: Xuất ra cấu hình YAML hợp lệ, exit code `0`.

**Step 6: Commit**

```powershell
git add .gitignore n8n-project/compose.yaml n8n-project/.env.example n8n-project/backups/workflows/.gitkeep n8n-project/scripts/backup-volume.ps1 n8n-project/scripts/restore-volume.ps1
git commit -m "chore(n8n): scaffold docker compose, env template, and volume backup scripts"
```

---

### Task 2: Khởi chạy n8n Local & Nghiệm thu Môi trường (`ENV-01` đến `ENV-05`)

**Files:**
- Local only (gitignored): `n8n-project/.env`

**Step 1: Tạo file `n8n-project/.env` với khóa mã hóa ngẫu nhiên**

Run (PowerShell):
```powershell
$key = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object {[char]$_})
(Get-Content n8n-project/.env.example) -replace 'CHANGE_ME_TO_A_32_CHAR_RANDOM_SECRET', $key | Set-Content n8n-project/.env
```
Expected: File `n8n-project/.env` được tạo, không hiển thị trong `git status`.

**Step 2: Khởi chạy container n8n (`ENV-01`)**

Run: `docker compose -f n8n-project/compose.yaml up -d`
Expected: Container `n8n-jira-local` ở trạng thái `Running`.

**Step 3: Kiểm tra Healthcheck, Volume & Logs (`ENV-02`, `ENV-04`, `ENV-05`)**

Run:
```powershell
docker ps --filter "name=n8n-jira-local"
docker volume inspect n8n_jira_local_data
Invoke-WebRequest -Uri http://localhost:5678/healthz -UseBasicParsing
docker logs --tail 30 n8n-jira-local
```
Expected: HTTP `200 OK` (`{"status":"ok"}`), volume `n8n_jira_local_data` tồn tại, log không có lỗi khởi động.

**Step 4: Tạo tài khoản Owner & Kiểm tra khởi động lại (`ENV-03`)**

1. Mở `http://localhost:5678` trên trình duyệt và tạo tài khoản Owner.
2. Chạy `docker compose -f n8n-project/compose.yaml restart`.
3. Tải lại `http://localhost:5678` và xác nhận tài khoản Owner vẫn đăng nhập được (không quay lại màn hình Setup).

---

### Task 3: Thiết lập Credentials (Jira Cloud + Gmail SMTP) & Tạo 5 n8n Data Tables

**Files:**
- Create: `n8n-project/documents/setup-and-operations.md` (tài liệu hướng dẫn chi tiết từng bước cấu hình Credentials và bảng)

**Step 1: Tạo Credentials trong UI n8n (`Settings → Credentials`)**

1. **Jira Cloud Basic Auth** (tên: `Jira Cloud - SCRUM`):
   - Credential Type: `HTTP Basic Auth`
   - User: Email tài khoản Atlassian có quyền đọc/ghi Project `SCRUM`.
   - Password: Atlassian API Token (tạo tại `https://id.atlassian.com/manage-profile/security/api-tokens`).
2. **Gmail SMTP** (tên: `Gmail SMTP - Project Bot`):
   - Credential Type: `SMTP`
   - Host: `smtp.gmail.com`, Port: `465`, SSL/TLS: `ON`
   - User: Email Gmail gửi thông báo
   - Password: App Password 16 ký tự (tạo trong Google Account → Security → 2-Step Verification → App passwords).

**Step 2: Tạo 5 bảng Data Table trong UI n8n (`Data Tables`)**

Tạo đúng tên bảng và các cột sau:
1. **`Project_Issues`**: `Issue_Key`, `Summary`, `Issue_Type`, `Status`, `Status_Category`, `Assignee_ID`, `Assignee_Name`, `Labels`, `Priority`, `Due_Date`, `Sprint_ID`, `Sprint_Name`, `Parent_Key`, `Created_At`, `Updated_At`, `Synced_At`
2. **`Team_Members`**: `Assignee_ID`, `Member_Name`, `Email`, `Role`, `Active`
   - Nhập sẵn danh sách thành viên nhóm (gồm 1 dòng `Role = Lead` và các dòng `Role = Member`, `Active = true`).
3. **`Sync_State`**: `Workflow_Key`, `Last_Successful_Sync`, `Last_Run_Status`, `Updated_At`
4. **`Notification_Log`**: `Notification_Key`, `Issue_Key`, `Notification_Type`, `Recipient`, `Sent_At`, `Result`
5. **`Workflow_Error_Log`**: `Workflow_Name`, `Execution_ID`, `Node_Name`, `Error_Message`, `Created_At`, `Resolved_Status`

**Step 3: Kiểm tra kết nối Jira (`JIRA-01`)**

Xác nhận từ PowerShell hoặc một HTTP Request node thử nghiệm gọi:
`POST https://quanlyduan01.atlassian.net/rest/api/3/search/jql` với body `{"jql": "project = SCRUM ORDER BY updated DESC", "maxResults": 5, "fields": ["summary","status","assignee","labels","duedate"]}`.
Expected: HTTP `200`, trả về mảng `issues` của dự án `SCRUM`.

---

### Task 4: Viết & Kiểm thử TDD Logic JavaScript cho Code Nodes (WF01, WF02, WF09)

**Files:**
- Create: `n8n-project/scripts/logic/jira-sync.js`
- Create: `n8n-project/scripts/logic/deadline-reminder.js`
- Create: `n8n-project/scripts/logic/error-monitor.js`
- Test: `n8n-project/scripts/logic/logic.test.js`

**Step 1: Viết failing tests trong `n8n-project/scripts/logic/logic.test.js`**

Viết unit test bằng `node:test` và `node:assert/strict` cho:
- `buildIncrementalJql(projectKey, lastSyncIso, overlapMinutes)`:
  - Không có `lastSyncIso` → `project = SCRUM ORDER BY updated ASC`.
  - Có `lastSyncIso` → trừ lùi 10 phút, định dạng `YYYY-MM-DD HH:mm` theo `Asia/Ho_Chi_Minh`.
- `normalizeJiraIssue(rawIssue, syncedAtIso)`:
  - Chuẩn hóa đầy đủ `Issue_Key`, `Summary`, `Status_Category`, `Labels` (nối bằng `,`), `Due_Date`, `Sprint_ID`, `Sprint_Name`, `Parent_Key`.
  - Trả về `null` nếu thiếu `key` hoặc `fields.summary`.
- `evaluateReminders(issues, teamMembers, sentKeysSet, todayYmd, jiraBaseUrl)`:
  - Bỏ qua issue có `Status_Category === 'Done'`.
  - Issue có label `team` (kể cả `Team`/`TEAM`) và `Due_Date` quá hạn → gửi cho **toàn bộ email active trong `teamMembers`**, mỗi người 1 key chống trùng.
  - Issue có `Assignee_ID` (không có label `team`) và còn 1 ngày → gửi riêng cho đúng email của thành viên đó; nếu 1 thành viên có 2 task → **gom thành 1 email HTML duy nhất**.
  - Issue trống `Assignee_ID` và không có label `team` → `UNASSIGNED`, gửi cho `Role === 'Lead'`.
  - Issue đã có `Notification_Key` trong `sentKeysSet` → không gửi lại.
- `normalizeErrorPayload(errorInput, createdAtIso)`:
  - Trích `Workflow_Name`, `Execution_ID`, `Node_Name`, `Error_Message`, `Resolved_Status = 'OPEN'`.

**Step 2: Chạy test để xác nhận FAIL**

Run: `node --test n8n-project/scripts/logic/logic.test.js`
Expected: FAIL vì chưa có file implementation.

**Step 3: Viết implementation tối thiểu trong `jira-sync.js`, `deadline-reminder.js`, `error-monitor.js`**

- Viết code thuần ES/CommonJS không phụ thuộc thư viện ngoài (để copy nguyên xi vào n8n Code Node được ngay).
- Mọi phép tính ngày đều chuẩn hóa theo múi giờ `+07:00` (`Asia/Ho_Chi_Minh`).

**Step 4: Chạy test để xác nhận PASS 100%**

Run: `node --test n8n-project/scripts/logic/logic.test.js`
Expected: Toàn bộ test cases PASS, exit code `0`.

**Step 5: Commit**

```powershell
git add n8n-project/scripts/logic/
git commit -m "feat(n8n): add tested business logic modules for WF01, WF02, and WF09"
```

---

### Task 5: Xây dựng & Kiểm thử WF09 — Workflow Error Monitoring

**Files:**
- Create: `n8n-project/backups/workflows/WF09_Error_Monitor.json`

**Step 1: Tạo file `WF09_Error_Monitor.json` chuẩn cấu trúc import n8n**

Luồng node:
1. `Error Trigger`
2. `Code — Normalize Error` (dùng logic từ `error-monitor.js`)
3. `Data Table — Insert Workflow_Error_Log`
4. `Data Table — Get Lead Email` (đọc `Team_Members` lọc `Role = Lead` và `Active = true`)
5. `Send Email (SMTP)` — tiêu đề `[n8n ERROR] {{ Workflow_Name }} — Execution #{{ Execution_ID }}`, nội dung gồm Node lỗi, thông báo lỗi, thời gian và link `http://localhost:5678/workflow/{{ workflowId }}/executions/{{ executionId }}`.

**Step 2: Import vào n8n UI, gán Credential `Gmail SMTP - Project Bot` & Activate**

- **Lưu ý bắt buộc:** Trong *Settings* của chính WF09, để trống mục *Error Workflow* để tránh vòng lặp cảnh báo vô hạn.

**Step 3: Kiểm thử (`WF09-01`)**

1. Tạo 1 workflow nháp nhỏ ném lỗi (`throw new Error('Test WF09')`), gán *Error Workflow = WF09*, chạy thử.
2. Xác nhận: có 1 bản ghi mới trong `Workflow_Error_Log` (`Resolved_Status = OPEN`) và Trưởng nhóm nhận được email cảnh báo.

**Step 4: Export lại JSON sạch & Commit**

```powershell
git add n8n-project/backups/workflows/WF09_Error_Monitor.json
git commit -m "feat(n8n): add WF09 workflow error monitoring"
```

---

### Task 6: Xây dựng & Kiểm thử WF01 — Jira Issue Synchronization

**Files:**
- Create: `n8n-project/backups/workflows/WF01_Jira_Sync.json`

**Step 1: Tạo file `WF01_Jira_Sync.json`**

Luồng node:
1. `Schedule Trigger` (`0 8 * * 1,5` — 08:00 Thứ 2 & Thứ 6) + `Manual Trigger`.
2. `Data Table — Read Sync_State` (tìm `Workflow_Key = WF01`).
3. `Code — Build JQL & Pagination Init` (dùng `buildIncrementalJql`, khởi tạo `nextPageToken = null`).
4. `HTTP Request — Jira Search JQL`:
   - `POST https://quanlyduan01.atlassian.net/rest/api/3/search/jql`
   - Auth: `Jira Cloud - SCRUM`
   - Body JSON: `{ "jql": ..., "maxResults": 100, "nextPageToken": ..., "fields": ["summary","issuetype","status","assignee","labels","priority","duedate","parent","created","updated","customfield_10020"] }` *(kiểm tra lại field Sprint thực tế trên `quanlyduan01` khi chạy test lần đầu)*.
   - Vòng lặp phân trang: kiểm tra `isLast === false && nextPageToken` → tiếp tục gọi trang kế tiếp và gom toàn bộ `issues`.
5. `Code — Normalize & Validate Issues` (dùng `normalizeJiraIssue`, lọc bỏ bản ghi thiếu `Issue_Key`/`Summary`).
6. `Data Table — Upsert Project_Issues` (match theo `Issue_Key`).
7. `Data Table — Upsert Sync_State` (`Workflow_Key = WF01`, `Last_Successful_Sync = now`, `Last_Run_Status = SUCCESS`).
8. Trong *Workflow Settings*, gán `Error Workflow = WF09`.

**Step 2: Import, cấu hình Credential & Kiểm thử (`JIRA-03..06`, `WF01-01..03`)**

1. Chạy tay lần 1: xác nhận `Project_Issues` có đủ Issue của dự án `SCRUM` và `Sync_State` lưu mốc thành công.
2. Chạy tay lần 2 (không sửa Jira): xác nhận số dòng trong `Project_Issues` không tăng thêm (không trùng).
3. Sửa `Summary` hoặc `Status` của 1 Issue trên Jira → chạy tay lần 3 → xác nhận đúng dòng đó trong `Project_Issues` được cập nhật.

**Step 3: Export JSON & Commit**

```powershell
git add n8n-project/backups/workflows/WF01_Jira_Sync.json
git commit -m "feat(n8n): add WF01 Jira issue synchronization workflow"
```

---

### Task 7: Xây dựng & Kiểm thử WF02 — Deadline Reminder (Email Digest)

**Files:**
- Create: `n8n-project/backups/workflows/WF02_Deadline_Reminder.json`

**Step 1: Tạo file `WF02_Deadline_Reminder.json`**

Luồng node:
1. `Schedule Trigger` (`5 8 * * 1,5` — 08:05 Thứ 2 & Thứ 6) + `Manual Trigger`.
2. Đọc song song/tuần tự 3 bảng:
   - `Data Table — Read Project_Issues` (lọc `Status_Category != Done`)
   - `Data Table — Read Team_Members` (`Active = true`)
   - `Data Table — Read Notification_Log` (lọc theo ngày hôm nay `YYYY-MM-DD`)
3. `Code — Classify, Route & Build Email Digests` (dùng `evaluateReminders` từ `deadline-reminder.js`):
   - Trả về danh sách `emailsToSend` (mỗi phần tử là 1 `recipientEmail`, `subject`, `htmlBody`, `logEntries[]`).
4. `IF — Has Emails To Send` (tránh lỗi khi không có task nào cần nhắc).
5. `Send Email (SMTP)` (Credential: `Gmail SMTP - Project Bot`) gửi từng email HTML digest.
6. `Code — Flatten Sent Logs` → `Data Table — Insert Notification_Log` (`Result = SENT`).
7. Trong *Workflow Settings*, gán `Error Workflow = WF09`.

**Step 2: Kiểm thử đủ 5 tình huống (`WF02-01..03` + kịch bản nhóm)**

Chuẩn bị dữ liệu test trên Jira (hoặc tạm trong `Project_Issues`):
1. Issue có label `team` sắp đến hạn (1 ngày) → **tất cả thành viên** nhận email nhắc việc.
2. 1 thành viên có **2 Issue** (1 quá hạn + 1 còn 3 ngày) → thành viên đó nhận **1 email duy nhất** liệt kê cả 2 Issue.
3. Issue trống `Assignee` và không có label `team` → **Trưởng nhóm** nhận email cảnh báo `UNASSIGNED`.
4. Issue trạng thái `Done` dù quá hạn → **không gửi email**.
5. Chạy lại WF02 lần 2 trong cùng ngày → `Notification_Log` chặn trùng, **0 email mới được gửi**.

**Step 3: Export JSON & Commit**

```powershell
git add n8n-project/backups/workflows/WF02_Deadline_Reminder.json
git commit -m "feat(n8n): add WF02 deadline reminder workflow with team/member routing and email digest"
```

---

### Task 8: Tài liệu Vận hành, Bộ Test Cases & Sao lưu Nghiệm thu MVP

**Files:**
- Create: `n8n-project/documents/setup-and-operations.md`
- Create: `n8n-project/documents/test-cases.md`

**Step 1: Hoàn thiện tài liệu cài đặt, vận hành và quy trình khôi phục**

Ghi rõ: cách tạo `.env`, chạy `docker compose up -d`, tạo Jira API Token & Gmail App Password, bảng ánh xạ `Team_Members`, quy ước gắn label `team` trên Jira, và quy trình chạy `backup-volume.ps1` / `restore-volume.ps1`.

**Step 2: Chạy thử sao lưu Docker Volume**

Run: `powershell -ExecutionPolicy Bypass -File n8n-project/scripts/backup-volume.ps1`
Expected: Tạo file `.tar.gz` trong `n8n-project/backups/volume/` (không hiện trong `git status`).

**Step 3: Cập nhật `docs/plans/task.md` và Commit hoàn tất Pha 1 (MVP)**

```powershell
git add n8n-project/documents/ docs/plans/task.md
git commit -m "docs(n8n): add MVP operations guide, test cases, and complete phase 1"
```

---

## PHẦN II — PHA 2: MỞ RỘNG GOOGLE SHEETS & CÁC WORKFLOW CÒN LẠI (WF03–WF08)

> Thực hiện tuần tự sau khi Pha 1 (MVP) chạy ổn định ít nhất 1–2 chu kỳ thực tế.

---

### Task 9: Đồng bộ 1 chiều Jira → Google Sheets Kế hoạch

**Files:**
- Modify: `n8n-project/backups/workflows/WF01_Jira_Sync.json` (hoặc tách `WF01B_GoogleSheets_Sync.json` gọi sau WF01)
- Modify: `n8n-project/documents/setup-and-operations.md`

**Step 1: Cấu hình Google Service Account**
- Tạo Service Account trên Google Cloud Console, bật Google Sheets API, tải JSON key.
- Share file Google Sheet (`1zuW8drO8P3YxrlUX7UO4D8zky-wjWgFYIdccRc8Hxxw`) quyền **Editor** cho email Service Account.
- Tạo Credential `Google Service Account` trong n8n.

**Step 2: Chuẩn bị tab đồng bộ trên Google Sheet**
- Tạo tab `Jira_Sync` gồm các cột: `Issue_Key`, `Summary`, `Status`, `Status_Category`, `Assignee_Name`, `Priority`, `Due_Date`, `Sprint_Name`, `Updated_At`, `Synced_At` (tab plan chính của nhóm dùng `XLOOKUP`/`VLOOKUP` theo `Issue_Key` để tự cập nhật cột Status mà không làm hỏng format/màu sắc thủ công).

**Step 3: Gắn node `Google Sheets — Append or Update Row` (matching column: `Issue_Key`)**
- Kiểm thử: đổi trạng thái 1 Issue trên Jira → chạy WF01 → cột `Status` trên Google Sheet tự cập nhật đúng dòng trong vòng vài giây, không tạo dòng trùng.

---

### Task 10: Xây dựng WF03 — Sprint Progress Tracking

**Files:**
- Create: `n8n-project/scripts/logic/sprint-tracking.js` (+ test trong `logic.test.js`)
- Create: `n8n-project/backups/workflows/WF03_Sprint_Tracking.json`

**Step 1: Viết & test hàm tổng hợp chỉ số Sprint**
- Tính: `Total`, `To Do`, `In Progress`, `Done`, `Blocked` (theo status hoặc label `blocked`), `Overdue`, `Completion Rate = Done / Total * 100`.

**Step 2: Xây dựng WF03**
- Trigger: `09:00` Thứ 2 & Thứ 6 (hoặc hằng ngày tùy chỉnh).
- `HTTP Request`: `GET https://quanlyduan01.atlassian.net/rest/agile/1.0/board/1/sprint?state=active`.
- Lấy danh sách Issue thuộc Sprint Active (`GET /rest/agile/1.0/sprint/{sprintId}/issue`) → tính chỉ số → gửi email tổng hợp tiến độ Sprint cho cả nhóm qua Gmail SMTP.
- Gán `Error Workflow = WF09`.

---

### Task 11: Xây dựng WF05 (Assignment Monitoring) & WF06 (Stalled Issue Alert — 2/4 ngày làm việc)

**Files:**
- Create: `n8n-project/scripts/logic/assignment-stalled.js` (+ test hàm `countBusinessDays` bỏ Thứ 7, CN trong `logic.test.js`)
- Create: `n8n-project/backups/workflows/WF05_Assignment_Monitor.json`
- Create: `n8n-project/backups/workflows/WF06_Stalled_Issue.json`

**Step 1: Viết & test logic**
- **WF05:** Quét `Project_Issues` chưa `Done` tìm Issue thiếu `Assignee` (không có label `team`), thiếu `Due_Date`, thiếu `Priority`, và thống kê số lượng task đang làm theo từng thành viên → gửi báo cáo cho Trưởng nhóm (không tự đổi Assignee).
- **WF06:** Tính số **ngày làm việc** từ `Updated_At` đến hiện tại (bỏ Thứ 7, CN): `> 2 ngày` (Theo dõi), `> 4 ngày` (Cảnh báo), `Blocked` hoặc quá hạn chưa `Done` (Cảnh báo cao). Kiểm tra `Notification_Log` chống gửi trùng → gửi email.

**Step 2: Import, gán `Error Workflow = WF09` & kiểm thử `WF05-01`, `WF06-01`**

---

### Task 12: Xây dựng WF04 — GitHub–Jira Integration (Polling GitHub API)

**Files:**
- Create: `n8n-project/scripts/logic/github-jira.js` (+ test trích regex `SCRUM-\d+` từ branch name / PR title / commit message trong `logic.test.js`)
- Create: `n8n-project/backups/workflows/WF04_GitHub_Jira.json`

**Step 1: Thiết lập Credential GitHub PAT**
- Tạo GitHub Fine-grained Personal Access Token (quyền đọc Pull Requests & Commits trên repo của nhóm).

**Step 2: Xây dựng WF04 (Polling)**
- Trigger: `Schedule Trigger` (mỗi 15 phút khi máy bật, hoặc theo lịch nhóm).
- Đọc `Sync_State` (`WF04`) → gọi GitHub API lấy danh sách Pull Requests cập nhật gần nhất.
- Trích `SCRUM-\d+` từ tên nhánh (`feature/SCRUM-12-...`) hoặc tiêu đề PR.
- Kiểm tra Issue tồn tại trên Jira + kiểm tra `Notification_Log` (khóa `PR#<number>|<state>`) để **chống tạo comment trùng**.
- Gọi `POST /rest/api/3/issue/{issueKey}/comment` ghi nhận link PR (khi mở PR và khi merge PR). Không tự chuyển Status khi chưa có quy tắc phê duyệt.
- Gán `Error Workflow = WF09` & kiểm thử `WF04-01`.

---

### Task 13: Xây dựng WF07 (Project Report) & WF08 (Worklog Sync) + Nghiệm thu Toàn hệ thống

**Files:**
- Create: `n8n-project/backups/workflows/WF07_Project_Report.json`
- Create: `n8n-project/backups/workflows/WF08_Worklog_Sync.json`

**Step 1: Xây dựng WF07 — Project Report Generator**
- Lịch chạy: Chiều Thứ 6 hằng tuần (`17:00`).
- Tổng hợp từ `Project_Issues` + Sprint Active: tổng số Issue theo trạng thái, số Issue quá hạn, khối lượng theo từng thành viên, danh sách rủi ro, link trực tiếp tới Jira Board `1` → gửi email báo cáo tuần cho cả nhóm.

**Step 2: Xây dựng WF08 — Worklog Synchronization**
- Gọi Jira Worklog API (`GET /rest/api/3/issue/{issueKey}/worklog`) cho các Issue cập nhật trong tuần (hoặc nhánh đọc CSV thay thế nếu nhóm dùng TimeKnot).
- Chống cộng trùng theo `Worklog_ID`, quy đổi giờ làm việc, nhóm theo thành viên & Issue → gửi email tổng hợp cuối tuần.

**Step 3: Kiểm thử toàn diện & Sao lưu bản Final**
- Chạy `node --test n8n-project/scripts/logic/logic.test.js` (toàn bộ test PASS).
- Chạy kiểm thử toàn bộ Test Cases (`ENV-01..05`, `JIRA-01..06`, `WF01..WF09`).
- Chạy `n8n-project/scripts/backup-volume.ps1` và commit toàn bộ 9 Workflow JSON vào `n8n-project/backups/workflows/`.

