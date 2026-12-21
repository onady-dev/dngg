import { ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { In } from 'typeorm';
import { SubscriptionService } from './subscription.service';

const GROUP_ID = 1;
const USER_ID = 7;

// dataSource.transaction(cb) 를 즉시 실행하는 가짜 manager로 감싼다.
const makeQb = () => {
  const qb: any = {};
  for (const m of ['update', 'set', 'where', 'andWhere']) {
    qb[m] = jest.fn().mockReturnValue(qb);
  }
  qb.execute = jest.fn().mockResolvedValue({ affected: 0 });
  return qb;
};

const makeDataSource = (managerOverrides: any = {}) => {
  const qb = makeQb();
  const manager = {
    save: jest.fn(async (_entity: any, obj: any) => ({ id: 99, ...obj })),
    update: jest.fn(async () => ({ affected: 1 })),
    createQueryBuilder: jest.fn().mockReturnValue(qb),
    qb,
    ...managerOverrides,
  };
  return {
    manager,
    transaction: jest.fn(async (cb: any) => cb(manager)),
  } as any;
};

const makeService = (opts: {
  group?: any;
  activeCount?: number;
  toss?: any;
  dataSource?: any;
}) => {
  const subRepo = {
    count: jest.fn().mockResolvedValue(opts.activeCount ?? 0),
    findOne: jest.fn().mockResolvedValue(null),
  };
  const payRepo = { save: jest.fn(async (o: any) => o), create: (o: any) => o };
  const groupRepo = {
    findOne: jest
      .fn()
      .mockResolvedValue(
        opts.group ?? { id: GROUP_ID, freeGamesUsed: 0, customerKey: null },
      ),
    update: jest.fn(async () => ({ affected: 1 })),
  };
  const toss = opts.toss ?? {
    issueBillingKey: jest.fn().mockResolvedValue({ billingKey: 'bk_1' }),
    requestBillingPayment: jest.fn().mockResolvedValue({
      paymentKey: 'pk_1',
      orderId: 'ord_1',
      approvedAt: '2026-07-14T00:00:00Z',
    }),
  };
  const service = new SubscriptionService(
    subRepo as any,
    payRepo as any,
    groupRepo as any,
    toss,
    opts.dataSource ?? makeDataSource(),
  );
  return { service, subRepo, payRepo, groupRepo, toss };
};

describe('SubscriptionService.subscribe', () => {
  test('이미 유효 구독이 있으면 ConflictException(409)', async () => {
    const { service, toss } = makeService({ activeCount: 1 });
    await expect(
      service.subscribe(GROUP_ID, USER_ID, {
        authKey: 'a',
        billingCycle: 'monthly',
      }),
    ).rejects.toThrow(ConflictException);
    expect(toss.issueBillingKey).not.toHaveBeenCalled();
  });

  test('성공 시 빌링키 발급 → 첫 결제 → active 구독을 만든다', async () => {
    const { service, toss } = makeService({});
    const result = await service.subscribe(GROUP_ID, USER_ID, {
      authKey: 'a',
      billingCycle: 'monthly',
    });
    expect(toss.issueBillingKey).toHaveBeenCalled();
    expect(toss.requestBillingPayment).toHaveBeenCalledWith(
      expect.objectContaining({ billingKey: 'bk_1', amount: 9900 }),
    );
    expect(result.status).toBe('active');
  });

  test('첫 결제 실패 시 빌링키를 저장하지 않고 실패 응답을 던진다', async () => {
    const toss = {
      issueBillingKey: jest.fn().mockResolvedValue({ billingKey: 'bk_1' }),
      requestBillingPayment: jest
        .fn()
        .mockRejectedValue(new Error('카드 거절')),
    };
    const dataSource = makeDataSource();
    const { service, payRepo } = makeService({ toss, dataSource });

    try {
      await service.subscribe(GROUP_ID, USER_ID, {
        authKey: 'a',
        billingCycle: 'monthly',
      });
      fail('Should have thrown HttpException');
    } catch (e) {
      // Assert: 402 PAYMENT_REQUIRED
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(
        HttpStatus.PAYMENT_REQUIRED,
      );

      // Assert: Payment recorded with status='failed'
      expect(payRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'failed' }),
      );

      // Assert: transaction was NOT entered
      expect(dataSource.transaction).not.toHaveBeenCalled();
    }
  });

  test('빌링키 발급 실패 시 결제 없이 400을 던지고 실패 Payment도 남기지 않는다', async () => {
    // authKey 재사용 등으로 issueBillingKey가 실패하면 결제 이전 단계이므로
    // raw 500이 아니라 정돈된 400을 반환하고, 결제 시도·실패 Payment 모두 없어야 한다.
    const toss = {
      issueBillingKey: jest
        .fn()
        .mockRejectedValue(new Error('이미 소비된 authKey')),
      requestBillingPayment: jest.fn(),
    };
    const dataSource = makeDataSource();
    const { service, payRepo } = makeService({ toss, dataSource });

    try {
      await service.subscribe(GROUP_ID, USER_ID, {
        authKey: 'already_used',
        billingCycle: 'monthly',
      });
      fail('Should have thrown HttpException');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(toss.requestBillingPayment).not.toHaveBeenCalled();
      expect(payRepo.save).not.toHaveBeenCalled();
      expect(dataSource.transaction).not.toHaveBeenCalled();
    }
  });

  test('동시 요청 레이스로 유니크 위반 시 409 + 환불 대상 Payment 기록', async () => {
    // count 선체크는 통과(0)했지만 트랜잭션 insert가 부분 유니크 인덱스에 걸린다.
    const uniqueError = { driverError: { code: '23505' } };
    const dataSource = {
      transaction: jest.fn().mockRejectedValue(uniqueError),
    } as any;
    const { service, payRepo } = makeService({ dataSource });
    await expect(
      service.subscribe(GROUP_ID, USER_ID, {
        authKey: 'a',
        billingCycle: 'monthly',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    // 결제는 이미 성공했으므로 환불 대상 Payment가 남아야 한다.
    expect(payRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'success',
        failReason: expect.any(String),
      }),
    );
  });

  test('유니크 위반이 아닌 persist 오류는 성공 Payment를 보정 기록하고 원본 오류를 그대로 던진다', async () => {
    const dbError = new Error('connection terminated unexpectedly');
    const dataSource = {
      transaction: jest.fn().mockRejectedValue(dbError),
    } as any;
    const { service, payRepo } = makeService({ dataSource });

    await expect(
      service.subscribe(GROUP_ID, USER_ID, {
        authKey: 'a',
        billingCycle: 'monthly',
      }),
    ).rejects.toBe(dbError);

    // 결제는 이미 성공했으므로 반영 실패로 유실되지 않도록 성공 Payment가
    // 보정 기록되어야 한다(확인 필요 메모 포함).
    expect(payRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'success',
        failReason: expect.stringContaining('확인 필요'),
      }),
    );
  });
});

