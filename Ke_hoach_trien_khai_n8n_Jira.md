# KẾ HOẠCH TRIỂN KHAI HỆ THỐNG n8n TỰ ĐỘNG HÓA QUẢN LÝ DỰ ÁN VỚI JIRA

> **Phiên bản:** 1.0\
> **Môi trường:** n8n Local trên Windows + Docker Desktop\
> **Nền tảng quản lý dự án:** Jira\
> **Mức tự động hóa:** Full Automation\
> **Cơ sở tham khảo:** Tài liệu mẫu YUME -- *Hướng dẫn cài đặt, cấu hình
> và đồng bộ dữ liệu bằng n8n Local*\
> **Trạng thái:** Kế hoạch đề xuất; cần xác nhận cấu hình Jira và các
> dịch vụ tích hợp trước khi triển khai.

------------------------------------------------------------------------

## 1. Tổng quan dự án

### 1.1. Mục tiêu

Xây dựng hệ thống tự động hóa hỗ trợ quản lý dự án bằng n8n Local, tích
hợp với Jira để tự động thu thập, xử lý, đồng bộ và tổng hợp dữ liệu dự
án.

Hệ thống hướng đến các mục tiêu:

-   Giảm thao tác thủ công khi theo dõi công việc và tiến độ.
-   Tự động nhắc thành viên về công việc sắp đến hạn hoặc quá hạn.
-   Theo dõi tình trạng Sprint và cảnh báo nguy cơ chậm tiến độ.
-   Kiểm soát việc phân công công việc và các Issue thiếu thông tin.
-   Kết nối hoạt động phát triển trên GitHub với Issue Jira.
-   Tự động tổng hợp báo cáo ngày, tuần và Sprint.
-   Theo dõi thời gian làm việc thông qua Jira Worklog hoặc dữ liệu CSV.
-   Ghi nhận lỗi, hỗ trợ giám sát và khôi phục hệ thống.

### 1.2. Phạm vi triển khai

  -----------------------------------------------------------------------
  Hạng mục                            Phạm vi
  ----------------------------------- -----------------------------------
  Nền tảng tự động hóa                n8n Local

  Quản lý dự án                       Jira

  Môi trường chạy                     Windows + Docker Desktop

  Kết nối Jira                        Jira REST API

  Kích hoạt tự động                   Schedule Trigger; Webhook khi đáp
                                      ứng điều kiện mạng

  Quản lý dữ liệu phụ trợ             n8n Data Table; có thể mở rộng
                                      PostgreSQL/MySQL

  Thông báo                           Telegram hoặc Gmail, cần lựa chọn
                                      trước khi cấu hình

  Quản lý mã nguồn                    GitHub, nếu dự án có sử dụng

  Báo cáo                             n8n, CSV hoặc Google Sheets tùy nhu
                                      cầu

  Sao lưu                             Workflow JSON, Docker Compose,
                                      Docker Volume và tệp cấu hình
  -----------------------------------------------------------------------

### 1.3. Ngoài phạm vi ở giai đoạn đầu

-   Tự động thay đổi phân công thành viên dựa duy nhất trên số lượng
    Issue.
-   Tự động chuyển trạng thái Jira khi chưa có quy tắc nghiệp vụ được
    phê duyệt.
-   Tự động đóng Issue hoặc xóa dữ liệu.
-   Công khai n8n Local ra Internet khi chưa có phương án bảo mật.
-   Xây dựng dashboard BI độc lập.
-   Tự động đánh giá năng suất cá nhân chỉ dựa trên số lượng Task hoặc
    thời gian Worklog.

### 1.4. Nguyên tắc thiết kế

1.  **Jira là nguồn dữ liệu chính:** thông tin Issue, Sprint, trạng thái
    và người thực hiện được quản lý tại Jira.
2.  **n8n là bộ điều phối:** thực hiện truy xuất, chuẩn hóa, kiểm tra
    điều kiện, thông báo và tổng hợp.
3.  **Đồng bộ có kiểm soát:** sử dụng Issue Key làm định danh, có cơ chế
    chống trùng và xử lý phân trang.
4.  **Tự động hóa có giới hạn:** hành động làm thay đổi trạng thái hoặc
    dữ liệu quan trọng phải theo quy tắc đã được thống nhất.
5.  **Có khả năng truy vết:** lưu Execution ID, thời gian chạy và thông
    tin lỗi cần thiết.
6.  **Có thể khôi phục:** sao lưu Workflow JSON, cấu hình triển khai và
    dữ liệu n8n.

------------------------------------------------------------------------

## 2. Kiến trúc hệ thống

### 2.1. Kiến trúc logic

``` text
                  NGUỒN DỮ LIỆU
          +---------------------------+
          |                           |
       +------+                   +---------+
       | Jira |                   | GitHub |
       +------+                   +---------+
          |                           |
          +-------------+-------------+
                        |
              REST API / Webhook
                        |
                +---------------+
                |  n8n Local    |
                | Docker        |
                +---------------+
                        |
        +---------------+----------------+
        |               |                |
   Truy xuất        Xử lý dữ liệu    Điều kiện nghiệp vụ
   và đồng bộ       và tổng hợp       và cảnh báo
        |               |                |
        +---------------+----------------+
                        |
             +----------+-----------+
             |          |           |
          Jira API   Telegram/     Báo cáo
                     Gmail         CSV/Sheets
                        |
                +---------------+
                | Data Table    |
                | Log / State   |
                +---------------+
```

