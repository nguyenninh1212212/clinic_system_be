# Kiểm thử chức năng bằng Jest

```powershell
npm.cmd run test:functional
```

Jest gọi API backend thật, mặc định `http://127.0.0.1:8000/api/v1`. Cần khởi động backend và các dịch vụ phụ thuộc trước khi chạy. Bộ test này độc lập với các unit test `src/**/*.spec.ts`, chạy bằng `npm.cmd test`.

## Tài khoản kiểm thử

```powershell
$env:FUNCTIONAL_STAFF_TOKEN = '<JWT nhân sự test>'
npm.cmd run test:functional
```

Hoặc kiểm tra cả đăng nhập bằng tài khoản test riêng:

```powershell
$env:FUNCTIONAL_STAFF_IDENTIFIER = '<email hoặc username>'
$env:FUNCTIONAL_STAFF_PASSWORD = '<mật khẩu>'
npm.cmd run test:functional
```

Đăng nhập có thể thu hồi phiên cũ của tài khoản. Các test không có token hoặc tài khoản sẽ được Jest đánh dấu `skipped`, không tính là đạt. Tài khoản SUPER_ADMIN và database có dữ liệu mẫu cho từng module giúp chạy được các trường hợp đọc chi tiết. Thiếu bản ghi mẫu khi đã cấu hình tài khoản sẽ làm test chi tiết thất bại.

## Phạm vi

- AUTH: validation đăng nhập, token sai, đăng nhập hợp lệ, hồ sơ hiện tại.
- PAT/DOC/SPE/APT/EXM/PRE/MED: xác thực, phân trang và đọc chi tiết bệnh nhân, bác sĩ, chuyên khoa, lịch hẹn, kết quả khám, đơn thuốc và thuốc.
- VAL: UUID sai bị từ chối.
- NOT: danh sách thông báo và số lượng chưa đọc.
- PAY: xác thực và đọc lịch sử thanh toán.
- ACL: quyền bệnh nhân với hồ sơ không được cấp quyền, yêu cầu patientId khi xem kết quả khám.
- PAT-04/05: validation và vòng đời tạo, đọc, sửa, tìm kiếm, vô hiệu hóa bệnh nhân test.

## Các biến tùy chọn

| Biến | Ý nghĩa |
| --- | --- |
| FUNCTIONAL_BASE_URL | URL API, mặc định localhost:8000/api/v1 |
| FUNCTIONAL_PATIENT_TOKEN | JWT bệnh nhân test để chạy ACL |
| FUNCTIONAL_UNRELATED_PATIENT_ID | UUID hồ sơ có thật mà bệnh nhân test không được cấp quyền |
| FUNCTIONAL_INVOICE_ID | UUID hóa đơn test để đọc lịch sử thanh toán |
| FUNCTIONAL_ALLOW_WRITES | `true` để chạy PAT-04/05 trên database test |

PAT-05 chỉ cập nhật hồ sơ `FUNCTIONAL-<uuid>` vừa tạo và dùng `finally` để vô hiệu hóa. Xóa mềm vẫn giữ bản ghi trong database. Nếu cleanup thất bại, xử lý hồ sơ test theo id trong đường dẫn request khi debug.

## Minh chứng Jest

```powershell
npm.cmd run test:functional -- --verbose
npm.cmd run test:functional -- --json --outputFile=test/functional/jest-results.json
```

Báo cáo JSON của Jest chứa tên test, trạng thái, thời gian và lỗi assertion. Không còn runner hoặc báo cáo HTML tự viết. `passed` là đạt, `failed` là không đạt, `pending` là chưa kiểm thử. Không tính pending vào số test đã đạt. Exit code mặc định của Jest không coi pending là lỗi.

Bộ test chưa bao phủ ghi kết quả khám, phát hành đơn, xử lý đặt lịch qua RabbitMQ, thu/hoàn tiền, giao diện hoặc hiệu năng. Test NOT chỉ đọc API, không chứng minh luồng RabbitMQ → Redis → Socket.IO.
