import { ConflictException, NotFoundException } from '@nestjs/common';
import { SubscriptionService } from './subscription.service';
import { PERMANENT_COMP_END } from '../plan/plan.constants';

const NOW = new Date('2027-01-01T00:00:00Z');

const makeService = (active: any[] = []) => {
  const txRepo = {
    find: jest.fn().mockResolvedValue(active),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    save: jest.fn(async (o: any) => o),
  };
  const manager = { getRepository: jest.fn().mockReturnValue(txRepo) };
  const dataSource = { transaction: jest.fn(async (cb: any) => cb(manager)) };
  const subRepo = {
    findOne: jest.fn(),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const service = new SubscriptionService(
    subRepo as any,
    {} as any,
    {} as any,
    {} as any,
    dataSource as any,
  );
  return { service, txRepo, subRepo };
};

describe('SubscriptionService.adminGrantComp', () => {
  test('기간을 주면 그만큼, 부여자·사유와 함께 해지 예약된 comp를 만든다', async () => {
    const { service, txRepo } = makeService();
    const { currentPeriodEnd } = await service.adminGrantComp(
      3,
      90,
      42,
      '  레퍼럴 보상  ',
      NOW,
    );
    expect(currentPeriodEnd.toISOString()).toBe('2027-04-01T00:00:00.000Z');
    expect(txRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'comp',
        status: 'active',
        cancelAtPeriodEnd: true,
        billingKey: null,
        grantedBy: 42,
        note: '레퍼럴 보상',
      }),
    );
  });

  test('days가 null이면 무기한(2099년 만료)', async () => {
    const { service } = makeService();
    const { currentPeriodEnd } = await service.adminGrantComp(
      3,
      null,
      42,
      null,
      NOW,
    );
    expect(currentPeriodEnd).toEqual(PERMANENT_COMP_END);
  });

  test('기존 comp는 먼저 종료하고 새 만료일로 교체한다', async () => {
    const { service, txRepo } = makeService([{ id: 7, kind: 'comp' }]);
    await service.adminGrantComp(3, 30, 42, null, NOW);
    expect(txRepo.update).toHaveBeenCalledWith(7, { status: 'canceled' });
    expect(txRepo.update.mock.invocationCallOrder[0]).toBeLessThan(
      txRepo.save.mock.invocationCallOrder[0],
    );
  });

  test('유료 구독 중이면 409, 아무것도 바꾸지 않는다', async () => {
    const { service, txRepo } = makeService([{ id: 7, kind: 'paid' }]);
    await expect(
      service.adminGrantComp(3, 30, 42, null, NOW),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(txRepo.update).not.toHaveBeenCalled();
    expect(txRepo.save).not.toHaveBeenCalled();
  });

  test('빈 사유는 null로 저장한다', async () => {
    const { service, txRepo } = makeService();
    await service.adminGrantComp(3, 30, 42, '   ', NOW);
    expect(txRepo.save.mock.calls[0][0].note).toBeNull();
  });
});

describe('SubscriptionService.adminRevokeComp', () => {
  test('유효 comp만 조회해 즉시 종료한다', async () => {
    const { service, subRepo } = makeService();
    subRepo.findOne.mockResolvedValue({ id: 9, kind: 'comp' });
    await service.adminRevokeComp(3);
    expect(subRepo.findOne.mock.calls[0][0].where.kind).toBe('comp');
    expect(subRepo.update).toHaveBeenCalledWith(9, { status: 'canceled' });
  });

  test('comp가 없으면 404 (유료 구독은 건드리지 않는다)', async () => {
    const { service, subRepo } = makeService();
    subRepo.findOne.mockResolvedValue(null);
    await expect(service.adminRevokeComp(3)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(subRepo.update).not.toHaveBeenCalled();
  });
});
