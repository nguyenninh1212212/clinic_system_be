# Triển khai mua thuốc và ZaloPay Sandbox

**Cập nhật:** frontend nay được tách cho hai repo local nhân viên và bệnh nhân. Xem [hướng dẫn tích hợp local](frontend-local-integration.md) và dùng hai patch riêng trong tài liệu đó; patch frontend cũ bên dưới chỉ là bản chuẩn bị trước khi có đường dẫn manager.

Backend đã được triển khai trong workspace hiện tại. Frontend được sửa trong `/tmp/clinic_patient_system_fe`, clone từ `https://github.com/nguyenninh1212212/clinic_patient_system_fe`, base commit `e823fecb86f318cb77ba078a1a52270164a5c50b`. Bản patch đầy đủ được lưu cùng tài liệu tại `frontend-prescription-payments.patch`. Chưa push hay deploy hai repo.

## Chính sách áp dụng

- Giá bán dùng `medicines.selling_price`; thuốc chưa có giá không được checkout. Giá vốn không được dùng thay giá bán.
- Mua toàn bộ đơn một lần, giữ hàng 15 phút. Giữ hàng chỉ tăng reserved quantity; xuất kho xảy ra khi bàn giao.
- Thanh toán đến trễ được ghi nhận đúng khoản tiền thực thu; thử phân bổ hàng lại. Nếu không đủ hàng hoặc đơn không hợp lệ, tạo yêu cầu hoàn tiền và không yêu cầu cấp phát.
- Hóa đơn đã thanh toán không hủy trực tiếp. Bệnh nhân có thể yêu cầu hoàn trước bàn giao; nhân viên có quyền xác nhận trả tiền mặt hoặc gửi/query hoàn ZaloPay.
- Bác sĩ được nhận diện bằng `doctors.user_id`; không được xác nhận tiền mặt hay hoàn tiền dù tài khoản có role admin/STAFF.
- Hóa đơn cũ giữ nguyên dữ liệu và status NULL, không tự gán PAID. Đơn thuốc cũ được giữ DRAFT và chặn phát hành lại nếu đã có issued_at; cần đối soát lịch sử trước khi mở lại luồng mua. Đây là mặc định bảo toàn lịch sử do chưa có nguồn xác nhận thanh toán cũ.

## Migration

Hai migration mới dành cho database clinic đã có schema hiện tại, không phải bootstrap database rỗng:

1. `1792454400000-PrescriptionPayments.ts`: mở rộng prescriptions/medicines/inventories/invoices/invoice_items; tạo payments/payment_events, reservations, dispensings, refunds, outbox và inbox; thêm resource vào enum permissions.
2. `1792454401000-PaymentPermissions.ts`: seed các permission sau khi enum migration đầu đã commit.

Runtime và CLI đều `synchronize: false`. Chạy từng migration trong transaction riêng để PostgreSQL cho phép dùng enum value mới. Migration giữ dữ liệu cũ; không có down xóa dữ liệu tài chính.

Trên bản sao database trước khi triển khai, kiểm tra tồn kho âm, orphan quan hệ và tên enum `permissions_resource_enum`. Các ràng buộc mới sẽ từ chối dữ liệu tồn kho không hợp lệ thay vì tự sửa/xóa. Backup trước khi chạy lên môi trường sử dụng thật.

```bash
npm run migration:show
npm run migration:run
npm run build
```

CLI trên dùng source TypeScript và dev dependencies. Datasource đã đăng ký đầy đủ `Position` và các entity tài chính, và hỗ trợ discovery cả `.ts`/`.js`. Nếu chạy CLI từ build artifact, môi trường phải cung cấp cùng cơ chế resolve alias `src/*` như ứng dụng hiện tại.

## Cấu hình Sandbox

Tham khảo `.env.zalopay.example`, nhập giá trị vào môi trường local/deployment. Không đưa KEY1/KEY2 vào frontend hoặc commit file `.env`.

