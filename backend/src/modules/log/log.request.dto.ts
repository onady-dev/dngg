import { Type } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Matches } from 'class-validator';

export class PostLogRequestDto {
  @IsNotEmpty()
  @IsNumber()
  groupId: number;
  @IsNotEmpty()
  @IsNumber()
  gameId: number;
  @IsNotEmpty()
  @IsNumber()
  playerId: number;
  @IsNotEmpty()
  @IsNumber()
  logitemId: number;
}

// 기록 화면에서 이미 입력한 기록의 선수·항목을 고친다. 바꿀 값만 보낸다.
export class PatchLogRequestDto {
  @IsOptional()
  @IsNumber()
  playerId?: number;
  @IsOptional()
  @IsNumber()
  logitemId?: number;
}

export class GetLogByDailyRequestDto {
  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date는 YYYY-MM-DD 형식이어야 합니다.',
  })
  date: string;

  @Type(() => Number)
  @IsNotEmpty()
  @IsNumber()
  groupId: number;
}

export class GetDailyDatesRequestDto {
  @Type(() => Number)
  @IsNotEmpty()
  @IsNumber()
  groupId: number;
}

export class GetRankingsRequestDto {
  @Type(() => Number)
  @IsNotEmpty()
  @IsNumber()
  groupId: number;

  // 생략하면 전체(시즌 미지정 경기 포함)를 집계한다.
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  seasonId?: number;
}
