import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { Subscription } from 'src/entities/Subscription.entity';
import { User } from 'src/entities/User.entity';
import { MailService } from '../mail/mail.service';
import { ACTIVE_STATUSES } from './subscription.constants';
import { getPrice } from './subscription.config';
import { getFreeWindowDays } from '../plan/plan.config';

// 무료 프로(comp) 만료 며칠 전에 알리는지
export const COMP_REMINDER_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class CompReminderService {
  private readonly logger = new Logger(CompReminderService.name);

  constructor(
    @InjectRepository(Subscription)
    private readonly subRepo: Repository<Subscription>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly mailService: MailService,
  ) {}

  // 만료 14일 이내이고 아직 알리지 않은 comp 구독의 그룹 사용자에게 메일을 보낸다.
  // 그룹당 1회: 발송에 성공하면 reminderSentAt을 기록한다. 모두 실패하면 기록하지 않아
  // 다음 날 크론이 재시도한다. 이메일이 없는 레거시 계정뿐인 그룹은 보낼 곳이 없으므로
  // 로그를 남기고 기록해 매일 반복 로그가 쌓이지 않게 한다.
  async sendDueReminders(now: Date): Promise<number> {
    const due = await this.subRepo.find({
      where: {
        kind: 'comp',
        status: In(ACTIVE_STATUSES),
        reminderSentAt: IsNull(),
        currentPeriodEnd: LessThanOrEqual(
          new Date(now.getTime() + COMP_REMINDER_DAYS * DAY_MS),
        ),
      },
      relations: ['group'],
    });

    const prices = { monthly: getPrice('monthly'), yearly: getPrice('yearly') };
    const windowDays = getFreeWindowDays();
    let sentGroups = 0;

    for (const sub of due) {
      const groupId = sub.group?.id;
      if (!groupId) continue;
      const users = await this.userRepo.find({
        where: { groupId },
        select: { id: true, email: true },
      });
      // 레거시 계정은 email 컬럼에 이메일이 아닌 옛 아이디가 들어 있다 — 걸러낸다.
      const recipients = users
        .map((u) => u.email)
        .filter(
          (e): e is string => typeof e === 'string' && EMAIL_LIKE.test(e),
        );

      if (recipients.length === 0) {
        this.logger.warn(
          `그룹 ${groupId} 무료 프로 만료 리마인드: 이메일 있는 사용자가 없어 생략`,
        );
        await this.subRepo.update(sub.id, { reminderSentAt: now });
        continue;
      }

      let delivered = 0;
      for (const to of recipients) {
        try {
          await this.mailService.sendCompReminder(
            to,
            sub.currentPeriodEnd,
            prices,
            windowDays,
          );
          delivered += 1;
        } catch (error) {
          this.logger.error(
            `그룹 ${groupId} 무료 프로 만료 리마인드 발송 실패 (user)`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }
      if (delivered > 0) {
        await this.subRepo.update(sub.id, { reminderSentAt: now });
        sentGroups += 1;
      }
    }
    return sentGroups;
  }
}
