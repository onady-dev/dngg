import { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

// 무료 플랜의 조회 하한(PlanService가 만든 'YYYY-MM-DD', 당일 포함)을 쿼리에 건다.
// since가 없으면(pro) 쿼리를 바꾸지 않는다 — 기존 쿼리와 동일해야 한다.
// column 기본값은 경기 날짜(game.date). 일자 박스스코어는 기존 기준인
// CAST(log."createdAt" AS DATE)를 넘긴다.
export function applySince<T extends ObjectLiteral>(
  query: SelectQueryBuilder<T>,
  since?: string | null,
  column = 'game.date',
): SelectQueryBuilder<T> {
  if (since) {
    query.andWhere(`${column} >= :since`, { since });
  }
  return query;
}
