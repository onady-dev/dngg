import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, MoreThan, MoreThanOrEqual, Repository } from 'typeorm';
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
// 도배 방지: 1분에 보낼 수 있는 메시지 수 (그룹 단위)
export const USER_RATE_LIMIT_PER_MIN = 10;

const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ChatMessageView {
  id: number;
  sender: ChatSender;
  body: string;
  createdAt: Date;
}

export interface ChatThreadRow {
  groupId: number;
  groupName: string;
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

  // ── 사용자 ──

  // afterId가 있으면 그 뒤 새 메시지만(폴링), 없으면 최근 100개.
  async listForGroup(
    groupId: number,
    afterId?: number,
  ): Promise<{ messages: ChatMessageView[]; unread: number }> {
    let messages: ChatMessage[];
    if (afterId && afterId > 0) {
      messages = await this.chatRepo.find({
        where: { group: { id: groupId }, id: MoreThan(afterId) },
        order: { id: 'ASC' },
        take: 200,
      });
    } else {
      messages = (
        await this.chatRepo.find({
          where: { group: { id: groupId } },
          order: { id: 'DESC' },
          take: 100,
        })
      ).reverse();
    }
    return {
      messages: messages.map(toView),
      unread: await this.unreadForUser(groupId),
    };
  }

  // 사용자가 아직 안 읽은 운영자 답변 수 (플로팅 버튼 배지)
  unreadForUser(groupId: number): Promise<number> {
    return this.chatRepo.count({
      where: { group: { id: groupId }, sender: 'admin', readAt: IsNull() },
    });
  }

  async markReadByUser(
    groupId: number,
    now: Date = new Date(),
  ): Promise<{ ok: true }> {
    await this.markRead(groupId, 'admin', now);
    return { ok: true };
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

    const recent = await this.chatRepo.count({
      where: {
        group: { id: groupId },
        sender: 'user',
        createdAt: MoreThanOrEqual(new Date(now.getTime() - 60 * 1000)),
      },
    });
    if (recent >= USER_RATE_LIMIT_PER_MIN) {
      throw new HttpException(
        '메시지를 너무 빨리 보내고 있어요. 잠시 후 다시 보내 주세요.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 알림 묶음: 최근 10분 안에 운영자가 아직 안 읽은 메시지가 있으면 이미 알린 대화다.
    const pendingUnread = await this.chatRepo.count({
      where: {
        group: { id: groupId },
        sender: 'user',
        readAt: IsNull(),
        createdAt: MoreThanOrEqual(
          new Date(now.getTime() - OPERATOR_NOTIFY_QUIET_MS),
        ),
      },
    });

    const saved = await this.chatRepo.save(
      this.chatRepo.create({
        group: { id: groupId } as Group,
        sender: 'user',
        userId,
        body,
        readAt: null,
      }),
    );

    const notifyTo = getOperatorNotifyEmail();
    if (notifyTo && pendingUnread === 0) {
      try {
        await this.mailService.sendMail(
          notifyTo,
          buildChatNotice({ groupName: group.name, body }),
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

  // ── 관리자 ──

  // 최근 대화가 있는 그룹 목록 (최신 대화순), 각 대화의 마지막 메시지와 안 읽은 수
  async listThreads(limit = 100): Promise<ChatThreadRow[]> {
    const rows: {
      groupId: number;
      groupName: string;
      lastId: number;
      unread: number;
    }[] = await this.chatRepo
      .createQueryBuilder('m')
      .innerJoin('m.group', 'g')
      .select('g.id', 'groupId')
      .addSelect('g.name', 'groupName')
      .addSelect('MAX(m.id)', 'lastId')
      .addSelect(
        `COUNT(*) FILTER (WHERE m.sender = 'user' AND m."readAt" IS NULL)::int`,
        'unread',
      )
      .groupBy('g.id')
      .addGroupBy('g.name')
      .orderBy('"lastId"', 'DESC')
      .limit(limit)
      .getRawMany();

    const lastIds = rows.map((r) => Number(r.lastId));
    const lasts = lastIds.length
      ? await this.chatRepo.find({ where: { id: In(lastIds) } })
      : [];
    const lastMap = new Map(lasts.map((m) => [m.id, m]));
    return rows.map((r) => {
      const last = lastMap.get(Number(r.lastId));
      return {
        groupId: Number(r.groupId),
        groupName: r.groupName,
        lastMessage: last ? toView(last) : null,
        unread: Number(r.unread),
      };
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
    groupId: number,
    afterId?: number,
    now: Date = new Date(),
  ): Promise<{ groupName: string; messages: ChatMessageView[] }> {
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) throw new NotFoundException('그룹을 찾을 수 없습니다.');
    const { messages } = await this.listForGroup(groupId, afterId);
    await this.markRead(groupId, 'user', now);
    return { groupName: group.name, messages };
  }

  async adminReply(
    groupId: number,
    adminUserId: number,
    rawBody: string,
    now: Date = new Date(),
  ): Promise<ChatMessageView> {
    const body = normalizeBody(rawBody);
    const group = await this.groupRepo.findOne({ where: { id: groupId } });
    if (!group) throw new NotFoundException('그룹을 찾을 수 없습니다.');

    // 사용자가 최근 5분 동안 조용했으면 채팅창을 떠났다고 보고 메일로도 알린다.
    const lastUser = await this.chatRepo.findOne({
      where: { group: { id: groupId }, sender: 'user' },
      order: { id: 'DESC' },
    });
    const userAway =
      !lastUser || now.getTime() - lastUser.createdAt.getTime() > USER_AWAY_MS;

    const saved = await this.chatRepo.save(
      this.chatRepo.create({
        group: { id: groupId } as Group,
        sender: 'admin',
        userId: adminUserId,
        body,
        readAt: null,
      }),
    );
    // 답장했다는 건 대화를 읽었다는 뜻
    await this.markRead(groupId, 'user', now);

    if (userAway) {
      await this.mailGroup(groupId, buildChatReplyMail(body));
    }
    return toView(saved);
  }

  private async markRead(
    groupId: number,
    sender: ChatSender,
    now: Date,
  ): Promise<void> {
    await this.chatRepo
      .createQueryBuilder()
      .update(ChatMessage)
      .set({ readAt: now })
      .where('"groupId" = :groupId AND sender = :sender AND "readAt" IS NULL', {
        groupId,
        sender,
      })
      .execute();
  }

  private async mailGroup(
    groupId: number,
    mail: { subject: string; body: string },
  ): Promise<void> {
    const users = await this.userRepo.find({
      where: { groupId },
      select: { id: true, email: true },
    });
    const recipients = users
      .map((u) => u.email)
      .filter((e): e is string => typeof e === 'string' && EMAIL_LIKE.test(e));
    for (const to of recipients) {
      try {
        await this.mailService.sendMail(to, mail);
      } catch (error) {
        this.logger.error(
          `채팅 답변 메일 발송 실패 (그룹 ${groupId})`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}
