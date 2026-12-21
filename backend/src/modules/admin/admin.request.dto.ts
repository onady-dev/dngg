import {
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ADMIN_COMP_DAYS_OPTIONS } from '../plan/plan.constants';

// 신청 없이 들어온 입금 직접 등록
export class ManualTransferRequestDto {
  @IsInt()
  @Min(1)
  groupId: number;

  @IsNotEmpty()
  @IsIn(['monthly', 'yearly'])
  billingCycle: 'monthly' | 'yearly';

  // 비우면 현재 가격. 할인·협의 금액이면 직접 적는다.
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10_000_000)
  amount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  note?: string;
}

// 환불 기록 (실제 송금은 운영자가 먼저 한다)
export class RefundTransferRequestDto {
  @IsInt()
  @Min(1)
  amount: number;

  // deduct: 환불 비율만큼 기간 차감, now: 프로 즉시 종료, keep: 기간 유지
  @IsIn(['deduct', 'now', 'keep'])
  mode: 'deduct' | 'now' | 'keep';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  note?: string;
}

// 프로 만료일 직접 지정
export class SetProPeriodRequestDto {
  @IsDateString()
  periodEnd: string;
}

export class RejectTransferRequestDto {
  // 반려 사유 (예: 입금 확인 안 됨, 중복 신청)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  note?: string;
}

export class GrantCompRequestDto {
  // 30 | 90 | 365일, null이면 무기한
  @IsOptional()
  @IsIn(ADMIN_COMP_DAYS_OPTIONS as unknown as number[])
  days?: number | null;

  // 부여 사유 (예: 레퍼럴 보상, 자체 팀)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  note?: string;
}
