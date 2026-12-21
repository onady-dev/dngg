import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
} from 'class-validator';
import { CHAT_MAX_LENGTH } from './chat.service';

export class SendChatMessageDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(CHAT_MAX_LENGTH)
  body: string;
}

export class StartGuestChatDto {
  @IsEmail({}, { message: '답변 받을 이메일을 정확히 입력해 주세요.' })
  @MaxLength(254)
  email: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(CHAT_MAX_LENGTH)
  body: string;
}

// 방문자 대화 토큰. URL에 실으면 접근 로그에 남으므로 항상 본문으로 받는다.
export class GuestTokenDto {
  @IsString()
  @Length(16, 64)
  token: string;
}

export class GuestListDto extends GuestTokenDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  after?: number;
}

export class GuestSendDto extends GuestTokenDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(CHAT_MAX_LENGTH)
  body: string;
}