### 2.2. Thành phần triển khai

  Thành phần          Vai trò
  ------------------- ------------------------------------------------------
  Windows             Hệ điều hành chạy môi trường Local
  Docker Desktop      Quản lý Docker Engine và container
  Docker Compose      Khai báo cấu hình dịch vụ n8n
  n8n Local           Thực thi các Workflow
  Docker Volume       Duy trì dữ liệu n8n
  Jira REST API       Truy xuất và cập nhật dữ liệu Jira
  Jira Webhook        Gửi sự kiện đến n8n nếu có endpoint truy cập được
  GitHub Webhook      Gửi sự kiện Commit/PR nếu tích hợp GitHub
  Telegram/Gmail      Kênh thông báo
  Data Table          Lưu dữ liệu đồng bộ, trạng thái và nhật ký thông báo
  Google Sheets/CSV   Lưu báo cáo nếu được lựa chọn

### 2.3. Chiến lược nhận dữ liệu Jira

**Phương án mặc định: Polling API**

n8n chủ động truy vấn Jira theo lịch định kỳ. Đây là phương án phù hợp
với môi trường Local vì không cần Jira truy cập trực tiếp vào máy tính
cá nhân.

-   WF01 truy vấn các Issue được cập nhật.
-   Các Workflow báo cáo lấy dữ liệu theo lịch.
-   Dùng mốc đồng bộ thành công và cơ chế phân trang.
-   Dùng Issue Key để đối chiếu dữ liệu.

**Phương án mở rộng: Webhook**

Jira gửi sự kiện đến Webhook URL của n8n. Chỉ triển khai khi n8n có
HTTPS endpoint công khai hoặc một giải pháp mạng an toàn phù hợp.

Không sử dụng trực tiếp `http://localhost:5678` làm địa chỉ Webhook cho
Jira Cloud vì địa chỉ này không thể được truy cập từ Internet.

------------------------------------------------------------------------

## 3. Cấu trúc dữ liệu dùng chung

### 3.1. Bảng Project_Issues

  Trường            Kiểu đề xuất   Mô tả
  ----------------- -------------- ----------------------------------
  Issue_Key         Text           Khóa định danh, ví dụ PROJ-101
  Summary           Text           Tên công việc
  Issue_Type        Text           Epic, Story, Task, Bug, Sub-task
  Status            Text           Trạng thái hiện tại
  Status_Category   Text           To Do, In Progress, Done
  Assignee_ID       Text           ID người được giao
  Assignee_Name     Text           Tên người được giao
  Priority          Text           Mức ưu tiên
  Due_Date          Date/Text      Hạn hoàn thành
  Sprint_ID         Text           Mã Sprint
  Sprint_Name       Text           Tên Sprint
  Parent_Key        Text           Mã Issue cha
  Created_At        Date/Text      Ngày tạo
  Updated_At        Date/Text      Lần cập nhật gần nhất
  Synced_At         Date/Text      Lần đồng bộ gần nhất

**Khóa duy nhất:** `Issue_Key`.

### 3.2. Bảng Notification_Log

  Trường              Mô tả
  ------------------- ----------------------
  Notification_Key    Khóa chống gửi trùng
  Issue_Key           Mã Issue
  Notification_Type   Loại cảnh báo
  Recipient           Người nhận
  Sent_At             Thời gian gửi
  Result              Kết quả gửi

Ví dụ Notification Key:

``` text
PROJ-101|DUE_SOON|2026-12-10
PROJ-102|OVERDUE|2026-12-10
```

### 3.3. Bảng Workflow_Error_Log

  Trường            Mô tả
  ----------------- ---------------------
  Workflow_Name     Tên Workflow
  Execution_ID      Mã lần thực thi
  Node_Name         Node xảy ra lỗi
  Error_Message     Nội dung lỗi
  Created_At        Thời gian phát sinh
  Resolved_Status   Trạng thái xử lý

### 3.4. Bảng Sync_State

  Trường                 Mô tả
  ---------------------- ---------------------------------------
  Workflow_Key           Mã Workflow
  Last_Successful_Sync   Thời điểm đồng bộ thành công gần nhất
  Last_Run_Status        Kết quả lần chạy gần nhất
  Updated_At             Thời gian cập nhật

Bảng này giúp Workflow đồng bộ tiếp tục từ mốc đã lưu thay vì truy vấn
lại toàn bộ dữ liệu không cần thiết.

### 3.5. Nguyên tắc xử lý dữ liệu

-   Chuẩn hóa ngày giờ theo múi giờ `Asia/Ho_Chi_Minh`.
-   Không coi giá trị trống là trạng thái hợp lệ nếu trường bắt buộc
    phải có.
-   Kiểm tra dữ liệu đầu vào trước khi ghi.
-   Dùng Upsert hoặc quy trình kiểm tra tồn tại trước khi Insert.
-   Xử lý dữ liệu phân trang từ Jira API.
-   Không lưu API Token trong Data Table, Code Node hoặc nội dung thông
    báo.
-   Chỉ lưu thông tin cá nhân cần thiết cho mục đích quản lý dự án.

------------------------------------------------------------------------

