# Kiểm thử tải với k6

Các script này dùng endpoint thực tế của Backend, nhưng mặc định chỉ chạy luồng đọc hoặc chat AI. Không chạy chúng trên production hay với tài khoản thật.

## Chuẩn bị

1. Cài [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/).
2. Khởi động Backend, cơ sở dữ liệu, Redis và các dịch vụ phụ thuộc cần thiết.
3. Tạo các tài khoản bệnh nhân dành riêng cho kiểm thử; không dùng tài khoản thật. Cần có ít nhất một tài khoản cho mỗi VU đồng thời vì đăng nhập mới sẽ thu hồi session cũ của cùng tài khoản.
4. Thiết lập các biến trong `.env.example` cho phiên PowerShell hiện tại hoặc một công cụ quản lý biến môi trường.

Ví dụ chạy luồng đọc với 10 người dùng ảo:

```powershell
$env:BASE_URL = 'http://127.0.0.1:8000/api/v1'
$env:PATIENT_CREDENTIALS_JSON = '[{"identifier":"load-test-patient-01@example.test","password":"change-me"},{"identifier":"load-test-patient-02@example.test","password":"change-me"}]'
$env:VUS = '2'
k6 run .\load-tests\read-journey.js
```

Ví dụ chạy AI với mức tải nhỏ:

```powershell
$env:VUS = '2'
$env:DURATION = '30s'
k6 run .\load-tests\ai-chat.js
```

`appointment-submit.js` tạo dữ liệu và đẩy sự kiện lịch hẹn vào RabbitMQ. Chỉ dùng trên môi trường test cô lập, với mã bệnh nhân/bác sĩ và thời điểm hẹn chuyên dụng:

```powershell
$env:ALLOW_WRITE_TESTS = 'true'
$env:TEST_PATIENT_ID = '<uuid>'
$env:TEST_DOCTOR_ID = '<uuid>'
$env:TEST_APPOINTMENT_DATE = '2026-11-01T08:00:00.000Z'
k6 run .\load-tests\appointment-submit.js
```

## Tiêu chí mặc định

- Tỷ lệ request lỗi: dưới 1%.
- P95 toàn bộ request: dưới 800 ms.
- P99 toàn bộ request: dưới 1,5 giây.
- P95 API AI: dưới 65 giây, phù hợp timeout Backend đang cấu hình mặc định là 60 giây và có thêm biên độ đo.

Các ngưỡng này là mục tiêu kiểm thử ban đầu, không phải số liệu đo được hay cam kết hiệu năng. Điều chỉnh chúng sau khi có baseline tại môi trường kiểm thử.
