# Danh sách file thay đổi

Frontend đã được áp dụng vào hai repo local theo [hướng dẫn tích hợp local](frontend-local-integration.md). Patch hiện tại: [manager](manager-frontend-prescription-payments.patch) và [bệnh nhân](patient-frontend-prescription-payments.patch).

Backend: workspace hiện tại. Frontend: `/tmp/clinic_patient_system_fe`, được lưu lại trong [patch](frontend-prescription-payments.patch). Thay đổi có sẵn của người dùng ở google.strategy.ts được giữ nguyên và không nằm trong danh sách này.

## Backend và tài liệu

- [`.env.zalopay.example`](../.env.zalopay.example)
- [`docs/frontend-prescription-payments.patch`](../docs/frontend-prescription-payments.patch)
- [`docs/prescription-payment-refactor-plan.md`](../docs/prescription-payment-refactor-plan.md)
- [`docs/prescription-payments-files.md`](../docs/prescription-payments-files.md)
- [`docs/prescription-payments-setup.md`](../docs/prescription-payments-setup.md)
- [`package.json`](../package.json)
- [`src/app.module.ts`](../src/app.module.ts)
- [`src/config/data-source.ts`](../src/config/data-source.ts)
- [`src/config/database-entities.ts`](../src/config/database-entities.ts)
- [`src/core/enums/commom.enum.ts`](../src/core/enums/commom.enum.ts)
- [`src/migrations/1792454400000-PrescriptionPayments.ts`](../src/migrations/1792454400000-PrescriptionPayments.ts)
- [`src/migrations/1792454401000-PaymentPermissions.ts`](../src/migrations/1792454401000-PaymentPermissions.ts)
- [`src/modules/inventory/entities/inventory.entity.ts`](../src/modules/inventory/entities/inventory.entity.ts)
- [`src/modules/inventory/inventory.service.ts`](../src/modules/inventory/inventory.service.ts)
- [`src/modules/invoices/entities/invoice-item.entity.ts`](../src/modules/invoices/entities/invoice-item.entity.ts)
- [`src/modules/invoices/entities/invoice.entity.ts`](../src/modules/invoices/entities/invoice.entity.ts)
- [`src/modules/invoices/invoices.controller.ts`](../src/modules/invoices/invoices.controller.ts)
- [`src/modules/medicines/entities/medicine.entity.ts`](../src/modules/medicines/entities/medicine.entity.ts)
- [`src/modules/medicines/medicines.service.ts`](../src/modules/medicines/medicines.service.ts)
- [`src/core/guards/clinical-access.guard.ts`](../src/core/guards/clinical-access.guard.ts)
- [`src/modules/commerce/commerce-access/services/commerce-access.service.spec.ts`](../src/modules/commerce/commerce-access/services/commerce-access.service.spec.ts)
- [`src/modules/commerce/commerce-access/services/commerce-access.service.ts`](../src/modules/commerce/commerce-access/services/commerce-access.service.ts)
- [`src/modules/commerce/commerce-workflow/utils/commerce-workflow-outbox.util.ts`](../src/modules/commerce/commerce-workflow/utils/commerce-workflow-outbox.util.ts)
- [`src/modules/commerce/commerce-workflow/services/commerce-workflow.service.ts`](../src/modules/commerce/commerce-workflow/services/commerce-workflow.service.ts)
- [`src/modules/commerce/commerce-workflow/interfaces/commerce-workflow-event.interface.ts`](../src/modules/commerce/commerce-workflow/interfaces/commerce-workflow-event.interface.ts)
- [`src/modules/payments/dto/payment.dto.ts`](../src/modules/payments/dto/payment.dto.ts)
- [`src/modules/commerce/commerce-workflow/entities/outbox-event.entity.ts`](../src/modules/commerce/commerce-workflow/entities/outbox-event.entity.ts)
- [`src/modules/payments/entities/payment-event.entity.ts`](../src/modules/payments/entities/payment-event.entity.ts)
- [`src/modules/payments/entities/payment.entity.ts`](../src/modules/payments/entities/payment.entity.ts)
- [`src/modules/pharmacy/entities/pharmacy-dispensing.entity.ts`](../src/modules/pharmacy/entities/pharmacy-dispensing.entity.ts)
- [`src/modules/payments/entities/refund.entity.ts`](../src/modules/payments/entities/refund.entity.ts)
- [`src/modules/inventory/entities/stock-reservation.entity.ts`](../src/modules/inventory/entities/stock-reservation.entity.ts)
- [`src/core/enums/commom.enum.ts`](../src/core/enums/commom.enum.ts)
- [`src/utils/commerce.utils.ts`](../src/utils/commerce.utils.ts)
- [`src/modules/payments/payments.controller.spec.ts`](../src/modules/payments/payments.controller.spec.ts)
- [`src/modules/payments/payments.controller.ts`](../src/modules/payments/payments.controller.ts)
- [`src/modules/payments/payments.module.spec.ts`](../src/modules/payments/payments.module.spec.ts)
- [`src/modules/payments/payments.module.ts`](../src/modules/payments/payments.module.ts)
- [`src/modules/payments/payments.service.ts`](../src/modules/payments/payments.service.ts)
- [`src/modules/pharmacy/pharmacy.service.ts`](../src/modules/pharmacy/pharmacy.service.ts)
- [`src/modules/payments/providers/payment-provider.ts`](../src/modules/payments/providers/payment-provider.ts)
- [`src/modules/payments/providers/zalopay.provider.spec.ts`](../src/modules/payments/providers/zalopay.provider.spec.ts)
- [`src/modules/payments/providers/zalopay.provider.ts`](../src/modules/payments/providers/zalopay.provider.ts)
- [`src/modules/invoices/purchase-invoices.service.ts`](../src/modules/invoices/purchase-invoices.service.ts)
- [`src/modules/inventory/stock-reservations.service.ts`](../src/modules/inventory/stock-reservations.service.ts)
- [`src/modules/prescription_items/prescription_items.controller.ts`](../src/modules/prescription_items/prescription_items.controller.ts)
- [`src/modules/prescription_items/prescription_items.service.ts`](../src/modules/prescription_items/prescription_items.service.ts)
- [`src/modules/prescriptions/dto/create-prescription.dto.ts`](../src/modules/prescriptions/dto/create-prescription.dto.ts)
- [`src/modules/prescriptions/entities/prescription.entity.ts`](../src/modules/prescriptions/entities/prescription.entity.ts)
- [`src/modules/prescriptions/prescriptions.controller.ts`](../src/modules/prescriptions/prescriptions.controller.ts)
- [`src/modules/prescriptions/prescriptions.service.ts`](../src/modules/prescriptions/prescriptions.service.ts)
- [`src/modules/user_patient_access/user-patient-access.service.ts`](../src/modules/user_patient_access/user-patient-access.service.ts)
- [`test/payments-integration.json`](../test/payments-integration.json)
- [`test/payments.integration-spec.ts`](../test/payments.integration-spec.ts)