## 4. Danh mục Workflow

  -----------------------------------------------------------------------
  Mã                Tên Workflow      Chức năng         Kích hoạt
  ----------------- ----------------- ----------------- -----------------
  WF01              Jira Issue        Đồng bộ Issue     Schedule Trigger
                    Synchronization   Jira              

  WF02              Deadline Reminder Nhắc hạn công     Hằng ngày
                                      việc              

  WF03              Sprint Progress   Theo dõi Sprint   Hằng ngày
                    Tracking                            

  WF04              GitHub -- Jira    Liên kết GitHub   Webhook
                    Integration       với Jira          

  WF05              Assignment        Theo dõi phân     Hằng ngày
                    Monitoring        công              

  WF06              Stalled Issue     Cảnh báo công     Hằng ngày
                    Alert             việc đình trệ     

  WF07              Project Report    Tạo báo cáo dự án Hằng ngày/tuần
                    Generator                           

  WF08              Worklog           Tổng hợp thời     Theo lịch/CSV
                    Synchronization   gian làm việc     

  WF09              Workflow Error    Giám sát lỗi      Error Trigger
                    Monitoring        Workflow          
  -----------------------------------------------------------------------

### 4.1. WF01 -- Jira Issue Synchronization

**Mục tiêu:** Thu thập và chuẩn hóa dữ liệu Issue từ Jira.

**Node dự kiến:**

1.  Schedule Trigger.
2.  Data Table -- đọc Sync_State.
3.  HTTP Request -- gọi Jira Issue Search API.
4.  Loop/kiểm soát phân trang.
5.  Split Out -- tách Issue.
6.  Code hoặc Edit Fields -- chuẩn hóa dữ liệu.
7.  IF -- kiểm tra dữ liệu bắt buộc.
8.  Data Table -- Insert/Upsert Project_Issues.
9.  Data Table -- cập nhật Sync_State.

**JQL minh họa:**

``` jql
project = PROJ
ORDER BY updated ASC
```

Khi triển khai thực tế, cần bổ sung điều kiện dựa trên mốc đồng bộ gần
nhất và khoảng thời gian chồng lấn để hạn chế bỏ sót cập nhật.

**Đầu ra:**

-   Danh sách Issue đã chuẩn hóa.
-   Bảng Project_Issues được cập nhật.
-   Mốc đồng bộ thành công được lưu.

**Tiêu chí nghiệm thu:**

-   Lấy được Issue thuộc Project được cấu hình.
-   Xử lý được kết quả phân trang.
-   Issue cập nhật được phản ánh vào dữ liệu phụ trợ.
-   Chạy lại không tạo bản ghi trùng.

### 4.2. WF02 -- Deadline Reminder

**Mục tiêu:** Tự động nhắc hạn thành viên và cảnh báo trưởng nhóm.

**Node dự kiến:**

1.  Schedule Trigger -- 08:00 hằng ngày.
2.  HTTP Request -- truy vấn Issue chưa hoàn thành.
3.  Split Out.
4.  Code -- tính số ngày còn lại.
5.  Switch -- phân loại tình trạng hạn.
6.  Data Table -- kiểm tra Notification_Log.
7.  IF -- xác định đã gửi hay chưa.
8.  Telegram/Gmail -- gửi thông báo.
9.  Data Table -- ghi Notification_Log.

**Quy tắc nghiệp vụ đề xuất:**

  Điều kiện          Hành động
  ------------------ --------------------
  Còn 3 ngày         Nhắc chuẩn bị
  Còn 1 ngày         Nhắc sắp đến hạn
  Quá hạn            Cảnh báo quá hạn
  Chưa có Assignee   Báo trưởng nhóm
  Đã Done            Không gửi nhắc hạn

**Tiêu chí nghiệm thu:**

-   Phân loại chính xác các trường hợp.
-   Không gửi lặp cùng loại cảnh báo trong cùng ngày.
-   Thông báo có Issue Key, tên công việc, Assignee, trạng thái và Due
    Date.
-   Không gửi nhắc hạn cho Issue đã hoàn thành.

### 4.3. WF03 -- Sprint Progress Tracking

**Mục tiêu:** Tổng hợp tiến độ Sprint.

**Node dự kiến:**

1.  Schedule Trigger -- 09:00 và 17:00.
2.  HTTP Request -- lấy Sprint đang hoạt động.
3.  HTTP Request -- lấy Issue thuộc Sprint.
4.  Split Out.
5.  Code -- tính chỉ số.
6.  Aggregate -- tổng hợp theo trạng thái.
7.  Edit Fields -- định dạng báo cáo.
8.  Telegram/Gmail -- gửi báo cáo.

**Chỉ số:**

-   Tổng số Issue.
-   Số Issue To Do.
-   Số Issue In Progress.
-   Số Issue Done.
-   Số Issue Blocked.
-   Số Issue quá hạn.
-   Tỷ lệ hoàn thành.

**Công thức:**

``` text
Completion Rate = Done Issues / Total Issues * 100
```

Nếu cần đo tiến độ theo Story Point, phải cấu hình và thống nhất trường
Story Point trước khi tính.

**Tiêu chí nghiệm thu:**

-   Lấy đúng Sprint đang Active.
-   Số liệu tổng hợp khớp với Jira.
-   Không tính trùng Issue.
-   Báo cáo thể hiện thời điểm tạo và tên Sprint.

### 4.4. WF04 -- GitHub -- Jira Integration

**Mục tiêu:** Liên kết hoạt động phát triển mã nguồn với công việc Jira.

**Điều kiện:** Dự án có sử dụng GitHub và có quyền cấu hình Webhook.

