import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ADMIN_COMP_DAYS_OPTIONS } from '../plan/plan.constants';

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