describe('SubscriptionService.subscribe — 무료 프로(comp) 교체', () => {
  test('카드·계좌이체 구독만 중복으로 본다 (comp는 결제를 막지 않는다)', async () => {
    const { service, subRepo } = makeService({});
    await service.subscribe(GROUP_ID, USER_ID, {
      authKey: 'a',
      billingCycle: 'monthly',
    });
    expect(subRepo.count).toHaveBeenCalledWith({
      where: expect.objectContaining({ kind: In(['paid', 'transfer']) }),
    });
  });

  test('결제 성공 트랜잭션에서 comp를 먼저 종료한 뒤 paid 구독을 만든다', async () => {
    const dataSource = makeDataSource();
    const { service } = makeService({ dataSource });
    await service.subscribe(GROUP_ID, USER_ID, {
      authKey: 'a',
      billingCycle: 'yearly',
    });
    const { manager } = dataSource;
    expect(manager.qb.set).toHaveBeenCalledWith({ status: 'canceled' });
    expect(manager.qb.andWhere).toHaveBeenCalledWith('kind = :kind', {
      kind: 'comp',
    });
    const cancelOrder = manager.qb.execute.mock.invocationCallOrder[0];
    const saveOrder = manager.save.mock.invocationCallOrder[0];
    expect(cancelOrder).toBeLessThan(saveOrder);
    expect(manager.save.mock.calls[0][1]).toEqual(
      expect.objectContaining({ kind: 'paid', billingKey: 'bk_1' }),
    );
  });

  test('결제 실패 시 comp를 건드리지 않는다', async () => {
    const toss = {
      issueBillingKey: jest.fn().mockResolvedValue({ billingKey: 'bk_1' }),
      requestBillingPayment: jest.fn().mockRejectedValue(new Error('거절')),
    };
    const dataSource = makeDataSource();
    const { service } = makeService({ toss, dataSource });
    await expect(
      service.subscribe(GROUP_ID, USER_ID, {
        authKey: 'a',
        billingCycle: 'monthly',
      }),
    ).rejects.toThrow(HttpException);
    expect(dataSource.manager.qb.execute).not.toHaveBeenCalled();
  });
});

