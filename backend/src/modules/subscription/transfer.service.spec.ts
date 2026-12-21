import { ConflictException, BadRequestException } from '@nestjs/common';
import {
  deductedPeriodEnd,
  suggestRefundAmount,
  TransferService,
  transferPeriodBase,
} from './transfer.service';
import { PERMANENT_COMP_END } from '../plan/plan.constants';
import { transferCode } from './transfer.config';

const NOW = new Date('2027-01-10T00:00:00Z');

const ENV_KEYS = [
  'TRANSFER_BANK_NAME',
  'TRANSFER_ACCOUNT_NUMBER',
  'TRANSFER_ACCOUNT_HOLDER',
  'TRANSFER_NOTIFY_EMAIL',
  'MAIL_REPLY_TO',
];
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.TRANSFER_BANK_NAME = '토스뱅크';
  process.env.TRANSFER_ACCOUNT_NUMBER = '1000-0000-0000';
  process.env.TRANSFER_ACCOUNT_HOLDER = '홍길동';
  delete process.env.TRANSFER_NOTIFY_EMAIL;
  delete process.env.MAIL_REPLY_TO;
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const makeService = (
  opts: {
    pending?: any;
    paidCount?: number;
    claimAffected?: number;
    request?: any;
    active?: any;
    // 유료화 시작 전 상태를 흉내 (기본은 시작됨)
    notStarted?: boolean;
  } = {},
) => {
  const transferRepo = {
    findOne: jest.fn().mockResolvedValue(opts.pending ?? null),
    create: jest.fn((o: any) => o),
    save: jest.fn(async (o: any) => ({ ...o, id: 42, createdAt: NOW })),
    // qb는 아래에서 정의 — 호출 시점에는 초기화돼 있다
    createQueryBuilder: jest.fn(() => qb),
  };
  const groupRepo = {
    findOne: jest.fn().mockResolvedValue({ id: 3, name: '수요축구' }),
  };
  const userRepo = {
    find: jest
      .fn()
      .mockResolvedValue([{ email: 'a@b.com' }, { email: 'legacyid' }]),
  };
  const mailService = { sendMail: jest.fn().mockResolvedValue(undefined) };

  const subRepo = {
    findOne: jest.fn().mockResolvedValue(opts.active ?? null),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    save: jest.fn(async (o: any) => ({ ...o, id: 77 })),
  };
  const payRepo = {
    save: jest.fn(async (o: any) => o),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const txTransferRepo = {
    findOne: jest.fn().mockResolvedValue(
      opts.request ?? {
        id: 42,
        group: { id: 3 },
        billingCycle: 'yearly',
        amount: 99000,
        requestedBy: 5,
      },
    ),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    create: jest.fn((o: any) => o),
    save: jest.fn(async (o: any) => ({ ...o, id: 50 })),
  };
  const qb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: opts.claimAffected ?? 1 }),
  };
  const manager = {
    createQueryBuilder: jest.fn().mockReturnValue(qb),
    getRepository: jest.fn((entity: any) => {
      switch (entity.name) {
        case 'Subscription':
          return subRepo;
        case 'Payment':
          return payRepo;
        default:
          return txTransferRepo;
      }
    }),
  };
  const dataSource = {
    transaction: jest.fn(async (cb: any) => cb(manager)),
    getRepository: jest.fn().mockReturnValue({
      count: jest.fn().mockResolvedValue(opts.paidCount ?? 0),
      // AppSetting monetizationStartedAt 조회
      findOne: jest
        .fn()
        .mockResolvedValue(
          opts.notStarted ? null : { key: 'monetizationStartedAt' },
        ),
    }),
  };
  const service = new TransferService(
    transferRepo as any,
    groupRepo as any,
    userRepo as any,
    mailService as any,
    dataSource as any,
  );
  return {
    service,
    transferRepo,
    subRepo,
    payRepo,
    txTransferRepo,
    mailService,
    qb,
  };
};

describe('transferPeriodBase', () => {
  const later = new Date('2027-02-01T00:00:00Z');
  test('구독이 없으면 지금부터', () => {
    expect(transferPeriodBase(null, NOW)).toEqual(NOW);
  });
  test('계좌이체 기간이 남아 있으면 그 끝에 이어 붙인다', () => {
    expect(
      transferPeriodBase({ kind: 'transfer', currentPeriodEnd: later }, NOW),
    ).toEqual(later);
  });
  test('무료 프로가 남아 있으면 그 끝에 이어 붙인다', () => {
    expect(
      transferPeriodBase({ kind: 'comp', currentPeriodEnd: later }, NOW),
    ).toEqual(later);
  });
  test('무기한 무료 프로는 지금부터', () => {
    expect(
      transferPeriodBase(
        { kind: 'comp', currentPeriodEnd: PERMANENT_COMP_END },
        NOW,
      ),
    ).toEqual(NOW);
  });
  test('이미 지난 기간은 지금부터', () => {
    expect(
      transferPeriodBase(
        { kind: 'transfer', currentPeriodEnd: new Date('2027-01-01Z') },
        NOW,
      ),
    ).toEqual(NOW);
  });
});

