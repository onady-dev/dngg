import {
  BadRequestException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import {
  ChatService,
  GUEST_NEW_THREADS_PER_HOUR,
  hashGuestToken,
  USER_RATE_LIMIT_PER_MIN,
} from './chat.service';

const NOW = new Date('2027-01-10T03:00:00Z');

const makeService = (
  opts: {
    counts?: number[]; // chatRepo.count가 차례로 돌려줄 값
    lastUser?: any;
    group?: any;
    guestThreads?: number;
    firstGuest?: any;
  } = {},
) => {
  const counts = [...(opts.counts ?? [])];
  const qb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
    select: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getRawOne: jest.fn(async () => ({ count: opts.guestThreads ?? 0 })),
  };
  const chatRepo = {
    count: jest.fn(async () => (counts.length ? counts.shift() : 0)),
    find: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(async (q: any) =>
      q?.order?.id === 'ASC'
        ? (opts.firstGuest ?? null)
        : (opts.lastUser ?? null),
    ),
    create: jest.fn((o: any) => o),
    save: jest.fn(async (o: any) => ({ ...o, id: 11, createdAt: NOW })),
    createQueryBuilder: jest.fn(() => qb),
  };
  const groupRepo = {
    findOne: jest
      .fn()
      .mockResolvedValue(
        opts.group === undefined ? { id: 3, name: '수요축구' } : opts.group,
      ),
  };
  const userRepo = {
    find: jest
      .fn()
      .mockResolvedValue([{ email: 'chong@team.kr' }, { email: 'legacy' }]),
  };
  const mailService = { sendMail: jest.fn().mockResolvedValue(undefined) };
  const service = new ChatService(
    chatRepo as any,
    groupRepo as any,
    userRepo as any,
    mailService as any,
  );
  return { service, chatRepo, mailService, qb };
};