```dotenv
ZALOPAY_APP_ID=<merchant sandbox app id>
ZALOPAY_KEY1=<create/query/refund key>
ZALOPAY_KEY2=<callback key>
ZALOPAY_CREATE_ORDER_URL=https://sb-openapi.zalopay.vn/v2/create
ZALOPAY_QUERY_ORDER_URL=https://sb-openapi.zalopay.vn/v2/query
ZALOPAY_REFUND_URL=https://sb-openapi.zalopay.vn/v2/refund
ZALOPAY_QUERY_REFUND_URL=https://sb-openapi.zalopay.vn/v2/query_refund
ZALOPAY_CALLBACK_URL=https://your-public-api.example/api/v1/payments/zalopay/callback
ZALOPAY_REDIRECT_URL=http://localhost:3001/patient/invoices
```

Provider giới hạn endpoint ở Sandbox v2, timeout HTTP 10 giây. Callback phải có HTTPS public và tới đúng prefix `/api/v1`. Reverse proxy cần chuyển tiếp callback JSON nguyên vẹn, cấu hình giới hạn request/rate phù hợp; không ghi raw callback/keys vào access log. Giới hạn chuỗi data callback ở 64 KiB qua DTO.

Create/query/refund ký bằng KEY1; callback xác minh bằng KEY2 trên chuỗi `data` nguyên bản. Mã giao dịch theo ngày Việt Nam, ID int64 giữ dưới dạng string. Merchant, mã attempt, invoice và số tiền được backend kiểm tra. Callback trả HTTP 200 với ACK của cổng; redirect không đổi trạng thái thanh toán.

Tài liệu chính thức đã kiểm tra:

