// 유료화 시작 시점의 기존 그룹(창립 그룹)에 주는 무료 프로 기간
export const FOUNDING_COMP_DAYS = 90;
// 유료화 이후 신규 가입 그룹의 프로 체험 기간
export const TRIAL_COMP_DAYS = 30;
// 관리자가 고를 수 있는 무료 프로 기간(일). null = 무기한.
export const ADMIN_COMP_DAYS_OPTIONS = [30, 90, 365] as const;
// 무기한 comp의 만료일. 갱신 크론·리마인드에 걸리지 않도록 아주 먼 미래로 둔다(스키마 변경 없음).
export const PERMANENT_COMP_END = new Date('2099-12-31T00:00:00.000Z');
