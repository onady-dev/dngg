import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { CHAT_MAX_LENGTH } from './chat.service';

export class SendChatMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(CHAT_MAX_LENGTH)
  body: string;
}