- [Create order](https://docs.zalopay.vn/vi/docs/specs/order-create/)
- [Callback](https://docs.zalopay.vn/docs/developer-tools/knowledge-base/callback/)
- [API v2, query và refund](https://developer.zalopay.vn/v2/general/overview.html)

## Quyền và giá bán

Migration seed permission codes nhưng không tự gán quyền cho tất cả STAFF. Dùng chức năng phân quyền hiện có để cấp quyền theo nhiệm vụ:

| Permission                      | Sử dụng                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------- |
| INVOICE_CREATE / INVOICE_READ   | Hỗ trợ mua tại quầy / xem hóa đơn nhân viên                                     |
| CASH_PAYMENT_CREATE             | Xác nhận đã nhận đủ tiền mặt                                                    |
| PHARMACY_READ / PHARMACY_UPDATE | Xem và xử lý yêu cầu nhà thuốc                                                  |
| MEDICINE_PRICE_UPDATE           | Cập nhật giá bán                                                                |
| REFUND_UPDATE                   | Xác nhận/gửi/query hoàn tiền                                                    |
| INVOICE_IMPORT / INVOICE_EXPORT | Chứng từ lịch sử và Excel                                                       |
| PRESCRIPTION_READ               | Đọc danh sách đơn theo nhiệm vụ; bác sĩ không có quyền này chỉ xem đơn của mình |

ADMIN/SUPER_ADMIN dùng cơ chế RBAC hiện có, nhưng điều kiện cấm bác sĩ xác nhận tiền vẫn được kiểm tra riêng. Việc sửa/phát hành đơn chỉ dành cho bác sĩ phụ trách examination. Bệnh nhân và người có quan hệ truy cập đang active chỉ được mua/xem dữ liệu patient tương ứng. Quyền truy cập dùng `user_patient_access.user_id`, không dùng cột audit created_by; revoke đặt is_active=false.

Giá được nhập qua `PATCH /api/v1/medicines/:id/selling-price` với body `{"sellingPrice":15000}`. Generic medicine CRUD không cho thay sellingPrice. Snapshot invoice giữ nguyên khi giá bán đổi sau đó.

## API

Tất cả đường dẫn dưới đây có prefix `/api/v1`.

| Method/path                             | Ý nghĩa                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| POST /prescriptions                     | Tạo DRAFT, không nhận issuedAt/pharmacyStatus do client chỉ định                |
| POST /prescriptions/:id/issue           | ISSUED + outbox chỉ thông báo bệnh nhân                                         |
| POST /invoices                          | Body prescriptionId + purchaseChannel COUNTER/ONLINE; giá server và reservation |
| GET /invoices                           | page, limit<=100, patientId, status, search; scope server                       |
| GET /invoices/:id                       | Snapshot items và dispensing; response financial dùng snake_case                |
| POST /invoices/:id/payments/cash        | Xác nhận đã thu đủ tiền, chỉ tại quầy và đúng quyền                             |
| POST /invoices/:id/payments/zalopay     | Tạo/reuse attempt, trả checkout_url của cổng                                    |
| GET /invoices/:id/payments              | Lịch sử attempts                                                                |
| GET /payments/:id/status                | Trạng thái DB; worker query provider, GET không trực tiếp gọi cổng              |
| POST /payments/zalopay/callback         | Không JWT; xác minh MAC riêng                                                   |
| POST /invoices/:id/cancel               | Hủy unpaid và giải phóng hold                                                   |
| POST /invoices/:id/refunds              | Body reason; yêu cầu hoàn trước bàn giao                                        |
| GET /payments/refunds/pending           | Danh sách yêu cầu hoàn cần xử lý                                                |
| POST /payments/refunds/:id/confirm      | CASH: xác nhận đã trả tiền; ZALOPAY: gửi/query hoàn thật                        |
| GET /invoices/:id/dispensing            | Bệnh nhân xem tiến độ theo scope invoice                                        |
| GET /pharmacy/dispensings               | Danh sách nhà thuốc và snapshot thuốc                                           |
| POST /pharmacy/dispensings/:id/prepare  | PENDING → PREPARING                                                             |
| POST /pharmacy/dispensings/:id/ready    | PREPARING → READY, thông báo bệnh nhân                                          |
| POST /pharmacy/dispensings/:id/complete | READY → DISPENSED; xuất kho đúng một lần                                        |
| GET /commerce/capabilities              | Quyền UI, đã loại bác sĩ khỏi thao tác xác nhận tiền                            |
| PATCH /medicines/:id/selling-price      | Cập nhật giá bằng quyền quản lý giá                                             |

Luồng chứng từ cũ gồm create/list/detail/charts/import/export chuyển sang `/legacy/invoices`. Chứng từ này không được chuyển thành thanh toán/cấp phát qua các API tài chính mới. Frontend vẫn có tab Chứng từ / Excel dùng các API đó.

## RabbitMQ, worker và WebSocket

CommerceWorker tận dụng cấu hình RabbitMQ hiện có, tạo durable queue `clinic.commerce`, bind bảy event nghiệp vụ vào exchange `clinic.direct`. Worker tự kết nối lại khi broker lỗi, không cần bật consumer queue mới trong main.ts. Không phụ thuộc delayed-message exchange cho luồng tài chính.

- Business transaction ghi outbox; publisher chỉ đánh dấu published sau confirm và từ chối unroutable message.
- Consumer ghi inbox và tạo dispensing cùng transaction, unique invoice_id ngăn cấp phát lặp.
- Worker kiểm tra reservation hết hạn mỗi tick 5 giây; query tối đa 10 attempts mỗi batch, theo dõi các attempts chưa SUCCESS trong 7 ngày. Callback đã xác minh vẫn được xử lý sau cửa sổ polling này.
- Khi create HTTP timeout, attempt PENDING vẫn tồn tại để query; retry không tạo đơn cổng thứ hai. Không chuyển sang cash khi attempt còn active. Hết thời hạn có thể thử phương thức khác; tiền đến trễ được ghi nhận và hoàn nếu đã có khoản thanh toán khác.
- Hoàn ZaloPay phải có thao tác của người có quyền; lần gọi đầu gửi refund, lần sau query cùng merchant refund ID. Kết quả timeout/không rõ giữ PROCESSING để đối soát, không tự gán hoàn thành hoặc gửi refund ID mới.
- Socket phát theo `user_ID` và department `PHARMACY` do server xác định. Payload chỉ có ID/trạng thái liên quan, client invalidate query và refetch khi reconnect. Không coi socket là nguồn xác nhận tài chính duy nhất.

Theo dõi outbox chưa published, refunds chưa SUCCESS và attempts cũ trong vận hành; các bản ghi vẫn được giữ để đối soát sau sự cố. Luồng không bảo đảm socket delivery chính xác một lần; inbox bảo vệ side effect database.

## Frontend

Trong repo frontend đã thêm `commerce.api.ts` và `features/commerce/CommercePages.tsx`, nối vào ứng dụng hiện có:

- Bệnh nhân: xem đơn đã phát hành và liều dùng; chọn chưa mua, mua tại quầy hoặc online; mở checkout/QR do ZaloPay cung cấp; xem invoice, lịch sử attempts và trạng thái nhà thuốc; yêu cầu hoàn tiền.
- Thu ngân: tìm invoice, xem giá snapshot, xác nhận tiền mặt sau bước xác nhận đã nhận đủ, hoặc mở thanh toán ZaloPay. Không có nút tự xác nhận ZaloPay thành công.
- Nhà thuốc: danh sách và thuốc theo snapshot; prepare/ready/complete.
- Nhân viên được phân quyền: giá bán, xử lý hoàn tiền và tab chứng từ/Excel cũ.
- Bác sĩ: tạo/sửa DRAFT, thêm thuốc từ API thực và phát hành đơn; bỏ chỉnh trực tiếp trạng thái quầy dược và thời điểm issue.
- Axios/TanStack Query/MUI được tái sử dụng; form giá bán dùng React Hook Form/Zod. Cache phân biệt tài khoản/profile; socket refetch và polling hỗ trợ khôi phục trạng thái.

Để áp dụng patch vào checkout frontend đúng base commit:

```bash
git apply --check /path/to/clinic_management_system_be/docs/frontend-prescription-payments.patch
git apply /path/to/clinic_management_system_be/docs/frontend-prescription-payments.patch
npm ci
npm run lint
npm run build
npm run test:patient-portal
```

Checkout đã sửa cũng sẵn tại `/tmp/clinic_patient_system_fe`; patch giúp lưu thay đổi bền vững cùng backend. Không dùng mock payment trong runtime.

## Kiểm thử và phạm vi xác minh

```bash
npm test -- --runInBand --testPathPatterns=modules/payments
TEST_DATABASE_URL=postgres://postgres:<test-password>@127.0.0.1:55439/clinic_payments_test npm run test:payments
```

Integration suite chỉ chạy khi cung cấp TEST_DATABASE_URL có tên database kết thúc `_test`; tạo schema riêng theo UUID và xóa schema đó sau test. Fixture mô phỏng schema trước thay đổi, rồi chạy cả hai migration thực. Không dùng synchronize, `.env` hay database thật cho suite này.

Đã kiểm tra build backend; 32 unit/protocol/authorization/HTTP/metadata tests và 30 PostgreSQL integration tests; PostgreSQL integration gồm snapshot, không mua, cash, race, thiếu hàng, callback sai/lặp/trễ, sai số tiền, refund, outbox confirm/failure/unroutable và cấp phát một lần. Transport RabbitMQ và ZaloPay trong test dùng test doubles; transaction, khóa và constraints chạy trên PostgreSQL 16 thật. Frontend kiểm tra TypeScript, build và 20 test patient portal.

Chưa kiểm thử giao dịch merchant Sandbox thật, trình duyệt tương tác đầu cuối hay RabbitMQ server thật trong lượt này. `.env` hiện chưa có APP_ID/KEY1/KEY2/callback Sandbox. Sau khi cấu hình merchant và HTTPS, cần smoke test ba case mua thuốc và refund trên Sandbox trước khi bật tính năng cho người dùng. Build frontend có cảnh báo bundle lớn hơn 500 kB, không làm build thất bại.
