# Phân chia nghiệp vụ thanh toán theo module

`payments` trước đây chứa cả hóa đơn, giữ tồn kho, cấp phát thuốc, cập nhật giá bán và phân quyền. Các thành phần được chuyển về module phụ trách nghiệp vụ; tên bảng, cột, quan hệ và đường dẫn API được giữ nguyên.

| Entity / thành phần                                                               | Module phụ trách             | Lý do                                                                    |
| --------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------ |
| `Payment`, `PaymentEvent`, `Refund`                                               | `payments`                   | Giao dịch, sự kiện đối soát và hoàn tiền                                 |
| `Invoice`, `InvoiceItem`, `PurchaseInvoicesService`, `PurchaseInvoicesController` | `invoices`                   | Hóa đơn và snapshot thuốc, giá, số lượng khi mua                         |
| `Inventory`, `StockReservation`, `StockReservationsService`                       | `inventory`                  | Tồn kho theo lô và giữ hàng cho hóa đơn                                  |
| `Medicine`, `MedicinePricesService`, `MedicinePricesController`                   | `medicines`                  | Danh mục thuốc và giá bán                                                |
| `PharmacyDispensing`, `PharmacyService`, `PharmacyController`                     | `pharmacy` (module mới)      | Chuẩn bị, sẵn sàng và bàn giao thuốc; chưa có module cấp phát riêng      |
| `StockTransaction`                                                                | `stock_transactions`         | Lịch sử nhập/xuất kho; cấp phát vẫn ghi giao dịch trong cùng transaction |
| `Prescription`                                                                    | `prescriptions`              | Đơn thuốc, phát hành và điều kiện được mua                               |
| `PrescriptionItem`                                                                | `prescription_items`         | Nội dung thuốc bác sĩ kê; tách khỏi snapshot hóa đơn                     |
| `Examination`                                                                     | `examinations`               | Kết quả khám, nguồn liên kết đơn thuốc với lịch hẹn                      |
| `Appointment`                                                                     | `appointments`               | Lịch khám và liên kết bệnh nhân                                          |
| `TriageResult`                                                                    | `triage_results`             | Kết quả sàng lọc, không phải giao dịch thanh toán                        |
| `Patient`                                                                         | `patients`                   | Hồ sơ bệnh nhân mua thuốc                                                |
| `UserPatientAccess`                                                               | `user_patient_access`        | Quyền truy cập hồ sơ bệnh nhân                                           |
| `Doctor`, `DoctorShift`                                                           | `doctors`                    | Bác sĩ và ca trực; nhận diện bác sĩ cho giới hạn xác nhận thanh toán     |
| `Specialty`                                                                       | `specialties`                | Chuyên khoa                                                              |
| `User`, `UserProvider`                                                            | `users`                      | Tài khoản và nhà cung cấp đăng nhập                                      |
| `Permission`                                                                      | `permissions`                | Định nghĩa quyền                                                         |
| `Position`                                                                        | `positions`                  | Chức vụ                                                                  |
| `Notification`                                                                    | `notifications`              | Thông báo                                                                |
| `AuditLog`                                                                        | `audit_logs`                 | Nhật ký kiểm toán                                                        |
| `OutboxEvent`                                                                     | `commerce/commerce-workflow` | Sự kiện dùng chung giữa đơn thuốc, hóa đơn, thanh toán và nhà thuốc      |

`BaseEntity` là lớp nền dùng chung. `Auth` hiện chỉ là lớp rỗng, không có decorator `@Entity`, nên không phải bảng dữ liệu.

## Dependency giữa các module

