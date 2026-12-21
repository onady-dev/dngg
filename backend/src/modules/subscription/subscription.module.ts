import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Subscription } from 'src/entities/Subscription.entity';
import { Payment } from 'src/entities/Payment.entity';
import { Group } from 'src/entities/Group.entity';
import { SubscriptionService } from './subscription.service';
import { SubscriptionController } from './subscription.controller';
import { TossBillingClient } from './toss-billing.client';
import { SubscriptionRenewalCron } from './subscription-renewal.cron';
import { CompReminderService } from './comp-reminder.service';
import { CompReminderCron } from './comp-reminder.cron';
import { User } from 'src/entities/User.entity';
import { MailModule } from '../mail/mail.module';
import { TransferRequest } from 'src/entities/TransferRequest.entity';
import { TransferService } from './transfer.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Subscription,
      Payment,
      Group,
      User,
      TransferRequest,
    ]),
    MailModule,
  ],
  controllers: [SubscriptionController],
  providers: [
    SubscriptionService,
    TossBillingClient,
    SubscriptionRenewalCron,
    CompReminderService,
    CompReminderCron,
    TransferService,
  ],
  exports: [SubscriptionService, TransferService],
})
export class SubscriptionModule {}
