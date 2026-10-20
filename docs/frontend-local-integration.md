# Tích hợp vào hai frontend local

Hai ứng dụng đích do người dùng cung cấp:

- Nhân viên/manager: `/home/nynk/Documents/prj/clinic_management_system_fe`.
- Bệnh nhân: `/home/nynk/Documents/prj/clinic_patient_system_fe`.

Đã áp dụng trực tiếp và kiểm tra hash 30 file: 18 file manager, 12 file bệnh nhân. Backup trước khi áp dụng: `/tmp/clinic-frontend-backup-vh1bztvg`. Hai file người dùng đang sửa được xác minh giữ nguyên. TypeScript check cũng đã chạy lại trên hai repo thật sau khi áp dụng.

Đây là hướng dẫn thay thế phần frontend trong tài liệu trước. Patch `frontend-prescription-payments.patch` cũ được giữ làm lịch sử; dùng hai patch riêng dưới đây cho hai ứng dụng.

## Nhân viên/manager

[Patch manager](manager-frontend-prescription-payments.patch) gồm:

- `/invoices`: danh sách hóa đơn mới, tìm kiếm, chi tiết, tiền mặt, ZaloPay, lịch sử giao dịch và xử lý hoàn tiền theo quyền backend.
- `/invoices/new`: chọn bệnh nhân và đơn ISSUED, xác nhận bệnh nhân đồng ý mua toàn bộ đơn; tạo invoice COUNTER với giá/tồn kho do server kiểm tra.
- `/invoices/:id`: mở chi tiết hóa đơn tài chính mới.
- `/pharmacy`: lấy yêu cầu cấp phát từ `/pharmacy/dispensings`, không lấy đơn bác sĩ vừa kê; chuẩn bị, sẵn sàng, bàn giao.
- `/legacy/invoices`, `/legacy/invoices/new`, `/legacy/invoices/:id`: giữ giao diện chứng từ/Excel cũ, dùng API legacy riêng.
- Form kê đơn gửi header và items vào một transaction tạo DRAFT. Chuẩn hóa `durationDays`/`instructions` sang `duration`/`note`, giữ đầy đủ chỉ định; phát hành bằng lệnh riêng trong trang chi tiết đơn.
- Các chức năng tài chính dùng Axios, Zustand, React Router, MUI và TanStack Query hiện có trong manager; không đưa Redux của app bệnh nhân vào manager.
- Socket nhận event tài chính, bỏ event lặp, refetch khi reconnect. Đóng form đặt lịch không đóng socket dùng chung của thanh toán/thông báo.
- Quản lý giá bán và xác nhận hoàn tiền chỉ hiện theo capability của tài khoản; bác sĩ không có nút xác nhận tiền mặt.

Thu ngân hỗ trợ tạo invoice cần `INVOICE_CREATE`; để chọn đơn thuốc theo bệnh nhân cần quyền `PRESCRIPTION_READ`. Xem danh sách hóa đơn cần `INVOICE_READ`, thu tiền cần `CASH_PAYMENT_CREATE`. Các quyền nhà thuốc/giá/hoàn tiền xem tài liệu cấu hình backend.

## Bệnh nhân

[Patch bệnh nhân](patient-frontend-prescription-payments.patch) gồm:

- `/patient/prescriptions`: đơn đã phát hành, liều dùng; chưa mua, xác nhận mua tại quầy hoặc online.
- `/patient/invoices`: hóa đơn theo hồ sơ đã được xác minh; chi tiết thuốc/giá snapshot, checkout ZaloPay, trạng thái thanh toán và chuẩn bị thuốc, yêu cầu hoàn tiền trước bàn giao.
- Không đưa màn thu ngân, quản lý giá, nhà thuốc hoặc thao tác xác nhận thu tiền vào phần mua thuốc của bệnh nhân.
- Axios/Redux/TanStack Query hiện có được tái sử dụng. Quyền hồ sơ dùng `userId`, khớp backend; cache tách theo tài khoản và hồ sơ.
- Chỉ đọc trạng thái backend; redirect từ cổng không tự xác nhận thanh toán. WebSocket kết hợp polling/refetch.

