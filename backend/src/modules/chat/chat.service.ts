import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import {
  FindOptionsWhere,
  In,
  IsNull,
  MoreThan,
  MoreThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
import { ChatMessage, ChatSender } from 'src/entities/ChatMessage.entity';
import { Group } from 'src/entities/Group.entity';
import { User } from 'src/entities/User.entity';
import {
  buildChatNotice,
  buildChatReplyMail,
  getOperatorNotifyEmail,
  MailService,
} from '../mail/mail.service';

export const CHAT_MAX_LENGTH = 1000;
// 운영자 메일 알림 묶음 간격 — 같은 대화에서 안 읽은 메시지가 이 안에 있으면 다시 알리지 않는다.
export const OPERATOR_NOTIFY_QUIET_MS = 10 * 60 * 1000;
// 사용자가 이 시간 넘게 조용하면 채팅창을 떠났다고 보고 답변 도착 메일을 보낸다.
export const USER_AWAY_MS = 5 * 60 * 1000;
// 도배 방지: 대화 하나에서 1분에 보낼 수 있는 메시지 수
export const USER_RATE_LIMIT_PER_MIN = 10;
// 로그인 전 문의는 누구나 보낼 수 있다. 백엔드가 프록시 뒤라 IP를 믿을 수 없어서
// (login-throttler.guard.ts 참고) 사이트 전체 상한으로 막는다.
export const GUEST_NEW_THREADS_PER_HOUR = 30;
export const GUEST_MESSAGES_PER_10MIN = 100;

const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 대화방: 그룹(로그인) 또는 방문자(guestKey)
export type ChatThreadRef = { groupId: number } | { guestKey: string };

export interface ChatMessageView {
  id: number;
  sender: ChatSender;
  body: string;
  createdAt: Date;
}

export interface ChatThreadRow {
  kind: 'group' | 'guest';
  groupId: number | null;
  guestKey: string | null;
  // 그룹 이름 또는 방문자 이메일
  title: string;
  lastMessage: ChatMessageView | null;
  unread: number;
}

const toView = (m: ChatMessage): ChatMessageView => ({
  id: m.id,
  sender: m.sender,
  body: m.body,
  createdAt: m.createdAt,
});

const normalizeBody = (raw: string): string => {
  const body = (raw ?? '').trim();
  if (!body) throw new BadRequestException('메시지를 입력해 주세요.');
  if (body.length > CHAT_MAX_LENGTH) {
    throw new BadRequestException(
      `메시지는 ${CHAT_MAX_LENGTH}자까지 보낼 수 있어요.`,
    );
  }
  return body;
};

export const hashGuestToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

const tooFast = () =>
  new HttpException(
    '메시지를 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요.',
    HttpStatus.TOO_MANY_REQUESTS,
  );

const isGuest = (ref: ChatThreadRef): ref is { guestKey: string } =>
  'guestKey' in ref;

const refWhere = (ref: ChatThreadRef): FindOptionsWhere<ChatMessage> =>
  isGuest(ref) ? { guestKey: ref.guestKey } : { group: { id: ref.groupId } };

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    @InjectRepository(ChatMessage)
    private readonly chatRepo: Repository<ChatMessage>,
    @InjectRepository(Group)
    private readonly groupRepo: Repository<Group>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly mailService: MailService,
  ) {}

  // ── 대화 공통 ──

  // afterId가 있으면 그 뒤 새 메시지만(폴링), 없으면 최근 100개.
  async list(
    ref: ChatThreadRef,
    afterId?: number,
  ): Promise<{ messages: ChatMessageView[]; unread: number }> {
    let messages: ChatMessage[];
    if (afterId && afterId > 0) {
      messages = await this.chatRepo.find({
        where: { ...refWhere(ref), id: MoreThan(afterId) },
        order: { id: 'ASC' },
        take: 200,
      });
    } else {
      messages = (
        await this.chatRepo.find({
          where: refWhere(ref),
          order: { id: 'DESC' },
          take: 100,
        })
      ).reverse();
    }
    return {
      messages: messages.map(toView),
      unread: await this.unreadForUser(ref),
    };
  }

  // 사용자가 아직 안 읽은 운영자 답변 수 (플로팅 버튼 배지)
  unreadForUser(ref: ChatThreadRef): Promise<number> {
    return this.chatRepo.count({
      where: { ...refWhere(ref), sender: 'admin', readAt: IsNull() },
    });
  }

  async markReadByUser(
    ref: ChatThreadRef,
    now: Date = new Date(),
  ): Promise<{ ok: true }> {
    await this.markRead(ref, 'admin', now);
    return { ok: true };
  }

  // ── 로그인 사용자(그룹) ──

  listForGroup(groupId: number, afterId?: number) {
    return this.list({ groupId }, afterId);
  }

  async sendFromUser(
    groupId: number,
    userId: number | null,
    rawBody: string,
    now: Date = new Date(),
  ): Promise<ChatMessageView> {
    const body = normalizeBody(rawBody);
    const group = await this.groupRepo.findOne({
      where: { id: groupId, isDeleted: false },
    });
    if (!group) throw new NotFoundException('그룹을 찾을 수 없습니다.');
    return this.saveUserMessage(
      { groupId },
      { userId, body, from: group.name, guest: false },
      now,
    );
  }

  // ── 로그인 전 방문자 ──

  // 첫 메시지와 함께 대화를 만든다. 반환한 token은 이 대화의 열쇠라 브라우저만 갖는다.
  async startGuest(
    rawEmail: string,
    rawBody: string,
    now: Date = new Date(),
  ): Promise<{ token: string; message: ChatMessageView }> {
    const email = (rawEmail ?? '').trim().toLowerCase();
    if (!EMAIL_LIKE.test(email) || email.length > 254) {
      throw new BadRequestException('답변 받을 이메일을 정확히 입력해 주세요.');
    }
    const body = normalizeBody(rawBody);

    const newThreads = await this.countRecentGuestThreads(
      new Date(now.getTime() - 60 * 60 * 1000),
    );
    if (newThreads >= GUEST_NEW_THREADS_PER_HOUR) {
      throw new HttpException(
        '지금 문의가 많아 잠시 후 다시 시도해 주세요.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    await this.assertGuestSitewideRate(now);

    const token = randomBytes(24).toString('base64url');
    const guestKey = hashGuestToken(token);
    const message = await this.saveUserMessage(
      { guestKey },
      { userId: null, body, from: email, guest: true, guestEmail: email },
      now,
    );
    return { token, message };
  }

  // 토큰으로 대화를 찾는다. 없는 토큰이면 404 (브라우저가 토큰을 지우고 새로 시작한다)
  async guestRef(token: string): Promise<{ guestKey: string; email: string }> {
    const guestKey = hashGuestToken(token ?? '');
    const first = await this.chatRepo.findOne({
      where: { guestKey },
      order: { id: 'ASC' },
    });
    if (!first || !first.guestEmail) {
      throw new NotFoundException('대화를 찾을 수 없습니다.');
    }
    return { guestKey, email: first.guestEmail };
  }

  async sendFromGuest(
    token: string,
    rawBody: string,
    now: Date = new Date(),
  ): Promise<ChatMessageView> {
    const body = normalizeBody(rawBody);
    const { guestKey, email } = await this.guestRef(token);
    await this.assertGuestSitewideRate(now);
    return this.saveUserMessage(
      { guestKey },
      { userId: null, body, from: email, guest: true, guestEmail: email },
      now,
    );
  }

  // ── 관리자 ──

  // 최근 대화 목록 (그룹·방문자 합쳐 최신순), 각 대화의 마지막 메시지와 안 읽은 수
  async listThreads(limit = 100): Promise<ChatThreadRow[]> {
    const unreadSql = `COUNT(*) FILTER (WHERE m.sender = 'user' AND m."readAt" IS NULL)::int`;
    const groupRows: {
      groupId: number;
      title: string;
      lastId: number;
      unread: number;
    }[] = await this.chatRepo
      .createQueryBuilder('m')
      .innerJoin('m.group', 'g')
      .select('g.id', 'groupId')
      .addSelect('g.name', 'title')
      .addSelect('MAX(m.id)', 'lastId')
      .addSelect(unreadSql, 'unread')
      .groupBy('g.id')
      .addGroupBy('g.name')
      .orderBy('"lastId"', 'DESC')
      .limit(limit)
      .getRawMany();
    const guestRows: {
      guestKey: string;
      title: string;
      lastId: number;
      unread: number;
    }[] = await this.chatRepo
      .createQueryBuilder('m')
      .select('m."guestKey"', 'guestKey')
      .addSelect('MAX(m."guestEmail")', 'title')
      .addSelect('MAX(m.id)', 'lastId')
      .addSelect(unreadSql, 'unread')
      .where('m."guestKey" IS NOT NULL')
      .groupBy('m."guestKey"')
      .orderBy('"lastId"', 'DESC')
      .limit(limit)
      .getRawMany();

    const merged = [
      ...groupRows.map((r) => ({
        kind: 'group' as const,
        groupId: Number(r.groupId),
        guestKey: null,
        title: r.title,
        lastId: Number(r.lastId),
        unread: Number(r.unread),
      })),
      ...guestRows.map((r) => ({
        kind: 'guest' as const,
        groupId: null,
        guestKey: r.guestKey,
        title: r.title,
        lastId: Number(r.lastId),
        unread: Number(r.unread),
      })),
    ]
      .sort((a, b) => b.lastId - a.lastId)
      .slice(0, limit);

    const lastIds = merged.map((r) => r.lastId);
    const lasts = lastIds.length
      ? await this.chatRepo.find({ where: { id: In(lastIds) } })
      : [];
    const lastMap = new Map(lasts.map((m) => [m.id, m]));
    return merged.map(({ lastId, ...r }) => {
      const last = lastMap.get(lastId);
      return { ...r, lastMessage: last ? toView(last) : null };
    });
  }

  // 관리자 화면 배지: 전체 안 읽은 사용자 메시지 수
  unreadForAdmin(): Promise<number> {
    return this.chatRepo.count({
      where: { sender: 'user', readAt: IsNull() },
    });
  }

  // 대화 열기 = 사용자 메시지 읽음 처리
  async adminMessages(
    ref: ChatThreadRef,
    afterId?: number,
    now: Date = new Date(),
  ): Promise<{ title: string; messages: ChatMessageView[] }> {
    const title = await this.adminThreadTitle(ref);
    const { messages } = await this.list(ref, afterId);
    await this.markRead(ref, 'user', now);
    return { title, messages };
  }

  async adminReply(
    ref: ChatThreadRef,
    adminUserId: number,
    rawBody: string,
    now: Date = new Date(),
  ): Promise<ChatMessageView> {
    const body = normalizeBody(rawBody);
    const title = await this.adminThreadTitle(ref);
    const guest = isGuest(ref);

    // 사용자가 최근 5분 동안 조용했으면 채팅창을 떠났다고 보고 메일로도 알린다.
    const lastUser = await this.chatRepo.findOne({
      where: { ...refWhere(ref), sender: 'user' },
      order: { id: 'DESC' },
    });
    const userAway =
      !lastUser || now.getTime() - lastUser.createdAt.getTime() > USER_AWAY_MS;

    const saved = await this.chatRepo.save(
      this.chatRepo.create({
        group: guest ? null : ({ id: ref.groupId } as Group),
        guestKey: guest ? ref.guestKey : null,
        guestEmail: guest ? title : null,
        sender: 'admin',
        userId: adminUserId,
        body,
        readAt: null,
      }),
    );
    // 답장했다는 건 대화를 읽었다는 뜻
    await this.markRead(ref, 'user', now);

    if (userAway) {
      const mail = buildChatReplyMail(body, { guest });
      const recipients = guest ? [title] : await this.groupEmails(ref.groupId);
      for (const to of recipients) {
        try {
          await this.mailService.sendMail(to, mail);
        } catch (error) {
          this.logger.error(
            `채팅 답변 메일 발송 실패`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
    }
    return toView(saved);
  }

  // ── 내부 ──

  private async saveUserMessage(
    ref: ChatThreadRef,
    params: {
      userId: number | null;
      body: string;
      from: string;
      guest: boolean;
      guestEmail?: string;
    },
    now: Date,
  ): Promise<ChatMessageView> {
    const where = refWhere(ref);
    const recent = await this.chatRepo.count({
      where: {
        ...where,
        sender: 'user',
        createdAt: MoreThanOrEqual(new Date(now.getTime() - 60 * 1000)),
      },
    });
    if (recent >= USER_RATE_LIMIT_PER_MIN) throw tooFast();

    // 알림 묶음: 최근 10분 안에 운영자가 아직 안 읽은 메시지가 있으면 이미 알린 대화다.
    const pendingUnread = await this.chatRepo.count({
      where: {
        ...where,
        sender: 'user',
        readAt: IsNull(),
        createdAt: MoreThanOrEqual(
          new Date(now.getTime() - OPERATOR_NOTIFY_QUIET_MS),
        ),
      },
    });

    const guest = isGuest(ref);
    const saved = await this.chatRepo.save(
      this.chatRepo.create({
        group: guest ? null : ({ id: ref.groupId } as Group),
        guestKey: guest ? ref.guestKey : null,
        guestEmail: params.guestEmail ?? null,
        sender: 'user',
        userId: params.userId,
        body: params.body,
        readAt: null,
      }),
    );

    const notifyTo = getOperatorNotifyEmail();
    if (notifyTo && pendingUnread === 0) {
      try {
        await this.mailService.sendMail(
          notifyTo,
          buildChatNotice({
            from: params.from,
            guest: params.guest,
            body: params.body,
          }),
        );
      } catch (error) {
        // 알림 실패로 메시지를 실패시키지 않는다 — 관리자 화면 목록에는 남아 있다.
        this.logger.error(
          `채팅 ${saved.id} 운영자 알림 실패`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return toView(saved);
  }

  private async assertGuestSitewideRate(now: Date): Promise<void> {
    const recent = await this.chatRepo.count({
      where: {
        guestKey: Not(IsNull()),
        sender: 'user',
        createdAt: MoreThanOrEqual(new Date(now.getTime() - 10 * 60 * 1000)),
      },
    });
    if (recent >= GUEST_MESSAGES_PER_10MIN) {
      throw new HttpException(
        '지금 문의가 많아 잠시 후 다시 시도해 주세요.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  // since 이후 첫 메시지가 온(=새로 시작된) 방문자 대화 수
  private async countRecentGuestThreads(since: Date): Promise<number> {
    const row: { count: number } | undefined = await this.chatRepo
      .createQueryBuilder('m')
      .select('COUNT(DISTINCT m."guestKey")::int', 'count')
      .where('m."guestKey" IS NOT NULL')
      .andWhere('m."createdAt" >= :since', { since })
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM chat_message o WHERE o."guestKey" = m."guestKey" AND o."createdAt" < :since)`,
        { since },
      )
      .getRawOne();
    return Number(row?.count ?? 0);
  }

  private async adminThreadTitle(ref: ChatThreadRef): Promise<string> {
    if (isGuest(ref)) {
      const first = await this.chatRepo.findOne({
        where: { guestKey: ref.guestKey },
        order: { id: 'ASC' },
      });
      if (!first || !first.guestEmail) {
        throw new NotFoundException('대화를 찾을 수 없습니다.');
      }
      return first.guestEmail;
    }
    const group = await this.groupRepo.findOne({ where: { id: ref.groupId } });
    if (!group) throw new NotFoundException('그룹을 찾을 수 없습니다.');
    return group.name;
  }

  private async markRead(
    ref: ChatThreadRef,
    sender: ChatSender,
    now: Date,
  ): Promise<void> {
    const qb = this.chatRepo
      .createQueryBuilder()
      .update(ChatMessage)
      .set({ readAt: now });
    if (isGuest(ref)) {
      qb.where(
        '"guestKey" = :guestKey AND sender = :sender AND "readAt" IS NULL',
        {
          guestKey: ref.guestKey,
          sender,
        },
      );
    } else {
      qb.where(
        '"groupId" = :groupId AND sender = :sender AND "readAt" IS NULL',
        {
          groupId: ref.groupId,
          sender,
        },
      );
    }
    await qb.execute();
  }

  private async groupEmails(groupId: number): Promise<string[]> {
    const users = await this.userRepo.find({
      where: { groupId },
      select: { id: true, email: true },
    });
    return users
      .map((u) => u.email)
      .filter((e): e is string => typeof e === 'string' && EMAIL_LIKE.test(e));
  }
}