**Node dự kiến:**

1.  Webhook -- nhận sự kiện GitHub.
2.  IF -- lọc loại sự kiện.
3.  Code -- trích xuất Issue Key.
4.  IF -- kiểm tra Issue Key hợp lệ.
5.  HTTP Request -- truy vấn Jira Issue.
6.  IF -- kiểm tra Issue tồn tại.
7.  HTTP Request -- thêm comment hoặc liên kết PR.
8.  Telegram -- thông báo kết quả.

**Quy ước nhánh:**

``` text
feature/PROJ-101-login
bugfix/PROJ-102-validation
```

**Quy tắc đề xuất:**

-   Khi tạo Pull Request: thêm comment chứa liên kết PR vào Issue.
-   Khi cập nhật PR: cập nhật thông tin liên kết nếu cần.
-   Khi merge PR: ghi nhận trạng thái merge.
-   Chỉ chuyển trạng thái Jira nếu đã xác định rõ quy tắc chuyển trạng
    thái.

**Tiêu chí nghiệm thu:**

-   Trích xuất đúng Issue Key.
-   Không xử lý sự kiện không liên quan.
-   Không tạo comment trùng khi GitHub gửi lại cùng sự kiện.
-   Ghi nhận được liên kết PR.

### 4.5. WF05 -- Assignment Monitoring

**Mục tiêu:** Kiểm soát chất lượng phân công công việc.

**Node dự kiến:**

1.  Schedule Trigger -- hằng ngày.
2.  HTTP Request -- lấy Issue chưa hoàn thành.
3.  Split Out.
4.  Code -- kiểm tra trường dữ liệu.
5.  IF -- phân loại lỗi.
6.  Aggregate -- tổng hợp theo thành viên.
7.  Telegram/Gmail -- gửi báo cáo.

**Điều kiện kiểm tra:**

-   Issue chưa có Assignee.
-   Issue chưa có Due Date.
-   Issue chưa có Priority.
-   Số lượng Issue đang thực hiện theo từng thành viên.
-   Issue có thời gian cập nhật lâu.

Không tự động phân công lại chỉ dựa trên số lượng Issue. Báo cáo chỉ
cung cấp thông tin để trưởng nhóm ra quyết định.

### 4.6. WF06 -- Stalled Issue Alert

**Mục tiêu:** Phát hiện công việc có nguy cơ đình trệ.

**Node dự kiến:**

1.  Schedule Trigger.
2.  HTTP Request.
3.  Split Out.
4.  Code -- tính thời gian từ Updated.
5.  Switch -- phân loại cảnh báo.
6.  Data Table -- kiểm tra cảnh báo trùng.
7.  Telegram/Gmail -- gửi cảnh báo.
8.  Data Table -- ghi log.

**Ngưỡng đề xuất:**

  Điều kiện                    Mức cảnh báo
  ---------------------------- --------------
  Không cập nhật trên 2 ngày   Theo dõi
  Không cập nhật trên 4 ngày   Cảnh báo
  Trạng thái Blocked           Cảnh báo cao
  Quá hạn nhưng chưa Done      Cảnh báo cao

Các ngưỡng phải được điều chỉnh theo độ dài Sprint và quy định nhóm.

### 4.7. WF07 -- Project Report Generator

**Mục tiêu:** Tạo báo cáo tiến độ định kỳ.

**Node dự kiến:**

1.  Schedule Trigger.
2.  HTTP Request -- lấy Issue.
3.  HTTP Request -- lấy Sprint.
4.  Split Out.
5.  Code -- tổng hợp dữ liệu.
6.  Aggregate -- nhóm theo thành viên/trạng thái/Sprint.
7.  Edit Fields -- tạo nội dung báo cáo.
8.  Google Sheets hoặc CSV -- lưu báo cáo nếu sử dụng.
9.  Gmail/Telegram -- gửi báo cáo.

**Cấu trúc báo cáo:**

-   Tên dự án.
-   Thời gian báo cáo.
-   Sprint.
-   Tổng số Issue.
-   Số Issue Done.
-   Số Issue In Progress.
-   Số Issue To Do.
-   Số Issue quá hạn.
-   Công việc theo từng thành viên.
-   Các vấn đề cần chú ý.
-   Liên kết đến Jira.

**Tiêu chí nghiệm thu:**

-   Số liệu khớp với Jira.
-   Báo cáo có thời điểm tạo.
-   Có thể gửi đúng người nhận.
-   Có thể lưu lại để đối chiếu giữa các kỳ.

### 4.8. WF08 -- Worklog Synchronization

**Mục tiêu:** Tổng hợp thời gian thực hiện công việc.

**Nguồn dữ liệu ưu tiên:** Jira Worklog.

**Nguồn thay thế:** CSV xuất từ TimeKnot hoặc công cụ ghi nhận thời gian
khác.

**Node dự kiến nếu dùng Jira Worklog:**

1.  Schedule Trigger.
2.  HTTP Request -- lấy Worklog.
3.  Split Out.
4.  Code -- chuẩn hóa thời gian.
5.  Aggregate -- nhóm theo thành viên và Issue.
6.  Google Sheets/CSV -- lưu báo cáo.
7.  Telegram/Gmail -- gửi tổng hợp.

**Trường dữ liệu:**

-   Worklog_ID.
-   Issue_Key.
-   Member.
-   Started.
-   Time_Spent.
-   Comment.

