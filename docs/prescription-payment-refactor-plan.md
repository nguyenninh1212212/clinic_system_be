# Kế hoạch refactor mua thuốc, hóa đơn và thanh toán

Ngày phân tích: 20/10/2026. Đây là bản phân tích trước triển khai. Người dùng đã duyệt sellingPrice và chính sách mua toàn bộ/giữ hàng 15 phút. Kết quả triển khai và các mặc định bảo toàn dữ liệu lịch sử được ghi tại [hướng dẫn triển khai](prescription-payments-setup.md).

## 1. Kiến trúc hiện tại và phần tái sử dụng

| Thành phần                   | Hiện trạng trong source                                                                                              | Hướng xử lý                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Prescription                 | `prescriptions` liên kết duy nhất với examination; có items, issuedAt, validUntil và pharmacyStatus                  | Giữ quan hệ khám bệnh, thêm trạng thái kê đơn độc lập                                          |
| PrescriptionItemsService     | CRUD riêng; mỗi thay đổi gửi `prescription.updated` tới room `pharmacy`                                              | Chỉ sửa bản nháp; phát hành sau khi đủ items; bỏ yêu cầu nhà thuốc khi kê đơn                  |
| PrescriptionsService.create  | Tự đặt issuedAt và gửi `prescription.created` tới nhà thuốc ngay                                                     | Tạo DRAFT; lệnh issue tạo ISSUED và thông báo bệnh nhân qua outbox                             |
| Invoice / InvoiceItem        | Hỗ trợ MEDICINE và COST, thông tin người mua, Excel, biểu đồ; chưa có liên kết prescription và trạng thái thanh toán | Mở rộng entity hiện có, giữ invoiceNumber và lineTotal để giảm đổi tên API                     |
| InvoicesService              | Nhận unitPrice từ client; create chưa dùng transaction; import dùng transaction                                      | Luồng mua đơn thuốc chỉ nhận prescriptionId, purchaseChannel; snapshot giá server              |
| Medicine                     | Có tên, đơn vị, phân loại; chưa có giá bán                                                                           | Cần quyết định nguồn giá; không suy ra từ giá vốn                                              |
| Inventory                    | Theo lô, hạn dùng, quantity và unitCost                                                                              | Tái sử dụng lô; thêm reservedQuantity, reservation và khóa hàng                                |
| InventoryService.adjustStock | Đọc quantity rồi ghi lại, chưa khóa; update cho phép sửa quantity trực tiếp                                          | Tất cả đường sửa tồn kho cần kiểm tra reservation và cập nhật nguyên tử                        |
| StockTransactionsService     | CRUD sổ giao dịch; create chỉ lưu giao dịch, không đổi inventory                                                     | Xuất kho mới phải cập nhật inventory và ghi OUT cùng transaction                               |
| JWT / RBAC                   | Có JwtGuard, RolesGuard, PermissionGuard, decorator và bảng permissions                                              | Tái sử dụng; bổ sung tài nguyên tài chính, quyền xác nhận tiền mặt và cấp phát                 |
| Controllers                  | Prescription, prescription items và invoice chưa áp dụng guard tương ứng                                             | Bảo vệ cả API mới và đường CRUD/import/export cũ có thể bypass                                 |
| Quan hệ bệnh nhân            | Patient.userId, UserPatientAccess có userId/patientId; service dùng createdBy để tra quyền                           | Tra theo userId đúng entity; không xem audit createdBy là quyền sở hữu                         |
| Doctor                       | Có doctors.user_id; UserRole chưa có DOCTOR/CASHIER/PHARMACIST                                                       | Nhận diện bác sĩ bằng quan hệ Doctor, phân quyền thu ngân/nhà thuốc rõ ràng                    |
| RabbitMQ                     | Có durable exchange/queue, manual ack; emit bỏ qua khi mất kết nối, chưa có outbox                                   | Mở rộng topology; thêm publisher confirm, outbox/inbox và retry                                |
| WebSocket                    | JWT khi kết nối, room user_ID và department_CODE                                                                     | Gửi tới các room được server xác định; không broadcast bệnh án                                 |
| Database config              | CLI datasource synchronize=false; runtime bật synchronize khi development                                            | Tắt synchronize ở runtime; migration tường minh cho mọi môi trường                             |
| Migrations/tests             | CLI trỏ src/migrations nhưng thư mục chưa có; nhiều test chỉ kiểm tra khởi tạo thiếu dependency                      | Thêm migrations, test nghiệp vụ và integration PostgreSQL riêng                                |
| Bootstrap                    | Prefix `/api/v1`; chưa thấy global ValidationPipe; chỉ kết nối consumer queue APPOINTMENT                            | ValidationPipe cho controller mới để hạn chế ảnh hưởng DTO cũ; kết nối thêm consumer tài chính |

