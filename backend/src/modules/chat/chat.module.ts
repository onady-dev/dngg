import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatMessage } from 'src/entities/ChatMessage.entity';
import { Group } from 'src/entities/Group.entity';
import { User } from 'src/entities/User.entity';
import { MailModule } from '../mail/mail.module';
import { AdminGuard } from '../admin/admin.guard';
import { ChatController } from './chat.controller';
import { ChatAdminController } from './chat-admin.controller';
import { ChatGuestController } from './chat-guest.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [TypeOrmModule.forFeature([ChatMessage, Group, User]), MailModule],
  controllers: [ChatController, ChatGuestController, ChatAdminController],
  providers: [ChatService, AdminGuard],
})
export class ChatModule {}