const ENV = ['TRANSFER_NOTIFY_EMAIL', 'MAIL_REPLY_TO'];
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of ENV) saved[k] = process.env[k];
  process.env.TRANSFER_NOTIFY_EMAIL = 'ops@dngg.one';
});
afterEach(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('ChatService.sendFromUser', () => {
  test('메시지를 저장하고 새 대화면 운영자에게 메일로 알린다', async () => {
    const { service, chatRepo, mailService } = makeService({ counts: [0, 0] });
    const view = await service.sendFromUser(3, 5, '  환불 문의요  ', NOW);
    expect(chatRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        sender: 'user',
        body: '환불 문의요',
        userId: 5,
      }),
    );
    expect(view.body).toBe('환불 문의요');
    const [to, mail] = mailService.sendMail.mock.calls[0];
    expect(to).toBe('ops@dngg.one');
    expect(mail.subject).toContain('수요축구');
    expect(mail.body).toContain('환불 문의요');
  });

  test('10분 안에 안 읽은 메시지가 있으면 다시 알리지 않는다', async () => {
    const { service, mailService } = makeService({ counts: [0, 1] });
    await service.sendFromUser(3, 5, '하나 더', NOW);
    expect(mailService.sendMail).not.toHaveBeenCalled();
  });

  test('1분에 너무 많이 보내면 429', async () => {
    const { service, chatRepo } = makeService({
      counts: [USER_RATE_LIMIT_PER_MIN],
    });
    await expect(
      service.sendFromUser(3, 5, '도배', NOW),
    ).rejects.toBeInstanceOf(HttpException);
    expect(chatRepo.save).not.toHaveBeenCalled();
  });

  test('빈 메시지·너무 긴 메시지는 400', async () => {
    const { service } = makeService();
    await expect(service.sendFromUser(3, 5, '   ', NOW)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.sendFromUser(3, 5, 'a'.repeat(1001), NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  test('운영자 알림 메일이 실패해도 메시지는 저장된다', async () => {
    const { service, mailService } = makeService({ counts: [0, 0] });
    mailService.sendMail.mockRejectedValue(new Error('ses down'));
    await expect(
      service.sendFromUser(3, 5, '안녕', NOW),
    ).resolves.toMatchObject({ id: 11 });
  });

  test('삭제된 그룹이면 404', async () => {
    const { service } = makeService({ group: null });
    await expect(
      service.sendFromUser(3, 5, '안녕', NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ChatService.adminReply', () => {
  test('사용자가 5분 넘게 조용했으면 답변 도착 메일을 보낸다 (이메일 계정만)', async () => {
    const { service, chatRepo, mailService } = makeService({
      lastUser: { createdAt: new Date(NOW.getTime() - 6 * 60 * 1000) },
    });
    await service.adminReply({ groupId: 3 }, 1, '환불해 드렸어요', NOW);
    expect(chatRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({ sender: 'admin', userId: 1 }),
    );
    expect(mailService.sendMail).toHaveBeenCalledTimes(1);
    expect(mailService.sendMail.mock.calls[0][0]).toBe('chong@team.kr');
    expect(mailService.sendMail.mock.calls[0][1].body).toContain(
      '환불해 드렸어요',
    );
  });

  test('사용자가 방금까지 대화 중이면 메일 없이 채팅으로만 답한다', async () => {
    const { service, mailService } = makeService({
      lastUser: { createdAt: new Date(NOW.getTime() - 60 * 1000) },
    });
    await service.adminReply({ groupId: 3 }, 1, '네 확인했어요', NOW);
    expect(mailService.sendMail).not.toHaveBeenCalled();
  });

  test('답장하면 그 대화의 사용자 메시지를 읽음 처리한다', async () => {
    const { service, qb } = makeService({
      lastUser: { createdAt: NOW },
    });
    await service.adminReply({ groupId: 3 }, 1, '네', NOW);
    expect(qb.set).toHaveBeenCalledWith({ readAt: NOW });
    expect(qb.where.mock.calls[0][1]).toEqual({ groupId: 3, sender: 'user' });
  });
});

describe('ChatService 읽음 처리', () => {
  test('사용자가 채팅을 열면 운영자 답변을 읽음 처리한다', async () => {
    const { service, qb } = makeService();
    await service.markReadByUser({ groupId: 3 }, NOW);
    expect(qb.where.mock.calls[0][1]).toEqual({ groupId: 3, sender: 'admin' });
  });
});

describe('ChatService 로그인 전 방문자', () => {
  test('이메일과 첫 메시지로 대화를 만들고 토큰을 돌려준다 (저장은 토큰 해시만)', async () => {
    const { service, chatRepo, mailService } = makeService({
      counts: [0, 0, 0],
    });
    const { token } = await service.startGuest(
      ' Me@Mail.com ',
      '가입 문의',
      NOW,
    );
    expect(token.length).toBeGreaterThanOrEqual(16);
    const saved = chatRepo.save.mock.calls[0][0];
    expect(saved).toMatchObject({
      sender: 'user',
      group: null,
      guestEmail: 'me@mail.com',
      guestKey: hashGuestToken(token),
    });
    expect(saved.guestKey).not.toBe(token);
    const [, mail] = mailService.sendMail.mock.calls[0];
    expect(mail.subject).toContain('비회원');
    expect(mail.body).toContain('me@mail.com');
  });

  test('잘못된 이메일은 400', async () => {
    const { service } = makeService();
    await expect(
      service.startGuest('not-an-email', '안녕', NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  test('한 시간에 새 대화가 너무 많으면 429', async () => {
    const { service, chatRepo } = makeService({
      guestThreads: GUEST_NEW_THREADS_PER_HOUR,
    });
    await expect(
      service.startGuest('a@b.co', '안녕', NOW),
    ).rejects.toBeInstanceOf(HttpException);
    expect(chatRepo.save).not.toHaveBeenCalled();
  });

  test('없는 토큰으로 보내면 404', async () => {
    const { service } = makeService({ firstGuest: null });
    await expect(
      service.sendFromGuest('x'.repeat(32), '안녕', NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  test('방문자에게 답장하면 자리를 비운 경우 방문자 이메일로 보낸다', async () => {
    const { service, chatRepo, mailService } = makeService({
      firstGuest: { guestEmail: 'me@mail.com' },
      lastUser: { createdAt: new Date(NOW.getTime() - 10 * 60 * 1000) },
    });
    await service.adminReply({ guestKey: 'k'.repeat(64) }, 1, '가능해요', NOW);
    expect(chatRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        sender: 'admin',
        group: null,
        guestKey: 'k'.repeat(64),
        guestEmail: 'me@mail.com',
      }),
    );
    expect(mailService.sendMail).toHaveBeenCalledTimes(1);
    expect(mailService.sendMail.mock.calls[0][0]).toBe('me@mail.com');
    expect(mailService.sendMail.mock.calls[0][1].body).toContain(
      '이 메일에 바로 답장',
    );
  });
});