Checkout hiện tại chỉ có NestJS backend, không có React frontend. Không sửa thay đổi người dùng đang có tại `src/modules/auth/strategies/google.strategy.ts`.

## 2. Luồng đích và ranh giới module

```mermaid
flowchart LR
  Draft[Prescription DRAFT] --> Issue[ISSUED]
  Issue --> Patient[Bệnh nhân nhận thông báo]
  Patient --> Buy[Xác nhận mua]
  Buy --> Invoice[Invoice + snapshot + giữ hàng]
  Invoice --> Cash[Thu ngân xác nhận CASH]
  Invoice --> Zalo[ZaloPay create order]
  Zalo --> Verify[Callback hoặc query được backend xác minh]
  Cash --> Paid[Payment SUCCESS + Invoice PAID + outbox]
  Verify --> Paid
  Paid --> MQ[RabbitMQ INVOICE.PAID]
  MQ --> Dispense[Pharmacy dispensing duy nhất cho invoice]
  Dispense --> Ready[PREPARING rồi READY]
  Ready --> Complete[DISPENSED + xuất kho]
```

- PrescriptionsModule quản lý bản nháp/phát hành/hủy và bất biến nội dung đã phát hành. Không tạo invoice khi bệnh nhân chưa mua.
- InvoicesModule quản lý mua thuốc, snapshot, hủy hóa đơn chưa trả tiền và quyền truy cập hóa đơn.
- PaymentsModule quản lý attempts, thu tiền mặt, query, callback và reconciliation; provider interface tách khỏi nghiệp vụ invoice. ZaloPayProvider chỉ giao tiếp cổng.
- PharmacyModule quản lý chuẩn bị/bàn giao; yêu cầu invoice PAID, prescription ISSUED và còn hiệu lực.
- Inventory reservation service quản lý giữ, giải phóng và xuất kho. Không dùng trừ quantity để biểu diễn giữ hàng.
- OutboxModule ghi event cùng transaction nghiệp vụ; worker gửi qua RabbitMQ có confirm; consumer inbox chống xử lý lặp.

## 3. Schema đề xuất

Giữ tên cột snake_case và UUID theo conventions. Tiền lưu numeric, xử lý bằng số nguyên đồng VND đã kiểm tra miền an toàn; không cộng tiền bằng floating point. Cột tiền cũ scale=2 giữ nguyên cho dữ liệu lịch sử, luồng ZaloPay chỉ chấp nhận tổng số nguyên VND.

