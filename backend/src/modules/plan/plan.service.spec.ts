import { PlanService, computeSince } from './plan.service';
import { getFreeWindowDays } from './plan.config';
import { AppSetting } from 'src/entities/AppSetting.entity';

const makeService = (opts: { started: boolean; activeSubs?: number }) => {
  const settingRepo = {
    findOne: jest
      .fn()
      .mockResolvedValue(opts.started ? { key: 'k', value: 'v' } : null),
  };
  const subRepo = { count: jest.fn().mockResolvedValue(opts.activeSubs ?? 0) };
  const dataSource = {
    getRepository: jest.fn((entity: unknown) =>
      entity === AppSetting ? settingRepo : subRepo,
    ),
  };
  return {
    service: new PlanService(dataSource as any),
    settingRepo,
    subRepo,
  };
};

const NOW = new Date('2027-03-31T03:00:00Z'); // KST 2027-03-31 12:00

describe('PlanService.getGroupPlan', () => {
  const original = process.env.FREE_WINDOW_DAYS;
  afterEach(() => {
    if (original === undefined) delete process.env.FREE_WINDOW_DAYS;
    else process.env.FREE_WINDOW_DAYS = original;
  });

  test('유료화 미시작이면 구독 조회 없이 pro', async () => {
    const { service, subRepo } = makeService({ started: false });
    const plan = await service.getGroupPlan(1, NOW);
    expect(plan).toEqual({ tier: 'pro', since: null, windowDays: 30 });
    expect(subRepo.count).not.toHaveBeenCalled();
  });

  test('유료화 후 유효 구독(유료·comp 무관)이 있으면 pro', async () => {
    const { service } = makeService({ started: true, activeSubs: 1 });
    expect((await service.getGroupPlan(1, NOW)).tier).toBe('pro');
  });

  test('유료화 후 유효 구독이 없으면 free + 최근 30일 시작일', async () => {
    const { service } = makeService({ started: true, activeSubs: 0 });
    expect(await service.getGroupPlan(1, NOW)).toEqual({
      tier: 'free',
      since: '2027-03-02',
      windowDays: 30,
    });
  });

  test('FREE_WINDOW_DAYS로 기간을 조정한다', async () => {
    process.env.FREE_WINDOW_DAYS = '7';
    const { service } = makeService({ started: true });
    expect((await service.getGroupPlan(1, NOW)).since).toBe('2027-03-25');
  });
});

describe('computeSince', () => {
  test('KST 날짜 기준으로 계산한다 (UTC로는 전날인 새벽)', () => {
    // UTC 2027-03-30 16:00 = KST 2027-03-31 01:00
    expect(computeSince(new Date('2027-03-30T16:00:00Z'), 1)).toBe(
      '2027-03-31',
    );
  });
});

describe('getFreeWindowDays', () => {
  const original = process.env.FREE_WINDOW_DAYS;
  afterEach(() => {
    if (original === undefined) delete process.env.FREE_WINDOW_DAYS;
    else process.env.FREE_WINDOW_DAYS = original;
  });

  test.each([
    [undefined, 30],
    ['', 30],
    ['abc', 30],
    ['0', 30],
    ['-5', 30],
    ['60', 60],
    ['14.7', 14],
  ])('FREE_WINDOW_DAYS=%p → %p', (raw, expected) => {
    if (raw === undefined) delete process.env.FREE_WINDOW_DAYS;
    else process.env.FREE_WINDOW_DAYS = raw;
    expect(getFreeWindowDays()).toBe(expected);
  });
});