describe('TransferService.request', () => {
  test('서버 가격으로 pending 신청을 만들고 신청번호를 돌려준다', async () => {
    const { service, transferRepo } = makeService();
    const view = await service.request(3, 5, 'yearly');
    expect(transferRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 99000, status: 'pending' }),
    );
    expect(view.code).toBe('DN0042');
  });

  test('계좌 설정이 하나라도 없으면 받지 않는다', async () => {
    delete process.env.TRANSFER_ACCOUNT_HOLDER;
    const { service } = makeService();
    await expect(service.request(3, 5, 'monthly')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  test('유료화 시작 전에는 신청을 받지 않는다', async () => {
    const { service, transferRepo } = makeService({ notStarted: true });
    await expect(service.request(3, 5, 'monthly')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(transferRepo.save).not.toHaveBeenCalled();
  });

  test('카드 자동결제 중이면 409', async () => {
    const { service, transferRepo } = makeService({ paidCount: 1 });
    await expect(service.request(3, 5, 'monthly')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(transferRepo.save).not.toHaveBeenCalled();
  });

  test('확인 대기 신청이 이미 있으면 409', async () => {
    const { service } = makeService({ pending: { id: 1 } });
    await expect(service.request(3, 5, 'monthly')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  test('운영자 알림 메일이 실패해도 신청은 성공한다', async () => {
    process.env.TRANSFER_NOTIFY_EMAIL = 'ops@dngg.one';
    const { service, mailService } = makeService();
    mailService.sendMail.mockRejectedValue(new Error('ses down'));
    await expect(service.request(3, 5, 'monthly')).resolves.toMatchObject({
      code: 'DN0042',
    });
  });
});

describe('TransferService.adminConfirm', () => {
  test('구독이 없으면 지금부터 1년 transfer 구독 + 결제 내역 + 확인 메일', async () => {
    const { service, subRepo, payRepo, mailService } = makeService();
    const { periodEnd } = await service.adminConfirm(42, 1, NOW);
    expect(periodEnd.toISOString()).toBe('2028-01-10T00:00:00.000Z');
    expect(subRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'transfer',
        cancelAtPeriodEnd: true,
        billingKey: null,
      }),
    );
    expect(payRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'transfer_42',
        amount: 99000,
        status: 'success',
      }),
    );
    // 이메일 형식인 사용자에게만
    expect(mailService.sendMail).toHaveBeenCalledTimes(1);
    expect(mailService.sendMail.mock.calls[0][0]).toBe('a@b.com');
  });

  test('이미 처리된 신청이면 409, 아무것도 만들지 않는다 (두 번 클릭)', async () => {
    const { service, subRepo, payRepo } = makeService({ claimAffected: 0 });
    await expect(service.adminConfirm(42, 1, NOW)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(subRepo.save).not.toHaveBeenCalled();
    expect(payRepo.save).not.toHaveBeenCalled();
  });

  test('계좌이체 기간 중이면 같은 행의 끝을 늘리고 리마인드를 초기화한다', async () => {
    const end = new Date('2027-03-01T00:00:00Z');
    const { service, subRepo } = makeService({
      active: { id: 9, kind: 'transfer', currentPeriodEnd: end },
      request: {
        id: 42,
        group: { id: 3 },
        billingCycle: 'monthly',
        amount: 9900,
        requestedBy: null,
      },
    });
    const { periodEnd } = await service.adminConfirm(42, 1, NOW);
    expect(periodEnd.toISOString()).toBe('2027-04-01T00:00:00.000Z');
    expect(subRepo.update).toHaveBeenCalledWith(9, {
      currentPeriodEnd: periodEnd,
      billingCycle: 'monthly',
      reminderSentAt: null,
    });
    expect(subRepo.save).not.toHaveBeenCalled();
  });

  test('무료 프로 중이면 종료하고 남은 기간 뒤로 새 구독', async () => {
    const end = new Date('2027-02-01T00:00:00Z');
    const { service, subRepo } = makeService({
      active: { id: 9, kind: 'comp', currentPeriodEnd: end },
    });
    const { periodEnd } = await service.adminConfirm(42, 1, NOW);
    expect(periodEnd.toISOString()).toBe('2028-02-01T00:00:00.000Z');
    expect(subRepo.update).toHaveBeenCalledWith(9, { status: 'canceled' });
    expect(subRepo.update.mock.invocationCallOrder[0]).toBeLessThan(
      subRepo.save.mock.invocationCallOrder[0],
    );
  });

  test('카드 자동결제 중인 그룹이면 409 (트랜잭션 롤백)', async () => {
    const { service, subRepo, payRepo } = makeService({
      active: { id: 9, kind: 'paid', currentPeriodEnd: NOW },
    });
    await expect(service.adminConfirm(42, 1, NOW)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(subRepo.save).not.toHaveBeenCalled();
    expect(payRepo.save).not.toHaveBeenCalled();
  });

  test('확인 메일이 실패해도 확인은 유지된다', async () => {
    const { service, mailService } = makeService();
    mailService.sendMail.mockRejectedValue(new Error('ses down'));
    await expect(service.adminConfirm(42, 1, NOW)).resolves.toBeDefined();
  });
});

test('transferCode는 4자리로 채운다', () => {
  expect(transferCode(7)).toBe('DN0007');
  expect(transferCode(12345)).toBe('DN12345');
});

describe('suggestRefundAmount', () => {
  const yearly = {
    amount: 99000,
    billingCycle: 'yearly' as const,
    confirmedAt: new Date('2027-01-01T00:00:00Z'),
    periodEnd: new Date('2028-01-01T00:00:00Z'),
  };
  test('확인 후 7일 안이면 전액', () => {
    expect(suggestRefundAmount(yearly, new Date('2027-01-08T00:00:00Z'))).toBe(
      99000,
    );
  });
  test('7일이 지나면 남은 기간 비율만큼 (10원 내림)', () => {
    // 365일 중 절반쯤 남음
    const amount = suggestRefundAmount(yearly, new Date('2027-07-02T12:00:00Z'));
    expect(amount).toBe(49500);
    expect(amount % 10).toBe(0);
  });
  test('기간이 끝났으면 0', () => {
    expect(suggestRefundAmount(yearly, new Date('2028-02-01T00:00:00Z'))).toBe(
      0,
    );
  });
  test('아직 시작 전인 미리 연장분은 7일이 지나도 전액', () => {
    const advance = {
      ...yearly,
      // 2027-03-01에 시작해 2028-03-01에 끝나는 연장분을 1월 1일에 확인
      periodEnd: new Date('2028-03-01T00:00:00Z'),
    };
    expect(suggestRefundAmount(advance, new Date('2027-02-01T00:00:00Z'))).toBe(
      99000,
    );
  });
});

describe('deductedPeriodEnd', () => {
  const r = {
    amount: 9900,
    billingCycle: 'monthly' as const,
    periodEnd: new Date('2027-02-10T00:00:00Z'),
  };
  test('전액 환불이면 그 입금분 기간(1개월) 전체를 뺀다', () => {
    const end = deductedPeriodEnd(
      new Date('2027-03-10T00:00:00Z'),
      r,
      9900,
      NOW,
    );
    expect(end?.toISOString()).toBe('2027-02-07T00:00:00.000Z');
  });
  test('결과가 지금 이전이면 null(즉시 종료)', () => {
    expect(
      deductedPeriodEnd(new Date('2027-02-10T00:00:00Z'), r, 9900, NOW),
    ).toBeNull();
  });
  test('절반 환불이면 절반만 뺀다', () => {
    const end = deductedPeriodEnd(
      new Date('2027-02-10T00:00:00Z'),
      r,
      4950,
      NOW,
    );
    // 1/10~2/10(31일)의 절반 = 15.5일
    expect(end?.toISOString()).toBe('2027-01-25T12:00:00.000Z');
  });
});

describe('TransferService.adminRefund', () => {
  const confirmed = {
    id: 42,
    status: 'confirmed',
    group: { id: 3 },
    billingCycle: 'monthly',
    amount: 9900,
    confirmedAt: new Date('2027-01-09T00:00:00Z'),
    periodEnd: new Date('2027-02-09T00:00:00Z'),
    note: null,
  };

  test('전액 환불 + 차감이면 기간이 지금 이전이 되어 프로를 종료하고 결제에 환불을 기록한다', async () => {
    const { service, subRepo, payRepo, mailService } = makeService({
      request: confirmed,
      active: {
        id: 9,
        kind: 'transfer',
        currentPeriodEnd: new Date('2027-02-09T00:00:00Z'),
      },
    });
    const result = await service.adminRefund(42, 9900, 'deduct', '단순 변심', NOW);
    expect(result.proEnd).toBeNull();
    expect(payRepo.update).toHaveBeenCalledWith(
      { orderId: 'transfer_42' },
      { refundedAmount: 9900, refundedAt: NOW },
    );
    expect(subRepo.update).toHaveBeenCalledWith(9, {
      status: 'canceled',
      currentPeriodEnd: NOW,
    });
    expect(mailService.sendMail).toHaveBeenCalledTimes(1);
    expect(mailService.sendMail.mock.calls[0][1].subject).toContain('9,900원');
  });

  test('keep이면 프로 기간을 건드리지 않는다', async () => {
    const { service, subRepo } = makeService({
      request: confirmed,
      active: {
        id: 9,
        kind: 'transfer',
        currentPeriodEnd: new Date('2027-02-09T00:00:00Z'),
      },
    });
    await service.adminRefund(42, 5000, 'keep', null, NOW);
    expect(subRepo.update).not.toHaveBeenCalled();
  });

  test('입금 금액보다 많이 환불할 수 없다', async () => {
    const { service } = makeService({ request: confirmed });
    await expect(
      service.adminRefund(42, 10000, 'deduct', null, NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  test('확인되지 않았거나 이미 환불한 건은 409', async () => {
    const { service } = makeService({
      request: { ...confirmed, status: 'refunded' },
    });
    await expect(
      service.adminRefund(42, 9900, 'deduct', null, NOW),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  test('동시 환불로 조건부 갱신이 0건이면 409', async () => {
    const { service, payRepo } = makeService({
      request: confirmed,
      claimAffected: 0,
    });
    await expect(
      service.adminRefund(42, 9900, 'deduct', null, NOW),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(payRepo.update).not.toHaveBeenCalled();
  });
});

describe('TransferService.adminRegisterManual', () => {
  test('신청 없이 확인된 입금을 만들고 기간·결제·메일을 처리한다', async () => {
    const { service, txTransferRepo, subRepo, payRepo, mailService } =
      makeService();
    const result = await service.adminRegisterManual(
      3,
      'monthly',
      5000,
      '카톡 입금',
      1,
      NOW,
    );
    expect(txTransferRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'confirmed',
        manual: true,
        amount: 5000,
        note: '카톡 입금',
      }),
    );
    expect(result.code).toBe('DN0050');
    expect(result.periodEnd.toISOString()).toBe('2027-02-10T00:00:00.000Z');
    expect(subRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'transfer' }),
    );
    expect(payRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ orderId: 'transfer_50', amount: 5000 }),
    );
    expect(mailService.sendMail).toHaveBeenCalledTimes(1);
  });

  test('금액을 비우면 현재 가격', async () => {
    const { service, txTransferRepo } = makeService();
    await service.adminRegisterManual(3, 'yearly', null, null, 1, NOW);
    expect(txTransferRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 99000, note: null }),
    );
  });
});

describe('TransferService.adminReject', () => {
  test('반려하면 사유와 함께 그룹 사용자에게 메일을 보낸다', async () => {
    const { service, transferRepo, mailService } = makeService();
    transferRepo.findOne.mockResolvedValue({ id: 42, group: { id: 3 } });
    await service.adminReject(42, '  입금 확인 안 됨 ');
    const [, mail] = mailService.sendMail.mock.calls[0];
    expect(mail.subject).toContain('DN0042');
    expect(mail.body).toContain('사유: 입금 확인 안 됨');
  });

  test('이미 처리된 신청이면 409', async () => {
    const { service } = makeService({ claimAffected: 0 });
    // adminReject는 transferRepo의 QueryBuilder를 쓴다
    await expect(service.adminReject(42, null)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

describe('TransferService.getInfo', () => {
  test('유료화 시작 전에는 계좌가 설정돼 있어도 꺼져 있고 계좌를 내보내지 않는다', async () => {
    const { service } = makeService({ notStarted: true, pending: { id: 1 } });
    const info = await service.getInfo(3);
    expect(info.enabled).toBe(false);
    expect(info.pending).toBeNull();
    expect(info.account).toBeNull();
  });

  test('시작 후 계좌가 설정돼 있으면 켜진다', async () => {
    const { service } = makeService();
    const info = await service.getInfo(3);
    expect(info.enabled).toBe(true);
    expect(info.account?.bankName).toBe('토스뱅크');
  });
});
