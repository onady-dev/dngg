import { In } from 'typeorm';
import { CompReminderService } from './comp-reminder.service';
import { buildCompReminderMail } from '../mail/mail.service';

const NOW = new Date('2027-06-01T01:00:00Z');

const makeService = (opts: {
  subs?: any[];
  users?: any[];
  sendImpl?: jest.Mock;
  notStarted?: boolean;
}) => {
  const subRepo = {
    find: jest.fn().mockResolvedValue(
      opts.subs ?? [
        {
          id: 10,
          group: { id: 3 },
          currentPeriodEnd: new Date('2027-06-10T00:00:00Z'),
        },
      ],
    ),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    manager: {
      getRepository: jest.fn().mockReturnValue({
        findOne: jest
          .fn()
          .mockResolvedValue(
            opts.notStarted ? null : { key: 'monetizationStartedAt' },
          ),
      }),
    },
  };
  const userRepo = {
    find: jest
      .fn()
      .mockResolvedValue(opts.users ?? [{ id: 1, email: 'chong@team.kr' }]),
  };
  const mailService = {
    sendCompReminder: opts.sendImpl ?? jest.fn().mockResolvedValue(undefined),
    sendMail: jest.fn().mockResolvedValue(undefined),
  };
  const service = new CompReminderService(
    subRepo as any,
    userRepo as any,
    mailService as any,
  );
  return { service, subRepo, userRepo, mailService };
};

describe('CompReminderService.sendDueReminders', () => {
  test('유료화 시작 전에는 조회도 발송도 하지 않는다', async () => {
    const { service, subRepo, mailService } = makeService({ notStarted: true });
    expect(await service.sendDueReminders(NOW)).toBe(0);
    expect(subRepo.find).not.toHaveBeenCalled();
    expect(mailService.sendCompReminder).not.toHaveBeenCalled();
  });

  test('만료 14일 이내·미발송 comp만 조회한다', async () => {
    const { service, subRepo } = makeService({ subs: [] });
    await service.sendDueReminders(NOW);
    const where = subRepo.find.mock.calls[0][0].where;
    expect(where.kind).toEqual(In(['comp', 'transfer']));
    expect(where.reminderSentAt).toBeDefined();
    // LessThanOrEqual(now + 14일)
    expect(where.currentPeriodEnd.value.toISOString()).toBe(
      '2027-06-15T01:00:00.000Z',
    );
  });

  test('그룹 사용자에게 보내고 reminderSentAt을 기록한다', async () => {
    const { service, subRepo, mailService } = makeService({});
    expect(await service.sendDueReminders(NOW)).toBe(1);
    expect(mailService.sendCompReminder).toHaveBeenCalledWith(
      'chong@team.kr',
      expect.any(Date),
      { monthly: 9900, yearly: 99000 },
      30,
    );
    expect(subRepo.update).toHaveBeenCalledWith(10, { reminderSentAt: NOW });
  });

  test('계좌이체 구독은 연장 안내 문안으로 보낸다', async () => {
    const { service, mailService } = makeService({
      subs: [
        {
          id: 11,
          kind: 'transfer',
          group: { id: 3 },
          currentPeriodEnd: new Date('2027-06-10T00:00:00Z'),
        },
      ],
    });
    expect(await service.sendDueReminders(NOW)).toBe(1);
    expect(mailService.sendCompReminder).not.toHaveBeenCalled();
    const [to, mail] = mailService.sendMail.mock.calls[0];
    expect(to).toBe('chong@team.kr');
    expect(mail.subject).toContain('프로 이용 기간이 6월 10일에 끝나요');
    expect(mail.body).toContain('입금 신청');
  });

  test('레거시 아이디(이메일 아님)는 받는 사람에서 빼고, 받을 사람이 없으면 생략 기록만 한다', async () => {
    const { service, subRepo, mailService } = makeService({
      users: [{ id: 1, email: 'oldlogin' }],
    });
    expect(await service.sendDueReminders(NOW)).toBe(0);
    expect(mailService.sendCompReminder).not.toHaveBeenCalled();
    expect(subRepo.update).toHaveBeenCalledWith(10, { reminderSentAt: NOW });
  });

  test('발송이 모두 실패하면 기록하지 않아 다음 날 재시도한다', async () => {
    const { service, subRepo } = makeService({
      sendImpl: jest.fn().mockRejectedValue(new Error('ses down')),
    });
    expect(await service.sendDueReminders(NOW)).toBe(0);
    expect(subRepo.update).not.toHaveBeenCalled();
  });
});

describe('buildCompReminderMail', () => {
  test('KST 만료일·자동 결제 없음·가격을 담는다', () => {
    const { subject, body } = buildCompReminderMail(
      new Date('2027-06-09T16:00:00Z'), // KST 6월 10일 01:00
      { monthly: 9900, yearly: 99000 },
      30,
    );
    expect(subject).toBe('[dn.gg] 무료 프로가 6월 10일에 끝나요');
    expect(body).toContain('자동 결제는 되지 않습니다');
    expect(body).toContain('연간 99,000원 (월 8,250원 꼴)');
    expect(body).toContain('최근 30일 이전 기록');
  });
});
