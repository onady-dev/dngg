import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ChatService } from './chat.service';
import {
  GuestListDto,
  GuestSendDto,
  GuestTokenDto,
  StartGuestChatDto,
} from './chat.request.dto';

// 로그인 전 방문자 문의. 인증 대신 첫 메시지 때 발급한 비밀 토큰으로 대화를 찾는다.
// 토큰은 접근 로그에 남지 않도록 전부 POST 본문으로 받는다.
@Controller('chat/guest')
export class ChatGuestController {
  constructor(private readonly chatService: ChatService) {}

  @Post('start')
  start(@Body() dto: StartGuestChatDto) {
    return this.chatService.startGuest(dto.email, dto.body);
  }

  @Post('list')
  @HttpCode(200)
  async list(@Body() dto: GuestListDto) {
    const { guestKey, email } = await this.chatService.guestRef(dto.token);
    const result = await this.chatService.list({ guestKey }, dto.after);
    return { ...result, email };
  }

  @Post('unread')
  @HttpCode(200)
  async unread(@Body() dto: GuestTokenDto) {
    const { guestKey } = await this.chatService.guestRef(dto.token);
    return { unread: await this.chatService.unreadForUser({ guestKey }) };
  }

  @Post('send')
  send(@Body() dto: GuestSendDto) {
    return this.chatService.sendFromGuest(dto.token, dto.body);
  }

  @Post('read')
  @HttpCode(200)
  async read(@Body() dto: GuestTokenDto) {
    const { guestKey } = await this.chatService.guestRef(dto.token);
    return this.chatService.markReadByUser({ guestKey });
  }
}
