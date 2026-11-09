# Thông báo lịch khám, đơn thuốc và thanh toán thuốc

Các thông báo được lưu trong `notifications`, đồng thời phát sự kiện Socket.IO
`notification` tới phòng tài khoản `account:<STAFF|PATIENT>:<id>` sau khi giao dịch
lưu thành công. Người nhận offline có thể xem lại trong hộp thư khi đăng nhập.

| Sự kiện | Người nhận | Nội dung |
| --- | --- | --- |
| Tạo lịch khám | Tài khoản nhân viên của bác sĩ được chọn (`Doctor.userId`) | Có lịch mới cần kiểm tra/xác nhận |
| Xác nhận, đổi giờ, cập nhật trạng thái, hủy hoặc tự hủy lịch quá hạn | Tài khoản chính đã xác minh của bệnh nhân và tài khoản đã đặt hộ còn quyền truy cập | Trạng thái/thời gian lịch khám |
| Hủy lịch | Thêm bác sĩ đang phụ trách lịch đó | Lịch đã hủy |
| Phát hành đơn thuốc (`PRESCRIPTION.ISSUED`) | Tài khoản chính của hồ sơ bệnh nhân, đã xác minh và đang hoạt động | Đơn thuốc đã được phát hành |
| Hóa đơn thuốc đã thanh toán (`INVOICE.PAID`) | Nhân viên đang hoạt động có quyền `PHARMACY.READ` hoặc `PHARMACY.UPDATE` | Hóa đơn đã thanh toán, cần kiểm tra cấp phát |

Tài khoản bác sĩ và tài khoản bệnh nhân được tách theo `AccountType`; không dùng
ID bản ghi `Doctor` hoặc `Patient` làm ID tài khoản đăng nhập. Với đơn thuốc,
không gửi cho người chỉ có quyền đặt lịch hộ và không suy đoán người nhận từ
email/số điện thoại. Nếu hồ sơ chưa có chủ sở hữu được xác minh, không tạo
thông báo đơn thuốc cho một tài khoản khác. Các nội dung bệnh/thuốc chi tiết
không được đưa vào thông báo.

Hóa đơn phải có trạng thái `PAID` và liên kết đơn thuốc. Việc tạo mã QR, giao
dịch đang chờ, thanh toán thất bại, hóa đơn hủy/hoàn tiền không tạo thông báo
thanh toán thành công. Cả thanh toán tiền mặt và ZaloPay đi qua sự kiện
`INVOICE.PAID` hiện có.

## Xử lý sự kiện

- Lịch khám và sự kiện outbox được lưu trong cùng transaction.
- Đơn thuốc và hóa đơn dùng outbox hiện có của luồng thương mại.
- `CommerceWorkflowService` đưa sự kiện từ outbox vào RabbitMQ theo chu kỳ hiện
  có (5 giây). Backend, PostgreSQL và RabbitMQ phải hoạt động.
- Bản ghi đã xử lý (`consumed_events`) và thông báo nằm trong cùng transaction;
  RabbitMQ gửi lại cùng event ID không tạo thông báo trùng.
- Nếu lưu thông báo lỗi, transaction xử lý sự kiện rollback để có thể thử lại.
- Realtime chỉ phát sau commit. Nếu mất kết nối đúng lúc phát, thông báo đã lưu
  vẫn có trong hộp thư; frontend tải lại khi kết nối lại.
- Không tạo lại thông báo cho các sự kiện đã được xử lý trước khi thay đổi này
  được triển khai. Không cần thêm bảng/cột mới.

Frontend nhân viên cập nhật chuông thông báo và hiện toast trên mọi trang trong
AppLayout; backend trả cả số chưa đọc và phân trang. Frontend bệnh nhân cập nhật
hộp thư, lịch hẹn, đơn thuốc và dữ liệu mua thuốc khi nhận thông báo.

## Kiểm tra

```bash
npx jest src/modules/appointments/appointments.notifications.spec.ts \
  src/modules/commerce/commerce-workflow/workflow-notifications.service.spec.ts \
  src/modules/commerce/commerce-workflow/commerce-workflow.notifications.spec.ts \
  --runInBand
npm run build
```

Kiểm tra thủ công với tài khoản riêng cho bệnh nhân, bác sĩ và nhân viên nhà
thuốc: đặt lịch → xác nhận/hủy → phát hành đơn → tạo hóa đơn → thanh toán.
Kiểm tra cả tài khoản đang online và tài khoản đăng nhập lại sau khi offline.
