import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AdminGuard } from '../admin/admin.guard';
import { ChatService } from './chat.service';
import { SendChatMessageDto } from './chat.request.dto';

const parseAfter = (after?: string) => {
  const n = Number(after);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

@Controller('admin/chats')
@UseGuards(AuthGuard('jwt'), AdminGuard)
export class ChatAdminController {
  constructor(private readonly chatService: ChatService) {}

  // 대화 목록 (최신순) + 전체 안 읽은 수
  @Get()
  async getThreads() {
    return {
      threads: await this.chatService.listThreads(),
      unread: await this.chatService.unreadForAdmin(),
    };
  }

  // 대화 열기 — 사용자 메시지를 읽음 처리한다
  @Get(':groupId/messages')
  getMessages(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Query('after') after?: string,
  ) {
    return this.chatService.adminMessages(groupId, parseAfter(after));
  }

  @Post(':groupId/messages')
  reply(
    @Req() req: any,
    @Param('groupId', ParseIntPipe) groupId: number,
    @Body() dto: SendChatMessageDto,
  ) {
    return this.chatService.adminReply(groupId, req.user.userId, dto.body);
  }
}