## Frontend manager

- `src/App.tsx`
- `src/types/prescription.types.ts`
- `src/hooks/useSocket.ts`
- `src/services/socketService.ts`
- `src/features/commerce/CommerceRealtime.tsx`
- `src/features/commerce/CounterPurchasePage.tsx`
- `src/features/commerce/CommercePages.tsx`
- `src/features/invoices/hooks/useInvoices.ts`
- `src/features/invoices/pages/InvoiceCreatePage.tsx`
- `src/features/invoices/pages/InvoiceDetailPage.tsx`
- `src/features/invoices/pages/InvoiceListPage.tsx`
- `src/features/pharmacy/pages/PharmacyDashboard.tsx`
- `src/features/prescriptions/pages/PrescriptionListPage.tsx`
- `src/features/prescriptions/pages/PrescriptionDetailPage.tsx`
- `src/components/layout/AppLayout.tsx`
- `src/api/endpoints/commerce.api.ts`
- `src/api/endpoints/invoices.api.ts`
- `src/api/endpoints/prescriptions.api.ts`

## Frontend bệnh nhân

- `src/App.tsx`
- `src/types/patient.types.ts`
- `src/api/demoData.ts`
- `src/services/socket.ts`
- `src/features/commerce/CommercePages.tsx`
- `src/features/patient-portal/hooks/usePatientAccess.ts`
- `src/features/patient-portal/pages/PatientRecordsPage.tsx`
- `src/features/patient-portal/components/PatientPortal.tsx`
- `src/api/endpoints/patient-access.api.ts`
- `src/api/endpoints/invoice-requests.api.ts`
- `src/api/endpoints/commerce.api.ts`
- `tests/patient-portal.test.ts`

Hai patch riêng và quy trình áp dụng: [tích hợp local](frontend-local-integration.md).