describe('SubscriptionService.grantComp', () => {
  const makeGrant = (existing: number) => {
    const repo = {
      count: jest.fn().mockResolvedValue(existing),
      save: jest.fn(async (o: any) => o),
    };
    const manager = { getRepository: jest.fn().mockReturnValue(repo) };
    const service = new SubscriptionService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { manager } as any,
    );
    return { service, repo, manager };
  };

  test('유효 구독이 없으면 결제 없는 comp를 해지 예약 상태로 만든다', async () => {
    const { service, repo } = makeGrant(0);
    const now = new Date('2027-01-01T00:00:00Z');
    const granted = await service.grantComp(GROUP_ID, 90, undefined, now);
    expect(granted).toBe(true);
    const saved = repo.save.mock.calls[0][0];
    expect(saved).toEqual(
      expect.objectContaining({
        kind: 'comp',
        status: 'active',
        cancelAtPeriodEnd: true,
        billingKey: null,
        currentPeriodStart: now,
      }),
    );
    expect(saved.currentPeriodEnd.toISOString()).toBe(
      '2027-04-01T00:00:00.000Z',
    );
  });

  test('이미 유효 구독이 있으면 부여하지 않는다', async () => {
    const { service, repo } = makeGrant(1);
    expect(await service.grantComp(GROUP_ID, 30)).toBe(false);
    expect(repo.save).not.toHaveBeenCalled();
  });

  test('넘겨받은 트랜잭션 manager를 사용한다', async () => {
    const { service } = makeGrant(0);
    const repo = { count: jest.fn().mockResolvedValue(0), save: jest.fn() };
    const txManager = { getRepository: jest.fn().mockReturnValue(repo) };
    await service.grantComp(GROUP_ID, 30, txManager as any);
    expect(repo.save).toHaveBeenCalled();
  });
});

describe('SubscriptionService.grantTrialIfStarted', () => {
  const make = (started: boolean, existing = 0) => {
    const subRepoTx = {
      count: jest.fn().mockResolvedValue(existing),
      save: jest.fn(async (o: any) => o),
    };
    const dataSource = {
      getRepository: jest.fn().mockReturnValue({
        findOne: jest
          .fn()
          .mockResolvedValue(started ? { key: 'k', value: 'v' } : null),
      }),
      manager: { getRepository: jest.fn().mockReturnValue(subRepoTx) },
    };
    const service = new SubscriptionService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      dataSource as any,
    );
    return { service, subRepoTx };
  };

  test('유료화 미시작이면 체험을 주지 않는다', async () => {
    const { service, subRepoTx } = make(false);
    expect(await service.grantTrialIfStarted(GROUP_ID)).toBe(false);
    expect(subRepoTx.save).not.toHaveBeenCalled();
  });

  test('유료화 시작 후면 30일 comp를 준다', async () => {
    const { service, subRepoTx } = make(true);
    expect(await service.grantTrialIfStarted(GROUP_ID)).toBe(true);
    const saved = subRepoTx.save.mock.calls[0][0];
    expect(saved.kind).toBe('comp');
    const days =
      (saved.currentPeriodEnd.getTime() - saved.currentPeriodStart.getTime()) /
      86400000;
    expect(days).toBe(30);
  });
});