## Backend bổ sung cho việc nối hai app

- `POST /prescriptions` hỗ trợ `items` tùy chọn được validate từng dòng và lưu cùng header trong transaction. Nếu một thuốc không lưu được, cả đơn nháp rollback.
- `GET /prescriptions` hỗ trợ filter `status` để manager lọc DRAFT/ISSUED/CANCELLED.
- `GET /commerce/capabilities` bổ sung `invoiceCreate` và chặn bác sĩ theo quy tắc đã thống nhất.
- Event invoice/dispensing được gửi đến room của bệnh nhân và nhân viên đang active có quyền đọc hóa đơn; trạng thái kê đơn chỉ gửi đến bệnh nhân. Bản ghi inbox/outbox vẫn bảo vệ side effect tài chính.

## Kiểm chứng

Hai ứng dụng đã được kiểm tra trên bản sao đầy đủ của source local, cùng phiên bản dependencies: TypeScript check và production build đều qua. Patient portal qua 20 test hiện có. Backend qua 32 unit/HTTP test và 33 integration test PostgreSQL, gồm transaction tạo đơn nháp, rollback và quyền nhận realtime.

Các thay đổi có sẵn tại `manager/src/features/patients/hooks/usePatients.ts` và `patient/src/features/auth/pages/AuthPage.tsx` không nằm trong hai patch. Bước áp dụng kiểm tra hash source trước và sau, lưu backup và từ chối ghi nếu file đích đã thay đổi kể từ lúc chuẩn bị.

Không push GitHub, không chạy migration trên database hiện tại. Cần merchant credentials và callback HTTPS để chạy giao dịch ZaloPay Sandbox thật. Build hai frontend có cảnh báo bundle lớn nhưng không thất bại.

Các bản source đã kiểm chứng được giữ tại `/tmp/clinic-split-manager` và `/tmp/clinic-split-patient`. Hai patch được kiểm tra `git apply --check` với từng repo local tương ứng.

## Giữ giao diện cũ và chức năng mới

Theo yêu cầu giữ giao diện cũ ở cả hai ứng dụng, các màn hình đã được ghép lại với luồng thanh toán mới:

- Manager dùng lại PageHeader và DataTable cho hóa đơn; nhà thuốc dùng lại hàng đợi dạng thẻ, bộ lọc, âm thanh, trạng thái realtime và drawer chi tiết. Dữ liệu lấy từ dispensing; thao tác vẫn theo thứ tự chuẩn bị → sẵn sàng → bàn giao qua API mới. Chứng từ/Excel, hoàn tiền, giá bán và các capability vẫn được giữ.
- Patient dùng lại Header, Sidebar, trang tổng quan và menu chọn hồ sơ cũ. Đơn thuốc/hóa đơn hiển thị dạng bảng trong bố cục này; giữ xác minh quyền theo tài khoản/hồ sơ, mua tại quầy/online, ZaloPay và yêu cầu hoàn tiền. Menu hồ sơ hiển thị cả các hồ sơ người thân được liên kết.

Đã áp dụng và xác minh nội dung 8 file trong hai repo local. Bản sao trước khi ghi: `/tmp/clinic-ui-restore/before-apply`; patch của riêng lần điều chỉnh giao diện này: `/tmp/clinic-ui-restore/restore-old-layout.patch`. Hai patch triển khai ban đầu phía trên chưa bao gồm lần điều chỉnh giao diện này.

Kiểm chứng: TypeScript và production build của cả hai frontend đạt, 20 test patient portal đạt. Trình duyệt với API giả lập xác nhận bảng hóa đơn hai ứng dụng, mua thuốc và hộp thoại ZaloPay, ba bước cấp phát và bố cục mobile. Không thực hiện giao dịch ZaloPay thật trong bước kiểm tra giao diện.
