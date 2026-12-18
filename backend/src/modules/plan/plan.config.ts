import { readEnvNumber } from '../subscription/subscription.config';

const DEFAULT_FREE_WINDOW_DAYS = 30;

// 무료 그룹이 볼 수 있는 최근 기간(일). 서버 .env FREE_WINDOW_DAYS로 재배포 없이 조정한다.
// 1 미만·비정상 값은 기본값으로 폴백 — 0이면 무료 그룹이 아무것도 못 보게 되므로 막는다.
export function getFreeWindowDays(): number {
  const days = Math.floor(
    readEnvNumber('FREE_WINDOW_DAYS', DEFAULT_FREE_WINDOW_DAYS),
  );
  return days >= 1 ? days : DEFAULT_FREE_WINDOW_DAYS;
}