**Tiêu chí nghiệm thu:**

-   Không cộng trùng Worklog.
-   Quy đổi thời lượng chính xác.
-   Nhóm được theo thành viên và Issue.
-   Đối chiếu được với Jira.

### 4.9. WF09 -- Workflow Error Monitoring

**Mục tiêu:** Ghi nhận và cảnh báo lỗi tự động hóa.

**Node dự kiến:**

1.  Error Trigger.
2.  Edit Fields.
3.  Code -- chuẩn hóa thông tin lỗi.
4.  Data Table -- lưu lỗi.
5.  Telegram/Gmail -- gửi cảnh báo.

**Thông tin lỗi cần lưu:**

-   Workflow Name.
-   Execution ID.
-   Node Name.
-   Error Message.
-   Created At.
-   Trạng thái xử lý.

**Tiêu chí nghiệm thu:**

-   Lỗi Workflow được ghi nhận.
-   Người quản trị nhận được cảnh báo.
-   Có đủ thông tin để truy vết Execution.
-   Không để lỗi của Workflow giám sát tạo vòng lặp cảnh báo vô hạn.

------------------------------------------------------------------------

## 5. Kế hoạch triển khai theo giai đoạn

Kế hoạch thời gian dưới đây là ước lượng đề xuất cho một nhóm nhỏ, có
thể điều chỉnh theo lịch học, khả năng truy cập Jira và số lượng thành
viên.

### Giai đoạn 1 -- Khảo sát và chuẩn bị

**Thời lượng đề xuất:** 2 ngày.

**Công việc:**

1.  Xác định Jira Cloud hay Jira Data Center.
2.  Xác định Jira URL và Project Key.
3.  Kiểm tra quyền truy cập API.
4.  Lập danh sách Issue Type và Status.
5.  Kiểm tra cấu trúc Sprint.
6.  Xác định trường Due Date, Priority, Assignee.
7.  Xác định có sử dụng GitHub hay không.
8.  Chọn kênh thông báo.
9.  Chốt các quy tắc nhắc hạn và cảnh báo.

**Đầu ra:**

-   Tài liệu khảo sát Jira.
-   Danh sách trường dữ liệu.
-   Danh sách tài khoản và quyền tích hợp.
-   Danh sách quy tắc nghiệp vụ.
-   Phạm vi triển khai được xác nhận.

### Giai đoạn 2 -- Xây dựng môi trường Local

**Thời lượng đề xuất:** 1--2 ngày.

**Công việc:**

1.  Cài Docker Desktop.
2.  Tạo thư mục `C:\n8n-local`.
3.  Tạo `compose.yaml`.
4.  Tạo file `.env`.
5.  Khởi chạy container.
6.  Kiểm tra cổng 5678.
7.  Tạo tài khoản Owner.
8.  Kiểm tra Docker Volume.
9.  Sao lưu cấu hình ban đầu.

**Đầu ra:**

-   n8n Local hoạt động.
-   Docker Compose hoàn chỉnh.
-   Docker Volume được tạo.
-   Tài khoản quản trị n8n.
-   Bản sao lưu cấu hình.

### Giai đoạn 3 -- Kết nối Jira và chuẩn hóa dữ liệu

**Thời lượng đề xuất:** 2 ngày.

**Công việc:**

1.  Tạo API Token Atlassian.
2.  Tạo Jira Credentials trong n8n.
3.  Tạo Workflow kiểm tra kết nối.
4.  Gọi Jira REST API.
5.  Kiểm tra dữ liệu Issue.
6.  Xây dựng Project_Issues.
7.  Xây dựng Notification_Log.
8.  Xây dựng Sync_State.
9.  Xây dựng Workflow_Error_Log.

**Đầu ra:**

-   Jira kết nối thành công.
-   Cấu trúc dữ liệu chuẩn.
-   Workflow thử nghiệm truy xuất Issue.
-   Quy tắc chống trùng dữ liệu.

### Giai đoạn 4 -- Xây dựng WF01

**Thời lượng đề xuất:** 2--3 ngày.

**Công việc:**

1.  Tạo Schedule Trigger.
2.  Đọc mốc đồng bộ.
3.  Truy vấn Jira bằng JQL.
4.  Xử lý phân trang.
5.  Chuẩn hóa Issue.
6.  Kiểm tra trường bắt buộc.
7.  Insert/Upsert vào Data Table.
8.  Cập nhật mốc đồng bộ.
9.  Kiểm thử cập nhật và chạy lại.

**Đầu ra:**

-   WF01 hoàn chỉnh.
-   Bảng Issue được đồng bộ.
-   Có cơ chế chống trùng.
-   Có log và trạng thái đồng bộ.

**Điều kiện chuyển giai đoạn:** WF01 phải chạy ổn định và dữ liệu đối
chiếu đúng với Jira.

### Giai đoạn 5 -- Xây dựng Workflow điều hành

**Thời lượng đề xuất:** 4--5 ngày.

**Công việc:**

-   Xây dựng WF02 -- Deadline Reminder.
-   Xây dựng WF03 -- Sprint Progress Tracking.
-   Xây dựng WF05 -- Assignment Monitoring.
-   Xây dựng WF06 -- Stalled Issue Alert.
-   Cấu hình kênh thông báo.
-   Kiểm thử điều kiện và chống gửi trùng.

**Đầu ra:**