- `CommerceAccessModule` cung cấp kiểm tra quyền, guard lâm sàng, JWT và API `/commerce/capabilities`. Các module sử dụng import trực tiếp module này.
- `InvoicesModule` import `InventoryModule` để giữ/giải phóng hàng; export `PurchaseInvoicesService` cho thanh toán và cấp phát.
- `PaymentsModule` import `InvoicesModule`, `InventoryModule`, `CommerceAccessModule`; export `PaymentsService`. Module này không còn `@Global()`.
- `PharmacyModule` import `InvoicesModule`, `InventoryModule`, `CommerceAccessModule`.
- `MedicinesModule` phụ trách API cập nhật giá bán và import `CommerceAccessModule` để kiểm tra quyền.
- `CommerceWorkflowModule` điều phối worker đối soát, hết hạn giữ hàng và outbox; import `PaymentsModule`, `InventoryModule`, `WebSocketModule`. Đăng ký tại `AppModule` để worker chỉ có một provider.

Cấu trúc thư mục được mô tả tại [Commerce README](../src/modules/commerce/README.md). `commerce-access` chứa phân quyền; `commerce-workflow` chứa worker và outbox; `shared` chứa DTO, pipe và hàm chuyển đổi response. Enums dùng chung nằm tại `src/core/enums/commom.enum.ts`, hàm nghiệp vụ dùng chung nằm tại `src/utils/commerce.utils.ts`. Các module hóa đơn, kho, thuốc và đơn thuốc không import implementation từ `payments`.

## Tương thích

API `/invoices`, `/invoices/:id/payments/*`, `/invoices/:id/refunds`, `/payments/*`, `/pharmacy/dispensings/*`, `/medicines/:id/selling-price` và `/commerce/capabilities` giữ nguyên. `InvoicePaymentsController` ở module thanh toán phụ trách các lệnh thanh toán dưới đường dẫn hóa đơn, tránh dependency vòng giữa `invoices` và `payments`.

Các controller chỉ nhận/validate input rồi gọi service. Truy vấn hoàn tiền đang chờ chuyển vào `PaymentsService`; cập nhật giá bán chuyển vào `MedicinePricesService`.

Không cần migration cho việc chuyển vị trí source. Registry `DATABASE_ENTITIES` và `TypeOrmModule.forFeature` đã được cập nhật theo module sở hữu.

## Truy cập dữ liệu

Các service và guard trong luồng thanh toán dùng Repository Options API: `find`, `findOne`, `findAndCount`, `exists`, `countBy`, `insert`, `update`, `upsert`, `increment` và `decrement`. Điều kiện lọc dùng `In`, `Not`, `IsNull`, `ILike` và các toán tử so sánh của TypeORM.

QueryBuilder dùng cho khóa đồng thời inventory/reservation theo thứ tự hạn dùng, insert bỏ qua sự kiện trùng và truy vấn hóa đơn có giữ hàng hết hạn. Các giá trị động được truyền qua parameters hoặc `.values()`. Không còn `DataSource.query`/`EntityManager.query` trong các module thanh toán vừa tách và các thao tác đơn thuốc liên quan.

Các thao tác trong transaction luôn dùng repository từ `EntityManager` của transaction. Find Options giữ khóa `pessimistic_write`; outbox dùng `skip_locked`. Transaction lồng của TypeORM tạo savepoint khi cấp lại hàng, giúp hoàn tác phần phân bổ chưa đủ mà vẫn ghi nhận khoản thanh toán thực tế.

`ConsumedEvent` ánh xạ bảng `consumed_events` đã có trong migration, dùng để chống xử lý lặp sự kiện. `commerceRecord` chuyển thuộc tính entity về tên cột của API hiện tại; tiền vẫn là chuỗi numeric và số lượng trong danh sách cấp phát vẫn là số.

## Kiểm tra

Build: `npm run build`.

Chạy các test liên quan với thư viện ESM đang cài trong dự án:

```bash
NODE_OPTIONS=--experimental-vm-modules npx jest --runInBand src/modules/payments src/modules/commerce --transformIgnorePatterns='/node_modules/'
```

Test HTTP dùng Supertest cần quyền mở cổng localhost tạm thời. Test tích hợp PostgreSQL dùng `npm run test:payments`; suite tự bỏ qua khi chưa có `TEST_DATABASE_URL` trỏ tới database thử nghiệm có tên kết thúc bằng `_test`.
