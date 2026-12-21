import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ChatService } from './chat.service';
import { SendChatMessageDto } from './chat.request.dto';

const parseAfter = (after?: string) => {
  const n = Number(after);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

// 로그인 사용자 ↔ 운영자 채팅 문의. 대화방은 토큰의 groupId(그룹당 하나).
@Controller('chat')
@UseGuards(AuthGuard('jwt'))
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  // after=마지막으로 받은 메시지 id → 그 뒤 새 메시지만 (채팅창 열린 동안 폴링)
  @Get('messages')
  getMessages(@Request() req, @Query('after') after?: string) {
    return this.chatService.listForGroup(req.user.groupId, parseAfter(after));
  }

  // 플로팅 버튼 배지용 — 안 읽은 운영자 답변 수
  @Get('unread')
  async getUnread(@Request() req) {
    return {
      unread: await this.chatService.unreadForUser({
        groupId: req.user.groupId,
      }),
    };
  }

  @Post('messages')
  send(@Request() req, @Body() dto: SendChatMessageDto) {
    return this.chatService.sendFromUser(
      req.user.groupId,
      req.user.userId ?? null,
      dto.body,
    );
  }

  @Post('read')
  markRead(@Request() req) {
    return this.chatService.markReadByUser({ groupId: req.user.groupId });
  }
}