-   Các cảnh báo tự động.
-   Báo cáo Sprint.
-   Báo cáo phân công.
-   Danh sách công việc có nguy cơ đình trệ.

### Giai đoạn 6 -- Tích hợp GitHub và báo cáo

**Thời lượng đề xuất:** 3--4 ngày.

**Công việc:**

1.  Xác nhận repository GitHub.
2.  Chuẩn hóa cách đặt tên nhánh.
3.  Cấu hình Webhook nếu có endpoint phù hợp.
4.  Xây dựng WF04.
5.  Xây dựng WF07.
6.  Xây dựng WF08.
7.  Kiểm tra liên kết PR và Issue.
8.  Kiểm tra số liệu báo cáo.

**Đầu ra:**

-   Liên kết GitHub -- Jira.
-   Báo cáo dự án.
-   Báo cáo Worklog hoặc quy trình nhập CSV.

Nếu không sử dụng GitHub hoặc Worklog, có thể bỏ qua hoặc thay thế
Workflow tương ứng.

### Giai đoạn 7 -- Giám sát, kiểm thử và hoàn thiện

**Thời lượng đề xuất:** 2--3 ngày.

**Công việc:**

1.  Xây dựng WF09.
2.  Gán Error Workflow cho các Workflow chính.
3.  Kiểm thử lỗi xác thực.
4.  Kiểm thử lỗi API.
5.  Kiểm thử dữ liệu thiếu.
6.  Kiểm thử gửi thông báo thất bại.
7.  Kiểm thử Docker khởi động lại.
8.  Kiểm thử khôi phục dữ liệu.
9.  Xuất Workflow JSON.
10. Hoàn thiện tài liệu hướng dẫn.

**Đầu ra:**

-   9 Workflow theo phạm vi được lựa chọn.
-   Bộ kiểm thử.
-   Bộ Workflow JSON.
-   Tài liệu triển khai.
-   Tài liệu vận hành và sao lưu.

### 5.1. Tổng tiến độ dự kiến

  Giai đoạn                           Thời lượng
  ---------------------------- -----------------
  1\. Khảo sát                            2 ngày
  2\. Môi trường Local                 1--2 ngày
  3\. Kết nối Jira                        2 ngày
  4\. WF01                             2--3 ngày
  5\. Workflow điều hành               4--5 ngày
  6\. GitHub và báo cáo                3--4 ngày
  7\. Kiểm thử và hoàn thiện           2--3 ngày
  **Tổng dự kiến**               **16--21 ngày**

Thời lượng trên không bao gồm thời gian chờ cấp quyền Jira, xử lý chính
sách mạng hoặc chờ cấu hình tài khoản dịch vụ bên ngoài.

------------------------------------------------------------------------

## 6. Phân công công việc đề xuất

Có thể phân chia theo vai trò sau:

  -----------------------------------------------------------------------
  Vai trò                             Trách nhiệm
  ----------------------------------- -----------------------------------
  Trưởng nhóm/PM                      Chốt phạm vi, quy tắc nghiệp vụ,
                                      nghiệm thu

  Thành viên phụ trách n8n            Docker, Credentials, Workflow và
                                      sao lưu

  Thành viên phụ trách Jira           JQL, Issue, Sprint, API và quyền
                                      truy cập

  Thành viên tích hợp                 GitHub, Telegram/Gmail và báo cáo

  Thành viên kiểm thử                 Test Case, đối chiếu dữ liệu, ghi
                                      nhận lỗi
  -----------------------------------------------------------------------

Với nhóm ít người, một thành viên có thể đảm nhiệm nhiều vai trò. Cần
chỉ định một người chịu trách nhiệm cuối cùng cho từng Workflow.

------------------------------------------------------------------------

## 7. Kế hoạch kiểm thử

### 7.1. Kiểm thử môi trường

  Mã       Test Case                 Kết quả mong đợi
  -------- ------------------------- ----------------------
  ENV-01   Khởi chạy Docker          Container hoạt động
  ENV-02   Truy cập localhost:5678   Mở được n8n
  ENV-03   Khởi động lại container   Dữ liệu vẫn còn
  ENV-04   Kiểm tra Volume           Volume được gắn đúng
  ENV-05   Xem Docker Logs           Có thể đọc log

### 7.2. Kiểm thử tích hợp Jira

  Mã        Test Case                Kết quả mong đợi
  --------- ------------------------ -------------------------------
  JIRA-01   API Token hợp lệ         Truy xuất thành công
  JIRA-02   API Token không hợp lệ   Báo lỗi xác thực
  JIRA-03   JQL hợp lệ               Trả về Issue
  JIRA-04   JQL sai                  Ghi nhận lỗi
  JIRA-05   Có nhiều trang kết quả   Lấy đủ dữ liệu
  JIRA-06   Issue được cập nhật      Dữ liệu phụ trợ được cập nhật

