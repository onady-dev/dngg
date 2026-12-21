import { BillingCycle, GRACE_DAYS } from './subscription.constants';

// from을 변경하지 않고 새 Date를 반환한다.
export function addBillingPeriod(from: Date, cycle: BillingCycle): Date {
  const next = new Date(from.getTime());
  if (cycle === 'yearly') {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next;
}

// 갱신 실패 유예 종료 시점 = periodEnd + graceDays
export function computeGraceEnd(periodEnd: Date, graceDays = GRACE_DAYS): Date {
  const end = new Date(periodEnd.getTime());
  end.setUTCDate(end.getUTCDate() + graceDays);
  return end;
}

// addBillingPeriod의 역. 결제 1건이 덮는 기간의 시작을 구할 때 쓴다.
export function subtractBillingPeriod(from: Date, cycle: BillingCycle): Date {
  const prev = new Date(from.getTime());
  if (cycle === 'yearly') {
    prev.setUTCFullYear(prev.getUTCFullYear() - 1);
  } else {
    prev.setUTCMonth(prev.getUTCMonth() - 1);
  }
  return prev;
}
