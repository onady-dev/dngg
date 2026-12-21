import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { SubscriptionService } from './subscription.service';

const NOW = new Date('2027-01-10T00:00:00Z');

const makeService = (active: any[] = []) => {
  const subRepo = {
    find: jest.fn().mockResolvedValue(active),
    findOne: jest.fn().mockResolvedValue(active[0] ?? null),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const service = new SubscriptionService(
    subRepo as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
  );
  return { service, subRepo };
};

describe('SubscriptionService.adminEndSubscription (프로 끄기)', () => {
  test('종류와 무관하게 유효 구독을 지금 종료한다', async () => {
    const { service, subRepo } = makeService([
      { id: 7, kind: 'transfer' },
    ]);
    await expect(service.adminEndSubscription(3, NOW)).resolves.toEqual({
      ended: 1,
    });
    expect(subRepo.update).toHaveBeenCalledWith(7, {
      status: 'canceled',
      cancelAtPeriodEnd: true,
      currentPeriodEnd: NOW,
    });
  });

  test('유효 구독이 없으면 404', async () => {
    const { service } = makeService([]);
    await expect(
      service.adminEndSubscription(3, NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('SubscriptionService.adminSetPeriodEnd (만료일 변경)', () => {
  const later = new Date('2027-06-01T00:00:00Z');

  test('무료 프로·계좌이체는 만료일을 바꾸고 리마인드를 초기화한다', async () => {
    const { service, subRepo } = makeService([{ id: 7, kind: 'comp' }]);
    await service.adminSetPeriodEnd(3, later, NOW);
    expect(subRepo.update).toHaveBeenCalledWith(7, {
      currentPeriodEnd: later,
      reminderSentAt: null,
    });
  });

  test('지금 이전 날짜는 400', async () => {
    const { service } = makeService([{ id: 7, kind: 'comp' }]);
    await expect(
      service.adminSetPeriodEnd(3, new Date('2027-01-01Z'), NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  test('카드 구독은 409 (다음 결제일이 바뀐다)', async () => {
    const { service, subRepo } = makeService([{ id: 7, kind: 'paid' }]);
    await expect(
      service.adminSetPeriodEnd(3, later, NOW),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(subRepo.update).not.toHaveBeenCalled();
  });

  test('유효 구독이 없으면 404', async () => {
    const { service } = makeService([]);
    await expect(
      service.adminSetPeriodEnd(3, later, NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