### 7.3. Kiểm thử Workflow

  Mã        Workflow        Tình huống                 Kết quả mong đợi
  --------- --------------- -------------------------- ------------------
  WF01-01   Đồng bộ Issue   Issue mới                  Thêm bản ghi
  WF01-02   Đồng bộ Issue   Issue thay đổi             Cập nhật bản ghi
  WF01-03   Đồng bộ Issue   Chạy lại dữ liệu cũ        Không tạo trùng
  WF02-01   Nhắc hạn        Issue còn 1 ngày           Gửi nhắc
  WF02-02   Nhắc hạn        Issue quá hạn              Gửi cảnh báo
  WF02-03   Nhắc hạn        Issue đã Done              Không gửi
  WF03-01   Sprint          Có nhiều trạng thái        Tổng hợp đúng
  WF04-01   GitHub          PR chứa Issue Key          Liên kết đúng
  WF05-01   Phân công       Thiếu Assignee             Cảnh báo
  WF06-01   Đình trệ        Issue lâu không cập nhật   Cảnh báo
  WF07-01   Báo cáo         Dữ liệu hợp lệ             Tạo báo cáo
  WF08-01   Worklog         Dữ liệu hợp lệ             Tổng hợp đúng
  WF09-01   Lỗi             Workflow thất bại          Gửi cảnh báo

### 7.4. Tiêu chí nghiệm thu tổng thể

-   n8n Local chạy ổn định trên Docker.
-   Jira Credentials hoạt động.
-   WF01 đồng bộ đúng dữ liệu.
-   Các Workflow xử lý đúng điều kiện nghiệp vụ.
-   Không tạo dữ liệu trùng ngoài dự kiến.
-   Thông báo được gửi đúng người nhận.
-   Báo cáo có thể đối chiếu với Jira.
-   Lỗi được ghi nhận và truy vết.
-   Workflow JSON được xuất và lưu trữ.
-   Có thể khởi động lại và khôi phục dữ liệu theo quy trình.

------------------------------------------------------------------------

## 8. Quản lý rủi ro

  -----------------------------------------------------------------------
  Rủi ro                  Ảnh hưởng               Biện pháp
  ----------------------- ----------------------- -----------------------
  Jira API Token hết      Không lấy được dữ liệu  Theo dõi lỗi xác thực,
  hạn/bị thu hồi                                  tạo lại token

  Jira API giới hạn tần   Workflow thất bại hoặc  Phân trang, giới hạn
  suất                    chậm                    truy vấn, retry có kiểm
                                                  soát

  Dữ liệu Jira không      Báo cáo sai             Chuẩn hóa Status, Issue
  thống nhất                                      Type và trường dữ liệu

  Máy tính tắt            Workflow Local ngừng    Duy trì máy và Docker
                          chạy                    hoạt động khi cần tự
                                                  động

  Cổng Local không truy   Không vào được n8n      Kiểm tra container và
  cập được                                        cổng 5678

  Webhook không truy cập  Không nhận sự kiện      Dùng Polling hoặc triển
  được                                            khai HTTPS an toàn

  Gửi thông báo trùng     Gây phiền cho thành     Notification_Log và
                          viên                    khóa chống trùng

  Workflow chạy quá nhiều Tăng tải API và máy     Điều chỉnh lịch và giới
                                                  hạn dữ liệu

  Mất Docker Volume       Mất cấu hình/dữ liệu    Sao lưu Volume định kỳ

  Lộ API Token            Rủi ro bảo mật          Credentials, phân quyền
                                                  và không commit bí mật
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 9. Kế hoạch sao lưu và bảo trì

### 9.1. Thành phần cần sao lưu

``` text
n8n-project/
├── compose.yaml
├── .env
├── backups/
│   ├── workflows/
│   │   ├── WF01_Jira_Sync.json
│   │   ├── WF02_Deadline_Reminder.json
│   │   ├── WF03_Sprint_Tracking.json
│   │   ├── WF04_GitHub_Jira.json
│   │   ├── WF05_Assignment_Monitor.json
│   │   ├── WF06_Stalled_Issue.json
│   │   ├── WF07_Project_Report.json
│   │   ├── WF08_Worklog_Sync.json
│   │   └── WF09_Error_Monitor.json
│   └── database/
└── documents/
    ├── setup-guide.md
    ├── workflow-specification.md
    └── test-cases.md
```

### 9.2. Tần suất đề xuất

  Thành phần                   Tần suất
  ---------------------------- -------------------------------
  Workflow JSON                Sau mỗi thay đổi quan trọng
  compose.yaml                 Sau mỗi lần thay đổi cấu hình
  Docker Volume                Hằng tuần và trước nâng cấp
  Báo cáo dự án                Theo ngày/tuần
  Kiểm tra Credentials         Khi có lỗi và định kỳ
  Kiểm tra Execution History   Hằng tuần

### 9.3. Quy trình khôi phục

1.  Chuẩn bị bản sao lưu.
2.  Cài Docker Desktop nếu chuyển máy.
3.  Khôi phục cấu hình Compose.
4.  Khôi phục Docker Volume tương ứng.
5.  Khởi động n8n.
6.  Kiểm tra khóa mã hóa.
7.  Kiểm tra Credentials.
8.  Import Workflow JSON nếu cần.
9.  Chạy thử các Workflow.
10. Đối chiếu dữ liệu với Jira.

**Lưu ý:** Docker Volume chứa dữ liệu ứng dụng; Workflow JSON không thay
thế được bản sao lưu Volume và không tự mang theo đầy đủ thông tin xác
thực. Phải bảo vệ `N8N_ENCRYPTION_KEY` và dữ liệu sao lưu.

------------------------------------------------------------------------

## 10. Tiêu chí đánh giá hiệu quả