| Bảng                 | Thay đổi và ràng buộc                                                                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| prescriptions        | Thêm status DRAFT/ISSUED/CANCELLED; giữ examination_id unique, issued_at, valid_until và pharmacy_status cũ trong giai đoạn tương thích                                             |
| prescription_items   | Giữ thông tin bác sĩ; khóa sửa/xóa khi đã phát hành hoặc có hóa đơn, tránh thay đổi nội dung sau khi mua                                                                            |
| medicines            | Đề xuất selling_price nullable và CHECK > 0 nếu có; thuốc chưa có giá bị từ chối checkout                                                                                           |
| invoices             | Thêm prescription_id nullable, purchase_channel nullable cho legacy, status nullable cho legacy chờ đối soát, subtotal, paid_at, cancelled_at; invoiceNumber tiếp tục là mã hóa đơn |
| invoice_items        | Thêm prescription_item_id nullable cho legacy; tiếp tục dùng quantity, unit_price, line_total làm snapshot                                                                          |
| payments             | invoice_id FK RESTRICT; method/provider/status/amount; app_trans_id unique; zp_trans_id dạng string unique khi có; checkout_url, expires_at, confirmed_by FK, paid_at, timestamps   |
| payment_events       | payment_id, event_type, payload đã lọc thông tin nhạy cảm, payload_hash/dedupe_key unique, timestamps; ghi lịch sử xác minh và đối soát                                             |
| pharmacy_dispensings | invoice_id unique FK RESTRICT, prescription_id FK RESTRICT, status, prepared_by/dispensed_by, prepared_at/dispensed_at, timestamps                                                  |
| inventories          | reserved_quantity default 0; CHECK quantity >= 0, reserved_quantity >= 0 và reserved_quantity <= quantity                                                                           |
| stock_reservations   | invoice_id, inventory_id, quantity nguyên dương, status ACTIVE/RELEASED/CONSUMED, expires_at; unique invoice_id/inventory_id                                                        |
| outbox_events        | UUID event ID, aggregate ID, event type, payload tối thiểu, dedupe_key unique, published_at, retry/lease metadata                                                                   |
| consumed_events      | consumer_name/event_id unique, processed_at; ghi cùng transaction xử lý business event                                                                                              |
| refunds              | Đề xuất sổ hoàn tiền riêng: payment_id, amount, reason, provider reference, status, người duyệt; tránh coi Invoice REFUNDED là bằng chứng đã trả tiền                               |

Một prescription có nhiều hóa đơn lịch sử đã hủy, tối đa một hóa đơn chưa hủy/đã thực hiện. Partial unique index trên prescription_id cho các trạng thái PENDING_PAYMENT, PAID, REFUND_PENDING, REFUNDED ngăn bán lại cùng đơn. Chính sách mua từng phần hoặc mua lại sau hoàn tiền cần xác nhận riêng.

Một invoice có nhiều payment attempts. Partial unique index chỉ cho một attempt PENDING/PROCESSING tại một thời điểm; khóa invoice là điểm tuần tự hóa cash, callback, query, cancel và đổi phương thức. Không dùng unique SUCCESS để bỏ qua khoản tiền thực tế thu trùng: giao dịch thứ hai vẫn phải được ghi nhận và đưa vào đối soát/hoàn tiền.

## 4. State machine

| Đối tượng       | Transition hợp lệ                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Prescription    | DRAFT → ISSUED hoặc CANCELLED; ISSUED → CANCELLED chỉ khi không gây mất quyền lợi invoice đã trả tiền, nếu có phải xử lý hoàn tiền                     |
| Invoice         | PENDING_PAYMENT → PAID hoặc CANCELLED; PAID → REFUND_PENDING → REFUNDED; hoàn tiền lỗi giữ REFUND_PENDING với audit/retry                              |
| Payment         | PENDING → PROCESSING, FAILED, EXPIRED hoặc CANCELLED; PROCESSING → SUCCESS, FAILED, EXPIRED hoặc CANCELLED                                             |
| Late settlement | EXPIRED/CANCELLED/FAILED → SUCCESS chỉ qua bằng chứng server từ provider; luôn lưu late settlement và quyết định fulfill/refund trong cùng transaction |
| Dispensing      | PENDING → PREPARING → READY → DISPENSED; trạng thái trước DISPENSED → CANCELLED theo chính sách hoàn tiền; DISPENSED là terminal                       |

Client chỉ gửi lệnh nghiệp vụ, không có DTO cho set payment/invoice status. Frontend redirect chỉ điều hướng và yêu cầu backend đọc lại trạng thái.

## 5. Transaction và concurrency

