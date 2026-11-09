# Commerce

Các module được chia theo nghiệp vụ, sau đó chia file theo vai trò. File module nằm tại gốc module con; controller và service nằm trong thư mục riêng.

```text
commerce/
├── commerce-access/
│   ├── commerce-access.module.ts
│   ├── controllers/
│   │   └── commerce-access.controller.ts
│   ├── interfaces/
│   │   └── commerce-actor.interface.ts
│   └── services/
│       ├── commerce-access.service.ts
│       └── commerce-access.service.spec.ts
├── commerce-workflow/
│   ├── commerce-workflow.module.ts
│   ├── entities/
│   │   ├── consumed-event.entity.ts
│   │   └── outbox-event.entity.ts
│   ├── interfaces/
│   │   └── commerce-workflow-event.interface.ts
│   ├── services/
│   │   └── commerce-workflow.service.ts
│   └── utils/
│       └── commerce-workflow-outbox.util.ts
└── shared/
    ├── dto/
    │   └── commerce-query.dto.ts
    ├── pipes/
    │   └── commerce-validation.pipe.ts
    └── utils/
        └── commerce-record.util.ts
```

- `commerce-access`: kiểm tra quyền, phạm vi dữ liệu và API `/commerce/capabilities`. Export `CommerceAccessService`, `ClinicalAccessGuard` và `JwtModule` cho các module sử dụng. Guard dùng chung nằm tại `src/core/guards/clinical-access.guard.ts`.
- `commerce-workflow`: worker xử lý outbox, chống nhận sự kiện lặp, hết hạn giữ hàng và đối soát thanh toán. `CommerceWorkflowService` được đăng ký một lần trong `CommerceWorkflowModule`.
- `shared`: DTO, validation pipe và hàm chuyển đổi response dùng chung; không chứa controller, service hay module.

Tên file module, controller và service dùng cùng tiền tố với module con. Test service đặt cạnh service. Khi thêm tính năng mới, đặt file trong module nghiệp vụ tương ứng và cập nhật imports trực tiếp.

Enums dùng chung nằm tại `src/core/enums/commom.enum.ts`; hàm nghiệp vụ dùng chung hiện nằm tại `src/utils/commerce.utils.ts`.
