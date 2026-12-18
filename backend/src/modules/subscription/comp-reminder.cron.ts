import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CompReminderService } from './comp-reminder.service';

@Injectable()
export class CompReminderCron {
  constructor(private readonly compReminderService: CompReminderService) {}

  // 매일 오전 10시(KST) = 01:00 UTC. 단일 인스턴스이므로 중복 실행 없음.
  // 갱신 크론(04시)과 분리해 사람이 메일을 읽는 시간대에 보낸다.
  @Cron('0 1 * * *')
  async handle(): Promise<void> {
    await this.compReminderService.sendDueReminders(new Date());
  }
}