1. Tạo hóa đơn: xác thực quyền patient → khóa prescription → kiểm tra ISSUED, hiệu lực và items → lấy giá server → khóa các inventory theo thứ tự cố định → phân bổ FEFO, bỏ lô hết hạn → tăng reserved_quantity → tạo snapshot/invoice/reservations → ghi INVOICE.CREATED vào outbox → commit. Request lặp trả invoice đang có sau khi kiểm tra quyền và ý định mua.
2. Tạo ZaloPay attempt: khóa invoice, kiểm tra tiền/giữ hàng và attempt đang chạy; lưu attempt với appTransId trước khi gọi HTTP. Gọi provider ngoài transaction; sau đó cập nhật checkout URL có điều kiện. Nếu timeout, giữ trạng thái chưa rõ để query cùng appTransId; không tự tạo giao dịch mới gây thu trùng.
3. Thu tiền mặt: kiểm tra người có quyền và không là bác sĩ; khóa invoice; chặn khi còn attempt ZaloPay chưa có kết quả cuối; ghi Payment SUCCESS, paidAt, confirmedBy, Invoice PAID, outbox INVOICE.PAID cùng transaction.
4. Callback/query: xác minh cổng → khóa invoice trước payment theo thứ tự thống nhất → so merchant, appTransId, amount và invoice snapshot → ghi payment_events → settlement idempotent → PAID + outbox. Callback lặp trả ACK thành công sau khi kiểm tra cùng settlement.
5. Hết hạn: worker khóa invoice và reservations trước khi release; query provider để giảm trường hợp thanh toán đang chạy. Giải phóng giữ hàng không đồng nghĩa provider không thể báo tiền đã thu. Late success thử phân bổ lại; nếu không thể fulfill, ghi tiền thu thành công và REFUND_PENDING, không gửi dispensing.
6. INVOICE.PAID consumer: kiểm tra trạng thái DB, insert dispensing bằng unique invoice_id, ghi inbox + PHARMACY.DISPENSING_REQUESTED outbox cùng transaction; ACK sau commit. Broker gửi lại không tạo yêu cầu mới.
7. Chuẩn bị/READY: khóa dispensing và invoice, kiểm tra đơn còn hợp lệ; ghi người chuẩn bị/thời gian và outbox PHARMACY.DISPENSING_READY.
8. Bàn giao: khóa invoice, prescription, dispensing và inventory theo thứ tự thống nhất; kiểm tra PAID/ISSUED/còn hạn, lô chưa hết hạn và reservations hợp lệ; giảm quantity và reserved_quantity một lần, ghi StockTransaction OUT, chuyển reservation CONSUMED và dispensing DISPENSED cùng transaction.
9. Hủy/hoàn tiền: unpaid cancel giải phóng reservation và ghi INVOICE.CANCELLED. Paid cancel là yêu cầu hoàn tiền, khóa dispensing để không đua với bàn giao. Chỉ đánh dấu REFUNDED sau xác nhận hoàn tiền thật; không tự hoàn tồn kho cho thuốc đã giao.
10. Mọi đường điều chỉnh/xóa/import tồn kho phải tôn trọng reserved_quantity; không chỉ bảo vệ luồng checkout. Deadlock/serialization failures retry có giới hạn; unique constraints là lớp bảo vệ cuối.

Outbox publisher chỉ đánh dấu published sau broker confirm và xử lý unroutable message; khi mất kết nối giữ event để retry. Crash giữa publish và đánh dấu sẽ gửi lặp, vì vậy event ID ổn định và inbox bắt buộc. WebSocket mang event ID để client bỏ lặp và refetch API khi reconnect; không hứa delivery chính xác một lần cho socket.

## 6. ZaloPay Sandbox

Đã kiểm tra tài liệu chính thức ngày 20/10/2026:

