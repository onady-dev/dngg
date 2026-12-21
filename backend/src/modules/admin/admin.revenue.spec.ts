import { AdminService } from './admin.service';

const NOW = new Date('2027-03-15T03:00:00Z'); // KST 2027-03-15 12:00

const makeService = (payments: any[], active: any[] = [], pending = 0) => {
  const payRepo = { find: jest.fn().mockResolvedValue(payments) };
  const subRepo = { find: jest.fn().mockResolvedValue(active) };
  const transferRepo = { count: jest.fn().mockResolvedValue(pending) };
  const service = new AdminService(
    {} as any,
    {} as any,
    subRepo as any,
    payRepo as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    transferRepo as any,
    {} as any,
  );
  return { service };
};

describe('AdminService.getRevenue', () => {
  test('KST 월별로 입금·환불·순매출을 모으고 최근 12개월을 최신순으로 준다', async () => {
    const { service } = makeService(
      [
        // KST 3월 1일 00:30 = UTC 2월 28일 15:30 → 3월로 잡혀야 한다
        { amount: 99000, paidAt: new Date('2027-02-28T15:30:00Z') },
        {
          amount: 9900,
          paidAt: new Date('2027-02-10T00:00:00Z'),
          refundedAmount: 9900,
          refundedAt: new Date('2027-03-02T00:00:00Z'),
        },
      ],
      [{ kind: 'transfer' }, { kind: 'comp' }, { kind: 'comp' }],
      2,
    );
    const r = await service.getRevenue(NOW);
    expect(r.months).toHaveLength(12);
    expect(r.months[0]).toEqual({
      month: '2027-03',
      gross: 99000,
      refunds: 9900,
      net: 89100,
      count: 1,
    });
    expect(r.months[1]).toMatchObject({ month: '2027-02', gross: 9900 });
    expect(r.totals).toEqual({
      gross: 108900,
      refunds: 9900,
      net: 99000,
      count: 2,
    });
    expect(r.activeByKind).toEqual({ paid: 0, transfer: 1, comp: 2 });
    expect(r.pendingTransfers).toBe(2);
  });
});
