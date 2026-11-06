import { Workbook } from 'exceljs';
import { PrescriptionsService } from './prescriptions.service';

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

describe('Prescription Excel dates', () => {
  async function exportSheet(issuedAt: unknown, createdAt: unknown) {
    const repo = {
      findOne: jest
        .fn()
        .mockResolvedValue({
          id: 'prescription',
          issuedAt,
          createdAt,
          items: [],
        }),
    };
    const service = new PrescriptionsService(
      repo as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const buffer = await service.exportToExcel('prescription');
    expect(repo.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ createdAt: true }),
      }),
    );
    const workbook = new Workbook();
    await workbook.xlsx.load(buffer as any);
    return workbook.worksheets[0];
  }
  it('exports a draft using its creation date', async () => {
    const sheet = await exportSheet(null, new Date('2026-11-05T18:00:00Z'));
    expect(sheet.getCell('D2').value).toBe('Ngày: 6/11/2026');
  });
  it('prefers the issue date when present', async () => {
    const sheet = await exportSheet(
      new Date('2026-11-04T10:00:00Z'),
      new Date('2026-11-01T10:00:00Z'),
    );
    expect(sheet.getCell('D2').value).toBe('Ngày: 4/11/2026');
  });
  it('falls back when the issue date is invalid', async () => {
    const sheet = await exportSheet('invalid', '2026-11-06T10:00:00Z');
    expect(sheet.getCell('D2').value).toBe('Ngày: 6/11/2026');
  });
  it.each([
    [undefined, undefined],
    [null, null],
    ['', 'invalid'],
    [new Date(NaN), new Date(NaN)],
  ])(
    'exports without throwing when dates are unavailable (%s, %s)',
    async (issuedAt, createdAt) => {
      const sheet = await exportSheet(issuedAt, createdAt);
      expect(sheet.getCell('D2').value).toBe('Ngày: —');
    },
  );
});
