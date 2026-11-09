# Chatbot hỗ trợ bệnh nhân tìm khoa khám

Luồng: `clinic_patient_system_fe → NestJS /api/v1/ai/chat → FastAPI /api/v1/chat`.
Frontend dùng cùng API client và access token bệnh nhân hiện có; không gọi FastAPI trực tiếp.

## Chạy local

1. Trong `clinic_management_system_ai`:

   ```bash
   source .venv/bin/activate
   python -m pip install -r requirements.txt
   python -m uvicorn app.main:app --host 127.0.0.1 --port 8002
   ```

   Model NER phải có tại `models/symptom_ner_model/final` và bộ kiến thức tại
   `training/dataset/disease/disease_knowledge_base.csv`. Nếu dùng Ollama,
   chạy `ollama serve` và cài model `qwen2.5:3b` bằng `ollama pull qwen2.5:3b`.
   Khi Ollama không sẵn sàng, AI vẫn hỏi theo mẫu sau khi hết thời gian chờ.

2. Backend: có thể thêm vào `.env` (các giá trị này cũng là mặc định):

   ```dotenv
   AI_SERVICE_URL=http://127.0.0.1:8002/api/v1
   AI_SERVICE_TIMEOUT_MS=60000
   ```

   Chạy `npm run dev` trong `clinic_management_system_be`, cùng PostgreSQL,
   Redis và RabbitMQ theo cấu hình hiện có của dự án. `CORS_ORIGIN` cần bao gồm
   địa chỉ frontend bệnh nhân, ví dụ `http://localhost:3001`.
   Khi chạy container, đổi `127.0.0.1` trong `AI_SERVICE_URL` thành hostname của
   dịch vụ AI mà backend truy cập được. URL phải bao gồm `/api/v1`.

3. Frontend: chạy `npm run dev` trong `clinic_patient_system_fe`.
   `VITE_API_BASE_URL` mặc định là `http://localhost:8000/api/v1`.
   Đăng nhập bằng tài khoản bệnh nhân rồi bấm **Tìm khoa khám** ở góc dưới bên phải.

## API

- `POST /api/v1/ai/chat`, Bearer access token tài khoản bệnh nhân.
- Body: `{ "message": "Tôi bị đau đầu", "conversation_id": "<UUID v4>" }`.
  `message` được trim và giới hạn 1–2000 ký tự; `conversation_id` có thể bỏ qua
  ở lượt đầu, backend sẽ tạo mới. Các lượt sau dùng lại ID trả về.
- Response theo envelope chung `{ code, message, data, timestamp }`.
  `data` giữ các trường `status`, `message`, `finished`, `symptoms`, `llm_used`,
  `warning`, `department_triage` của AI. `conversation_id` là ID công khai.
  `booking_recommendation` chứa khoa trong hệ thống, tối đa 3 bác sĩ và thông báo
  để đặt lịch khi AI đã có kết quả gợi ý khoa rõ ràng.
- `DELETE /api/v1/ai/chat/:conversationId` xóa phiên chat của tài khoản hiện tại.
- `400`: dữ liệu không hợp lệ; `401/403`: không có phiên đăng nhập/tài khoản không
  phải bệnh nhân; `502/503/504`: AI trả lỗi, chưa sẵn sàng hoặc quá thời gian chờ.

Backend tạo khóa phiên AI từ cả tài khoản và UUID cuộc trò chuyện. Hai tài khoản
cùng gửi một UUID vẫn có hai phiên AI riêng. Không gửi access token hay thông tin
định danh bệnh nhân đến AI. Không tự gửi lại request khi AI lỗi vì lượt trước có
thể đã được xử lý. Frontend giữ bản nháp để bệnh nhân quyết định gửi lại.

Khung chat giữ lịch sử trong bộ nhớ khi thu gọn/chuyển trang, xóa khi tải lại hoặc
đổi tài khoản. Nút cuộc trò chuyện mới xóa phiên AI trước khi làm sạch giao diện.
AI hiện giữ phiên trong RAM, hết hạn sau 30 phút và mất khi khởi động lại; chạy
một worker FastAPI cho cấu hình này, vì nhiều worker chưa chia sẻ trạng thái.

Khung chat hiển thị câu hỏi bổ sung, gợi ý khoa cuối luồng và cảnh báo cấp cứu do
AI trả về. Khi AI chưa đủ dữ liệu hoặc có nhiều khoa tương đương, giao diện hiển
thị thông báo tương ứng. Backend ánh xạ tên khoa AI sang chuyên khoa đang hoạt động trong cơ sở dữ liệu,
chuẩn hóa chữ hoa/thường, dấu tiếng Việt và tiền tố "Khoa"/"Chuyên khoa". Không
đoán khoa khác nếu không có tên khớp hoặc có nhiều tên khớp.

Khi AI hoàn tất hoặc trả kết quả cuối luồng, gợi ý tối đa 3 bác sĩ cùng khoa,
chỉ lấy bác sĩ và tài khoản đang hoạt động; ưu tiên số năm kinh nghiệm giảm dần,
sau đó tên và ID để thứ tự ổn định. Đây là thứ tự hiển thị, không phải đánh giá
chất lượng điều trị. Mỗi thẻ có tên, chuyên khoa, học vị, kinh nghiệm và nút
**Chọn bác sĩ · Đặt lịch**. Chọn bác sĩ mở trang đặt lịch với bác sĩ được chọn sẵn;
bệnh nhân vẫn chọn hồ sơ, ngày/giờ và xác nhận đặt lịch.

Giao diện hiện thông báo khi có kết quả và khi chọn bác sĩ. Nếu không có khoa
khớp, chưa có bác sĩ hoặc danh mục tạm lỗi, vẫn giữ kết quả AI và hiển thị lý do;
không thay bằng bác sĩ khoa khác. Trường hợp cấp cứu hoặc khoa chưa rõ ràng
không hiển thị gợi ý đặt lịch thông thường. Thông báo này nằm trong khung chat
và toast giao diện; không tạo thông báo lưu trữ trên máy chủ.

## Kiểm tra

```bash
# Backend: API biệt lập, mock FastAPI; không cần DB/Redis/RabbitMQ
npx jest src/modules/ai-chat/ --runInBand
npm run build

# Frontend
npm run lint
npm run build
npm run test:patient-portal

# FastAPI
.venv/bin/python -m pytest test/test_chat_router.py -q
```