describe('SubscriptionService.cancel/resume', () => {
  const { NotFoundException } = require('@nestjs/common');

  const makeWithActive = (cancelAtPeriodEnd: boolean) => {
    const sub = { id: 5, cancelAtPeriodEnd };
    const subRepo = {
      count: jest.fn(),
      findOne: jest.fn().mockResolvedValue(sub),
      update: jest.fn(async () => ({ affected: 1 })),
    };
    const service = new SubscriptionService(
      subRepo as any,
      { save: jest.fn() } as any,
      { findOne: jest.fn(), update: jest.fn() } as any,
      {} as any,
      {} as any,
    );
    return { service, subRepo, sub };
  };

  test('cancel은 활성 구독의 cancelAtPeriodEnd를 true로 만든다', async () => {
    const { service, subRepo } = makeWithActive(false);
    const result = await service.cancel(1);
    expect(subRepo.update).toHaveBeenCalledWith(5, {
      cancelAtPeriodEnd: true,
    });
    expect(result.cancelAtPeriodEnd).toBe(true);
  });

  test('활성 구독이 없으면 cancel은 NotFoundException', async () => {
    const subRepo = {
      findOne: jest.fn().mockResolvedValue(null),
    };
    const service = new SubscriptionService(
      subRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    await expect(service.cancel(1)).rejects.toThrow(NotFoundException);
  });

  test('resume은 cancelAtPeriodEnd를 false로 되돌린다', async () => {
    const { service, subRepo } = makeWithActive(true);
    const result = await service.resume(1);
    expect(subRepo.update).toHaveBeenCalledWith(5, {
      cancelAtPeriodEnd: false,
    });
    expect(result.cancelAtPeriodEnd).toBe(false);
  });

  test('comp는 resume할 수 없다 (빌링키 없이 갱신 결제가 시도되는 것을 막는다)', async () => {
    const { BadRequestException } = require('@nestjs/common');
    const { service, subRepo, sub } = makeWithActive(true);
    (sub as any).kind = 'comp';
    await expect(service.resume(1)).rejects.toThrow(BadRequestException);
    expect(subRepo.update).not.toHaveBeenCalled();
  });
});

describe('SubscriptionService.getStatus', () => {
  test('getStatus는 유료화 시작 여부를 포함한다', async () => {
    const dataSource = makeDataSource();
    const settingRepoMock = { findOne: jest.fn().mockResolvedValue(null) };
    dataSource.getRepository = jest.fn().mockReturnValue(settingRepoMock);
    const { service } = makeService({ dataSource });

    const status = await service.getStatus(GROUP_ID);

    expect(status.monetizationStarted).toBe(false);
    expect(status.tier).toBe('pro');
    expect(status.kind).toBeNull();
    expect(status.windowDays).toBe(30);
  });

  test('유료화 시작 후 유효 구독이 없으면 free, comp가 있으면 pro + kind=comp', async () => {
    const dataSource = makeDataSource();
    dataSource.getRepository = jest.fn().mockReturnValue({
      findOne: jest.fn().mockResolvedValue({ key: 'k', value: 'v' }),
    });
    const none = makeService({ dataSource });
    expect((await none.service.getStatus(GROUP_ID)).tier).toBe('free');

    const comp = makeService({ dataSource });
    comp.subRepo.findOne.mockResolvedValue({
      status: 'active',
      kind: 'comp',
      billingCycle: 'monthly',
      currentPeriodEnd: new Date(),
      cancelAtPeriodEnd: true,
    });
    const status = await comp.service.getStatus(GROUP_ID);
    expect(status.tier).toBe('pro');
    expect(status.kind).toBe('comp');
  });
});

describe('SubscriptionService.cancelForGroup', () => {
  test('groupId FK로 유효 구독을 canceled 처리하는 쿼리를 실행한다', async () => {
    const execute = jest.fn().mockResolvedValue({ affected: 1 });
    const where = jest.fn().mockReturnValue({ execute });
    const set = jest.fn().mockReturnValue({ where });
    const update = jest.fn().mockReturnValue({ set });
    const subRepo = {
      createQueryBuilder: jest.fn().mockReturnValue({ update }),
    };
    const service = new SubscriptionService(
      subRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    await service.cancelForGroup(1);
    expect(set).toHaveBeenCalledWith({
      status: 'canceled',
      cancelAtPeriodEnd: true,
    });
    // 중첩 relation이 아닌 FK 컬럼 조건이어야 한다.
    expect(where).toHaveBeenCalledWith(
      expect.stringContaining('"groupId" = :groupId'),
      expect.objectContaining({ groupId: 1 }),
    );
    expect(execute).toHaveBeenCalled();
  });
});