Sau khi triển khai, có thể đánh giá theo các chỉ số:

  Chỉ số                     Cách đánh giá
  -------------------------- ----------------------------------------------
  Tỷ lệ đồng bộ thành công   Số lần đồng bộ thành công / tổng lần chạy
  Độ chính xác dữ liệu       Đối chiếu bản ghi với Jira
  Tỷ lệ thông báo đúng       Số thông báo đúng điều kiện / tổng thông báo
  Tỷ lệ gửi trùng            Số thông báo trùng / tổng thông báo
  Thời gian tạo báo cáo      So sánh trước và sau tự động hóa
  Khả năng phục hồi          Thử khôi phục từ bản sao lưu
  Khả năng truy vết          Kiểm tra thông tin Execution và Error Log

Không đặt mục tiêu phần trăm cụ thể trước khi có số liệu thực tế. Nên đo
trong giai đoạn chạy thử rồi mới xác định ngưỡng nghiệm thu.

------------------------------------------------------------------------

## 11. Các quyết định cần xác nhận trước khi triển khai

Các thông tin dưới đây chưa được xác định trong tài liệu mẫu YUME và cần
được xác nhận để cấu hình Workflow chính xác.

  ------------------------------------------------------------------------
                           STT Nội dung              Giá trị cần xác nhận
  ---------------------------- --------------------- ---------------------
                             1 Loại Jira             Jira Cloud / Jira
                                                     Data Center

                             2 Jira URL              Địa chỉ hệ thống

                             3 Project Key           Ví dụ PROJ

                             4 Quy trình trạng thái  To Do / In Progress /
                                                     Done hoặc cấu hình
                                                     khác

                             5 Sprint                Có sử dụng Jira Scrum
                                                     Board không

                             6 Trường Story Point    Có sử dụng hay không

                             7 Kênh thông báo        Telegram / Gmail

                             8 GitHub                Có tích hợp hay không

                             9 Worklog               Jira Worklog / CSV

                            10 Báo cáo               Data Table / Google
                                                     Sheets / CSV

                            11 Người nhận cảnh báo   Thành viên / trưởng
                                                     nhóm

                            12 Chu kỳ đồng bộ        5 phút hoặc giá trị
                                                     khác
  ------------------------------------------------------------------------

------------------------------------------------------------------------

## 12. Kết quả bàn giao dự kiến

Khi hoàn thành dự án, bộ sản phẩm bàn giao gồm:

  ------------------------------------------------------------------------
                           STT Sản phẩm              Nội dung
  ---------------------------- --------------------- ---------------------
                             1 Môi trường n8n Local  Docker Compose và
                                                     container

                             2 Jira Credentials      Kết nối Jira API

                             3 Bộ Workflow           Tối đa 9 Workflow
                                                     theo phạm vi xác nhận

                             4 Cấu trúc dữ liệu      Project_Issues,
                                                     Notification_Log,
                                                     Sync_State,
                                                     Workflow_Error_Log

                             5 Tích hợp thông báo    Telegram hoặc Gmail

                             6 Tích hợp GitHub       Liên kết PR/Commit
                                                     nếu được chọn

                             7 Báo cáo               Báo cáo tiến độ và
                                                     thời gian

                             8 Bộ kiểm thử           Test Case và kết quả
                                                     kiểm thử

                             9 Bộ sao lưu            Workflow JSON,
                                                     Compose, Volume
                                                     backup

                            10 Tài liệu hướng dẫn    Cài đặt, cấu hình,
                                                     vận hành và khôi phục
  ------------------------------------------------------------------------

------------------------------------------------------------------------

## 13. Kết luận

Kế hoạch hướng đến xây dựng một hệ thống n8n Local đóng vai trò trung
tâm tự động hóa quy trình quản lý dự án trên Jira. Hệ thống kế thừa mô
hình triển khai của tài liệu YUME, bao gồm Docker Desktop, Docker
Compose, n8n Local, cấu hình Credentials, Workflow, kiểm thử Execution
History và sao lưu dữ liệu.

Khác biệt chính là thay nguồn công việc Notion bằng Jira, đồng thời mở
rộng các quy trình nhắc hạn, theo dõi Sprint, kiểm soát phân công, cảnh
báo đình trệ, tích hợp GitHub và tạo báo cáo.

Việc triển khai theo từng giai đoạn giúp kiểm soát rủi ro, ưu tiên hoàn
thiện WF01 trước và sử dụng dữ liệu đã chuẩn hóa làm nền tảng cho các
Workflow còn lại. Khi hoàn tất kiểm thử và xác nhận các quy tắc nghiệp
vụ, hệ thống có thể được đưa vào vận hành để hỗ trợ nhóm quản lý tiến độ
dự án một cách tập trung và nhất quán.

------------------------------------------------------------------------

## 14. Tài liệu tham khảo

### Tài liệu nội bộ

-   *Hướng dẫn cài đặt, cấu hình và đồng bộ dữ liệu bằng n8n Local* --
    tài liệu mẫu dự án YUME.

### Tài liệu kỹ thuật

-   n8n Documentation: https://docs.n8n.io/
-   n8n Docker Installation:
    https://docs.n8n.io/hosting/installation/docker/
-   Jira Cloud REST API v3:
    https://developer.atlassian.com/cloud/jira/platform/rest/v3/
-   Jira Issue Search API:
    https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/
-   Jira Webhooks API:
    https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-webhooks/
-   Atlassian API Tokens:
    https://id.atlassian.com/manage-profile/security/api-tokens
-   GitHub Webhooks: https://docs.github.com/en/webhooks
