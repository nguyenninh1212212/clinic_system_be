const { randomUUID } = require('node:crypto');

const base = (process.env.FUNCTIONAL_BASE_URL || 'http://127.0.0.1:8000/api/v1').replace(/\/+$/, '');
let token = process.env.FUNCTIONAL_STAFF_TOKEN;
const credentials = process.env.FUNCTIONAL_STAFF_IDENTIFIER && process.env.FUNCTIONAL_STAFF_PASSWORD;
const staffTest = token || credentials ? test : test.skip;
const writeTest = (token || credentials) && process.env.FUNCTIONAL_ALLOW_WRITES === 'true' ? test : test.skip;
const patientTest = process.env.FUNCTIONAL_PATIENT_TOKEN ? test : test.skip;
const unwrap = body => body.data ?? body;

async function api(path, expected, { auth = token, method = 'GET', body } = {}) {
  const response = await fetch(base + path, {
    method, redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  // Compare status before parsing; never print token or patient response bodies.
  const text = await response.text();
  expect(response.status).toBe(expected);
  return JSON.parse(text);
}

describe('Xác thực', () => {
  test('AUTH-01: thiếu dữ liệu đăng nhập trả 400', async () => {
    await api('/auth/staff/login', 400, { auth: '', method: 'POST', body: {} });
  });
  test('AUTH-02: token không hợp lệ trả 401', async () => {
    await api('/auth/staff/me', 401, { auth: 'invalid-token' });
  });
  (credentials ? test : test.skip)('AUTH-03: đăng nhập nhân sự trả accessToken', async () => {
    const result = await api('/auth/staff/login', 200, { auth: '', method: 'POST', body: {
      identifier: process.env.FUNCTIONAL_STAFF_IDENTIFIER,
      password: process.env.FUNCTIONAL_STAFF_PASSWORD,
    } });
    expect(typeof result.accessToken).toBe('string');
    expect(result.accessToken.length > 0).toBe(true);
    token = result.accessToken;
  });
  staffTest('AUTH-04: xem hồ sơ nhân sự hiện tại', async () => {
    expect(Boolean(unwrap(await api('/auth/staff/me', 200)).id)).toBe(true);
  });
});

describe.each([
  ['PAT', 'patients'], ['DOC', 'doctors'], ['SPE', 'specialties'],
  ['APT', 'appointments'], ['EXM', 'examinations'], ['PRE', 'prescriptions'], ['MED', 'medicines'],
])('%s: %s', (code, resource) => {
  test(`${code}-01: truy cập ẩn danh bị từ chối`, async () => {
    await api(`/${resource}`, 401, { auth: '' });
  });
  staffTest(`${code}-02: danh sách có phân trang chính xác`, async () => {
    const body = await api(`/${resource}?page=1&limit=2`, 200);
    const rows = Array.isArray(body.data) ? body.data : unwrap(body).data;
    const pagination = body.pagination ?? unwrap(body).pagination;
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBeLessThanOrEqual(2);
    expect(rows.every(row => row && row.id != null)).toBe(true);
    expect(pagination.page).toBe(1);
    expect(pagination.limit).toBe(2);
    expect(Number.isInteger(pagination.total)).toBe(true);
    expect(pagination.total).toBeGreaterThanOrEqual(rows.length);
  });
  staffTest(`${code}-03: chi tiết khớp bản ghi trong danh sách (cần dữ liệu mẫu)`, async () => {
    const body = await api(`/${resource}?page=1&limit=1`, 200);
    const rows = Array.isArray(body.data) ? body.data : unwrap(body).data;
    expect(Array.isArray(rows) && rows.length > 0).toBe(true);
    const id = rows[0].id;
    // Only compare ids to avoid disclosing medical data in Jest failure output.
    expect(unwrap(await api(`/${resource}/${encodeURIComponent(id)}`, 200)).id).toBe(id);
  });
});

describe('Validation và quyền truy cập', () => {
  staffTest.each(['patients', 'appointments', 'examinations', 'doctors'])('VAL-%s: UUID sai trả 400', async resource => {
    await api(`/${resource}/not-a-uuid`, 400);
  });
  patientTest('ACL-01: bệnh nhân xem kết quả khám phải truyền patientId', async () => {
    await api('/examinations', 400, { auth: process.env.FUNCTIONAL_PATIENT_TOKEN });
  });
  (process.env.FUNCTIONAL_PATIENT_TOKEN && process.env.FUNCTIONAL_UNRELATED_PATIENT_ID ? test : test.skip)(
    'ACL-02: không xem được hồ sơ bệnh nhân không có quyền', async () => {
      await api(`/patients/${process.env.FUNCTIONAL_UNRELATED_PATIENT_ID}`, 403, { auth: process.env.FUNCTIONAL_PATIENT_TOKEN });
    });
});

describe('Thông báo và lịch sử thanh toán', () => {
  staffTest('NOT-01: lấy danh sách thông báo và số chưa đọc', async () => {
    const body = await api('/notifications?page=1&limit=2', 200);
    expect(Array.isArray(body.notifications)).toBe(true);
    expect(body.notifications.length).toBeLessThanOrEqual(2);
    expect(Number.isInteger(body.unRead)).toBe(true);
    expect(body.unRead).toBeGreaterThanOrEqual(0);
  });
  test('PAY-01: lịch sử thanh toán yêu cầu xác thực', async () => {
    await api(`/invoices/${randomUUID()}/payments`, 401, { auth: '' });
  });
  (process.env.FUNCTIONAL_INVOICE_ID && (token || credentials) ? test : test.skip)('PAY-02: đọc lịch sử thanh toán hóa đơn mẫu', async () => {
    expect(Array.isArray(unwrap(await api(`/invoices/${process.env.FUNCTIONAL_INVOICE_ID}/payments`, 200)))).toBe(true);
  });
});

describe('Vòng đời hồ sơ bệnh nhân trên database test', () => {
  writeTest('PAT-04: thiếu dữ liệu tạo hồ sơ trả 400', async () => {
    await api('/patients', 400, { method: 'POST', body: {} });
  });
  writeTest('PAT-05: tạo → đọc → sửa → tìm kiếm → vô hiệu hóa', async () => {
    const name = `FUNCTIONAL-${randomUUID()}`;
    let id;
    try {
      const created = unwrap(await api('/patients', 201, { method: 'POST', body: { fullName: name, gender: 'MALE' } }));
      id = created.id;
      expect(Boolean(id)).toBe(true);
      expect(unwrap(await api(`/patients/${id}`, 200)).fullName === name).toBe(true);
      await api(`/patients/${id}`, 200, { method: 'PUT', body: { fullName: `${name}-updated` } });
      expect(unwrap(await api(`/patients/${id}`, 200)).fullName === `${name}-updated`).toBe(true);
      const found = await api(`/patients?search=${encodeURIComponent(name)}`, 200);
      expect(found.data.map(row => row.id)).toEqual([id]);
    } finally {
      if (id) {
        await api(`/patients/${id}`, 200, { method: 'DELETE' });
        expect(unwrap(await api(`/patients/${id}`, 200)).isActive).toBe(false);
      }
    }
  }, 120000);
});
