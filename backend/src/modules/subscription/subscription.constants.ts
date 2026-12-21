export type BillingCycle = 'monthly' | 'yearly';

// paid = 토스 카드 자동결제, comp = 결제 없는 무료 프로(창립·체험·관리자 부여),
// transfer = 계좌이체 입금을 관리자가 확인해 연 기간제 프로(자동결제 없음).
export type SubscriptionKind = 'paid' | 'comp' | 'transfer';

// 빌링키 없이 기간만 있는 구독 — 만료 시 결제 없이 종료되고 resume할 수 없다.
export const NON_BILLING_KINDS: SubscriptionKind[] = ['comp', 'transfer'];

export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'expired';

// 프리미엄이 유지되는(무제한 통과) 상태
export const ACTIVE_STATUSES: SubscriptionStatus[] = ['active', 'past_due'];

// 갱신 결제 실패 후 유예 일수
export const GRACE_DAYS = 3;

// 402 응답에 실어 보내는 에러 코드 (프론트 인터셉터가 이 값을 감지)
export const SUBSCRIPTION_REQUIRED_CODE = 'SUBSCRIPTION_REQUIRED';