- [Create order](https://docs.zalopay.vn/vi/docs/specs/order-create/).
- [Callback](https://docs.zalopay.vn/docs/developer-tools/knowledge-base/callback/).
- [API v2: create/query/refund](https://developer.zalopay.vn/v2/general/overview.html).

Dùng API v2 create `https://sb-openapi.zalopay.vn/v2/create`, query `https://sb-openapi.zalopay.vn/v2/query`. Create MAC dùng KEY1 trên app_id|app_trans_id|app_user|amount|app_time|embed_data|item. Query MAC dùng KEY1 theo công thức API query. Callback dùng KEY2 trên chuỗi data nguyên bản, so sánh constant-time trước khi parse và áp dụng nghiệp vụ. appTransId bắt đầu yyMMdd theo Asia/Ho_Chi_Minh, cộng phần duy nhất không vượt giới hạn 40 ký tự.

ConfigModule đọc các biến ZALOPAY_APP_ID, ZALOPAY_KEY1, ZALOPAY_KEY2, ZALOPAY_CREATE_ORDER_URL, ZALOPAY_QUERY_ORDER_URL, ZALOPAY_CALLBACK_URL, ZALOPAY_REDIRECT_URL. Callback là URL HTTPS public có prefix `/api/v1`; redirect phải thuộc cấu hình server. Cấu hình timeout HTTP và thời hạn giữ hàng tường minh. Không đưa dữ liệu chẩn đoán/thuốc vào mô tả thanh toán hoặc log KEY/MAC/raw callback. Lưu zpTransId dạng string để tránh mất độ chính xác int64.

Không gọi create lại chỉ vì HTTP timeout; query attempt đã lưu. Không cho nhân viên xác nhận ZaloPay thành công. Callback HTTP response phải đúng schema ACK của cổng, không bị response interceptor đổi cấu trúc; input sai MAC không thay đổi dữ liệu tài chính.

## 7. API và authorization dự kiến

Tất cả đường dẫn dưới đây có prefix `/api/v1`, giữ conventions NestJS/class-validator/Swagger. Controller mới dùng ValidationPipe với whitelist + forbidNonWhitelisted + transform và ParseUUIDPipe. Áp dụng JWT cùng quyền ở service; callback tách controller xác thực MAC.

| API                                     | Quyền/ý nghĩa                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------ |
| POST /prescriptions/:id/issue           | Bác sĩ phụ trách; phát hành bản nháp đủ items                                              |
| POST /invoices                          | Bệnh nhân có quyền mua; body prescriptionId/purchaseChannel, giá từ server                 |
| GET /invoices; GET /invoices/:id        | Scope theo patient được phép hoặc nhân viên có quyền; filter từ client không mở rộng scope |
| POST /invoices/:id/payments/zalopay     | Bệnh nhân được phép hoặc nhân viên tại quầy; trả checkoutUrl/QR từ provider                |
| POST /invoices/:id/payments/cash        | Chỉ nhân viên có quyền thu tiền mặt, loại bác sĩ cả khi có role STAFF/admin                |
| GET /invoices/:id/payments              | Cùng scope invoice, response đã lọc thông tin nhạy cảm                                     |
| GET /payments/:id/status                | Kiểm tra quyền invoice trước query provider; giới hạn tần suất                             |
| POST /payments/zalopay/callback         | Không JWT; MAC + merchant + attempt + amount + invoice                                     |
| POST /invoices/:id/cancel               | Unpaid cancel; paid chuyển yêu cầu hoàn tiền theo quyền                                    |
| GET /pharmacy/dispensings               | Nhân viên có quyền nhà thuốc                                                               |
| POST /pharmacy/dispensings/:id/prepare  | Bắt đầu chuẩn bị                                                                           |
| POST /pharmacy/dispensings/:id/ready    | Hoàn tất chuẩn bị và báo bệnh nhân                                                         |
| POST /pharmacy/dispensings/:id/complete | Bàn giao, xuất kho trong transaction                                                       |
| GET /invoices/:id/dispensing            | Bệnh nhân đọc trạng thái cấp phát invoice mình được phép                                   |

Cần bổ sung resource/action hoặc permission code cho xác nhận tiền mặt, quản lý giá, nhà thuốc và hoàn tiền. Guard ADMIN bypass hiện tại không thay thế điều kiện cấm bác sĩ xác nhận thanh toán. Query theo Doctor.userId phía server thay vì chỉ tin JWT role.

Các API Excel/charts cũ phải áp dụng scope/permission tương ứng. Không để import hoặc generic invoice create tạo chứng từ có thể đi thẳng vào settlement mà bỏ qua giá server/đơn thuốc. Chính sách legacy và hóa đơn COST phải được xác nhận trước khi thay POST /invoices.

## 8. Migration và tương thích

1. Kiểm kê schema thực tế trên database thử nghiệm; repo chưa có baseline migration, không giả định database trống. Backup và kiểm tra orphan/duplicate trước thay đổi.
2. Migration mở rộng: thêm cột nullable cho legacy, enum, bảng payment/dispensing/reservation/outbox/inbox/refund, indexes và constraints. Không drop/rename dữ liệu kê đơn/hóa đơn/lô cũ.
3. Không tự coi invoice cũ là PAID hoặc tự tạo dispensing cho prescription cũ. Backfill status chỉ từ nguồn được xác nhận; lưu dấu legacy để chặn payment/fulfillment khi chưa đối soát. Dữ liệu prescription/pharmacyStatus cũ cần chính sách chuyển đổi riêng.
4. Nhập giá bán được người quản lý xác nhận; kiểm tra completeness trước mở checkout.
5. Tắt runtime synchronize; thêm script migration CLI hỗ trợ alias src và compiled paths. Thử up trên fixture có dữ liệu cũ và chứng minh không mất dữ liệu; không chạy migration lên DB cấu hình hiện tại trong bước phân tích.
6. Triển khai backend và worker/consumer trước khi mở UI mới; giữ feature flag để không có khoảng thời gian code mới hoạt động trên schema cũ.
7. Các thay đổi ảnh hưởng client: create prescription thành DRAFT, thêm issue, khóa sửa đơn ISSUED, chuyển queue pharmacy sang paid dispensing, POST invoice bỏ giá client trong luồng mua thuốc. Cập nhật frontend đồng bộ.
8. Rollback ứng dụng bằng feature flag/release trước; không dùng down migration xóa bảng đã có dữ liệu thanh toán. Down chỉ áp dụng môi trường rỗng/thử nghiệm hoặc theo kế hoạch phục hồi được duyệt.

## 9. Trình tự triển khai và kiểm chứng

1. Chốt giá bán, quyền bác sĩ/thu ngân, mua toàn bộ hay một phần, legacy, TTL và hoàn tiền.
2. Thêm enums/state machine/entities/migrations; build và integration migration giữ dữ liệu.
3. Prescription draft/issue + ownership + outbox; test bệnh nhân không mua không tạo invoice/dispensing.
4. Invoice snapshot + reservations + mọi đường sửa tồn kho; integration PostgreSQL cho checkout đồng thời và hết hàng.
5. Payments/provider/callback/query/reconciliation; test tiền mặt, chữ ký sai, merchant/amount sai, callback lặp/trễ, timeout create, đổi phương thức, double payment và cash/callback race.
6. Outbox confirm publisher và inbox consumer; test broker unavailable, publish rồi crash, redelivery, event chỉ tới nhà thuốc khi paid.
7. Dispensing chuẩn bị/ready/complete; test không paid không cấp phát, hết hạn đơn/lô thuốc, complete lặp, tranh chấp refund/complete và trừ kho đúng một lần.
8. Hoàn tiền thật và đối soát; test request lặp, provider timeout và tiền thừa. Không dùng mock payment trong runtime; test double chỉ trong test.
9. Frontend tại repo được cung cấp: React/MUI + TanStack Query/Axios cho bệnh nhân/thu ngân/nhà thuốc; socket invalidate query, polling có giới hạn, không coi redirect là kết quả thanh toán.
10. Chạy unit tests có nội dung nghiệp vụ, integration trên PostgreSQL test riêng và RabbitMQ test riêng, build/typecheck. Sandbox smoke test thật khi có merchant credentials và callback HTTPS. Báo rõ test nào chưa chạy và lý do; không kết nối DB thật cho e2e mặc định.

## 10. Quyết định đang chờ

- Giá bán: đề xuất thêm medicines.sellingPrice, nhân viên có quyền cập nhật; chưa có giá thì chặn mua. Có cần bảng giá riêng không?
- Mua/giữ hàng/hoàn tiền: đề xuất mua toàn bộ một lần, giữ 15 phút; late success thử giữ lại rồi REFUND_PENDING nếu thiếu; chỉ hoàn trước bàn giao. Cần xác nhận mua từng phần, thời hạn đơn và hoàn sau bàn giao nếu có.
- Legacy: invoice cũ là lịch sử chờ đối soát hay có nguồn chứng minh đã thanh toán? Có giữ luồng hóa đơn COST/Excel để lập chứng từ riêng không? Không tự gán PAID.
- Bác sĩ: đề xuất nhận diện bằng doctors.user_id để cấm xác nhận tiền mặt dù role là STAFF; cần xác nhận các tài khoản kiêm nhiệm.
- Frontend: cần đường dẫn repo; checkout này không chứa React app.

Các đề xuất trên chưa phải logic đã được triển khai. Chờ xác nhận những quyết định nghiệp vụ ảnh hưởng tiền và dữ liệu cũ trước khi sửa application code theo yêu cầu của task.
