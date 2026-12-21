import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Group } from './Group.entity';
import { BillingCycle } from '../modules/subscription/subscription.constants';

export type TransferRequestStatus =
  | 'pending'
  | 'confirmed'
  | 'canceled'
  | 'refunded';

// 계좌이체 구독 입금 신청. 사용자가 신청하면 pending, 관리자가 통장 입금을 확인하면
// confirmed(같은 트랜잭션에서 transfer 구독 기간 부여 + Payment 기록),
// 사용자 취소·관리자 반려는 canceled, 확인 후 돈을 돌려주면 refunded(부분 환불 포함).
@Entity()
// 그룹당 확인 대기 신청은 최대 1개 — 입금자 코드로 입금을 매칭하므로 여러 건이면 헷갈린다.
@Index('uq_pending_transfer_per_group', ['group'], {
  unique: true,
  where: `status = 'pending'`,
})
export class TransferRequest {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Group)
  group: Group;

  // 신청한 사용자 (그룹 계정 공유 구조라 참고용)
  @Column('int', { nullable: true })
  requestedBy: number | null;

  @Column('varchar')
  billingCycle: BillingCycle;

  // 신청 시점의 서버 가격 — 이후 가격이 바뀌어도 신청 금액은 고정
  @Column('int')
  amount: number;

  @Column('varchar', { default: 'pending' })
  status: TransferRequestStatus;

  @Column('timestamp', { nullable: true })
  confirmedAt: Date | null;

  @Column('int', { nullable: true })
  confirmedBy: number | null;

  // 확인으로 부여된 이용 기간 끝 (영수증·내역 표시용)
  @Column('timestamp', { nullable: true })
  periodEnd: Date | null;

  // 환불한 금액(부분 환불이면 amount보다 작다)과 시각
  @Column('int', { nullable: true })
  refundAmount: number | null;

  @Column('timestamp', { nullable: true })
  refundedAt: Date | null;

  // 관리자가 신청 없이 직접 등록한 입금(카톡으로 연락 온 경우 등)
  @Column('boolean', { default: false })
  manual: boolean;

  // 반려·환불 사유 등 관리자 메모
  @Column('varchar', { length: 100, nullable: true })
  note: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
