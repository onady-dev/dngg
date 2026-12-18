# 수익구조(프로 경계) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 누적 경기 수 한도(402 게이트)를 없애고, "숫자·순위는 유료 / 그림·카드는 무료 + 무료는 최근 30일" 경계를 서버 응답 단계에서 적용한다. 창립 그룹 3개월·신규 그룹 30일 무료 프로를 결제 없는 구독 행으로 부여한다.

**Architecture:** 판정의 단일 진입점은 `PlanService.getGroupPlan(groupId)` — **보는 대상 그룹**의 구독으로 `tier: 'pro' | 'free'`와 `since: Date | null`(무료 창 시작)을 돌려준다. 유료화 미시작이면 모든 그룹이 `pro`(현재 사용자 경험 유지). 저장소 쿼리는 `since`를 선택 인자로 받아 **경기 날짜(`game.date`)** 기준으로 자르고(일자 박스스코어는 기존 기준인 `log.createdAt`), 서비스는 free일 때 유료 필드를 `null`로 비우고 `locked: true`를 싣는다. 응답 필드는 **추가·nullable화만** 하고 삭제하지 않는다 — 구버전 프론트가 깨지지 않게 해 배포 스큐를 막는다.

**Tech Stack:** NestJS 11 + TypeORM + PostgreSQL 15 / Next.js 14 App Router + styled-components + TanStack Query

원본 설계: `docs/superpowers/specs/2026-12-18-monetization-model-design.md`

## Global Constraints

- 패키지 매니저는 **pnpm**. 명령은 반드시 `backend/` 또는 `frontend/` 디렉토리 안에서 실행한다.
- **커밋 메시지의 제목·본문은 한글로 작성한다.** conventional 타입 접두어(`feat:`, `fix:`, `test:`)는 영문 그대로 쓴다.
- **`main`에 푸시하면 운영에 자동 배포된다.** 이 계획의 어떤 태스크도 푸시하지 않는다. 커밋만 한다. 배포는 Task 15의 순서를 따른다.
- **`synchronize: true`** — 엔티티 변경은 백엔드 재시작 즉시 운영 DB에 반영된다. 이 계획의 스키마 변경은 **`Subscription.kind` 컬럼 추가(기본값 있음)와 `Subscription.reminderSentAt` 추가(nullable)** 두 개뿐이다. **`Group.freeGamesUsed`는 지우지 않는다**(drop되면 되돌릴 수 없다 — 남겨도 무해).
- **FK 제약을 만들지 않는다.** Log/InGamePlayer의 `player` relation은 null일 수 있다 — null-safe 유지.
- 전역 `ValidationPipe`가 `whitelist` + `forbidNonWhitelisted`다. DTO에 없는 필드는 400.
- **응답 필드를 삭제하지 않는다.** 유료 필드는 `null`로 비우고 `locked: true`를 추가한다. 숫자 필드를 nullable로 바꾸면 프론트 타입도 같이 고친다.
- **백엔드 `pnpm lint` 금지**(`eslint --fix`가 저장소 전체 수정). 확인은 `npx eslint --no-fix <파일>`.
- **프론트 `pnpm lint` / `npx next lint` 금지**(대화형 프롬프트로 터미널 정지). 프론트 검증은 `pnpm build`.
- 프론트엔드 테스트 프레임워크를 새로 도입하지 않는다. 백엔드 테스트는 jest 목(기존 `*.spec.ts` 패턴).

## File Structure

**백엔드 (신규)**

| 파일 | 책임 |
|---|---|
| `backend/src/modules/plan/plan.module.ts` | `PlanService` 제공·export (log·player·group·subscription 모듈이 import) |
| `backend/src/modules/plan/plan.service.ts` | `getGroupPlan(groupId) → { tier, since, windowDays }` |
| `backend/src/modules/plan/plan.config.ts` | `getFreeWindowDays()` — `FREE_WINDOW_DAYS` env(기본 30), `readEnvNumber` 규칙 재사용 |
| `backend/src/modules/plan/plan.service.spec.ts` | 미시작=pro / paid·comp active=pro / 없음=free+since |
| `backend/src/modules/subscription/comp-reminder.cron.ts` | comp 만료 14일 전 리마인드 메일 1회 발송 |

**백엔드 (수정)**

| 파일 | 변경 |
|---|---|
| `entities/Subscription.entity.ts` | `kind: 'paid' \| 'comp'`(default `'paid'`), `reminderSentAt: Date \| null` |
| `modules/subscription/subscription.service.ts` | `resume`가 comp 거부, `subscribe`가 active comp를 종료 후 paid 생성, `grantComp(groupId, days)` 추가, `getStatus`에 `tier`·`kind`·`windowDays` 추가 |
| `modules/game/game.service.ts` | 경기 생성 402 게이트·`freeGamesUsed` 증가 제거 |
| `modules/admin/admin.service.ts` | `startMonetization`: backfill 제거 → 활성 구독 없는 기존 그룹 전원에 comp 90일 부여(같은 트랜잭션) |
| `modules/group/group.service.ts` | `createGroup`: 유료화 시작 후면 comp 30일 부여 |
| `repository/rankings.repository.ts` | 4개 집계에 `since?` (`game.date >= :since`) |
| `repository/log.repository.ts` | `findByPlayerId`·`findByGroupId`에 `since?`(game.date), `findDailyDates`·`findByDaily`·`findDailyLogsWithGame`에 `since?`(log.createdAt) |
| `repository/team-impact.repository.ts` | `findFinishedGames`·`findGroupFinishedParticipants`에 `since?` |
| `repository/ability.repository.ts` | 두 집계에 `since?` (프론트 미사용이지만 우회 차단) |
| `modules/log/log.service.ts` | `getRankings`: free면 `since` 적용·`seasonId` 무시·`rankings: []` + `leaders` + `locked`. 플레이어/그룹/일자 로그에 `since` |
| `modules/log/rankings.types.ts` | `RankingsResponse`에 `leaders`, `locked` 추가 |
| `modules/player/player.service.ts` | free면 `since` 적용 + 마스킹(아래 Task 8) |
| `modules/player/contribution.types.ts`, `team-impact.types.ts` | `locked?: boolean`, 마스킹 대상 필드 nullable |
| `docker-compose.yaml` | backend `environment`에 `FREE_WINDOW_DAYS` 전달 |

**프론트엔드 (신규)**

| 파일 | 책임 |
|---|---|
| `frontend/src/app/components/ProLock.tsx` | 블러 래퍼 + "프로" 배지 + 결제 CTA(`/subscription`). 자식으로 **샘플 데이터** 렌더 |
| `frontend/src/lib/planSamples.ts` | 블러 미리보기용 고정 샘플 (실데이터 아님) |
| `frontend/src/app/components/CompBanner.tsx` | comp 만료 14일 이내 배너 |

**프론트엔드 (수정)**

| 파일 | 변경 |
|---|---|
| `app/rankings/page.tsx`, `rankings/components/RankingLeaders.tsx` | `locked`면 서버 `leaders`로 리더 표시 + 순위표 자리에 `ProLock` |
| `app/player/[id]/ContributionCard.tsx` | `ovr`/`rank` null+locked면 숫자 자리 잠금, 레이더는 표시 |
| `app/player/[id]/SeasonReportCard.tsx`, `ChemistryCard.tsx` | locked면 `ProLock` |
| `app/player/[id]/PlayerDetailClient.tsx` | headline/summary가 null 필드에 안전하도록 |
| `app/player/[id]/opengraph-image.tsx` | 레이더 표시 조건을 `ovr/rank` 대신 `axes.length >= 3`로 |
| `app/components/SeasonSelector.tsx` | free면 시즌 선택 잠금("최근 30일" 고정 표시) |
| `app/daily/page.tsx` | 날짜 목록 하단 "30일 이전 기록은 프로" 안내 |
| `app/subscription/page.tsx`, `settings/page.tsx`, `games/page.tsx` | 무료 경기 카운터 UI 제거, tier·comp 만료일·1인당 가격 표시 |
| `app/layout.tsx` 또는 `Header.tsx` | `CompBanner` 마운트 |

---

## Phase A — 판정 기반 (백엔드)

### Task 1: `Subscription.kind` + comp 구멍 막기

- [ ] `Subscription`에 `@Column('varchar', { default: 'paid' }) kind: 'paid' | 'comp'` 와 `@Column('timestamp', { nullable: true }) reminderSentAt: Date | null` 추가. 기존 행은 default로 `paid`가 된다.
- [ ] `resume`: active가 `kind === 'comp'`면 `BadRequestException('무료 프로 기간은 재활성화할 수 없습니다. 구독을 시작해 주세요.')`. **이걸 막지 않으면 만료일에 크론이 billingKey 없이 결제를 시도한다.**
- [ ] `cancel`: comp는 이미 `cancelAtPeriodEnd=true`라 no-op이지만 그대로 둔다.
- [ ] `subscribe`: 선체크를 `kind: 'paid'` active만 Conflict로 바꾸고, 결제 성공 트랜잭션 **안에서** active comp를 `status='canceled'`로 바꾼 뒤 paid 행을 insert한다. 순서가 반대면 `uq_active_subscription_per_group`에 걸린다. 결제 실패 시 comp는 그대로 남아야 한다(트랜잭션 밖에서 미리 종료하지 말 것).
  - 남은 comp 기간은 **반영하지 않는다** — paid 첫 주기는 결제 시점부터. (단순함 우선. 만료 전 결제 유도는 Task 14의 연간 할인 문구로 한다)
- [ ] `grantComp(groupId, days, manager?)`: active 구독이 없을 때만 `{kind:'comp', status:'active', billingCycle:'monthly', currentPeriodStart: now, currentPeriodEnd: now+days, cancelAtPeriodEnd: true, billingKey: null}` insert. 이미 있으면 skip(에러 아님).
- [ ] 테스트(`subscription.service.spec.ts` 또는 신규 spec):
  - comp resume → 400, paid resume → 기존 동작
  - comp active 상태에서 subscribe 성공 → comp canceled + paid active 1개
  - comp active 상태에서 결제 실패 → comp 유지, paid 없음
  - `renewDueSubscriptions`가 만료 comp를 결제 없이 canceled 처리(토스 목 호출 0회)
- [ ] 커밋: `feat: 결제 없는 무료 프로 구독(comp) 종류 추가`

### Task 2: `PlanService`

- [ ] `plan.config.ts`: `getFreeWindowDays()` — `subscription.config.ts`의 `readEnvNumber`를 export해 재사용(복붙 금지). 기본 30, 1 미만이면 30으로 폴백.
- [ ] `getGroupPlan(groupId)`:
  1. `AppSetting(monetizationStartedAt)` 없음 → `{ tier:'pro', since:null, windowDays }`
  2. active(`ACTIVE_STATUSES`) 구독(paid·comp 무관) 있음 → pro
  3. 그 외 → `{ tier:'free', since: startOfDay(now - windowDays) (KST 아님, 서버 UTC 기준 — game.date가 date 타입이라 날짜 문자열 비교로 충분), windowDays }`
- [ ] 같은 요청에서 여러 번 불려도 쿼리 2회 수준이라 캐시는 두지 않는다(풀 병목 주의: 쿼리를 `Promise.all`로 병렬화하지 말고 순차 — 미시작이면 1회로 끝).
- [ ] spec: 위 3분기 + `FREE_WINDOW_DAYS` 빈 문자열/`abc`/`0` 폴백.
- [ ] 커밋: `feat: 그룹 플랜 판정 서비스 추가`

### Task 3: 경기 수 게이트 제거 + 유료화 시작 시 창립 comp 부여

- [ ] `game.service.ts` 340~370 부근 `monetizationStarted` 블록 전체 제거(관리자 우회 포함). `getFreeGameLimit` import 정리. `game.service.gating.spec.ts`는 "유료화 시작 후에도 경기 생성이 막히지 않는다" 테스트로 교체.
- [ ] `startMonetization`: backfill `UPDATE` 삭제. 같은 트랜잭션에서 **삭제되지 않은 그룹 중 active 구독이 없는 그룹 전원**에 `grantComp(id, 90, manager)`. AppSetting insert 실패(23505) 시 comp도 롤백되는지 테스트.
- [ ] `getStatus`: `freeGamesUsed`/`freeGameLimit`/`remainingFreeGames`는 **필드를 남기되** 각각 `0`/`null`/`null`로(구버전 프론트 호환). `tier`, `kind`, `windowDays` 추가.
- [ ] `subscription.config.ts`의 `getFreeGameLimit`은 다른 사용처가 없으면 제거, `FREE_GAME_LIMIT` env는 compose에서도 제거.
- [ ] 커밋: `feat: 경기 수 무료 한도를 없애고 유료화 시작 시 기존 그룹에 3개월 무료 프로 부여`

### Task 4: 신규 그룹 30일 체험

- [ ] `group.service.ts` `createGroup`: 그룹 생성 후 유료화 시작 상태면 `grantComp(created.id, 30)`. 생성과 같은 트랜잭션이 아니어도 된다 — 실패 시 로그만 남기고 가입은 성공시킨다(체험 누락은 관리자가 복구 가능, 가입 실패는 복구 불가).
- [ ] spec: 미시작이면 comp 없음 / 시작 후면 30일 comp.
- [ ] 커밋: `feat: 유료화 이후 가입 그룹에 30일 프로 체험 부여`

## Phase B — 데이터 컷·마스킹 (백엔드)

### Task 5: 저장소에 `since` 인자

- [ ] 위 File Structure의 저장소 메서드에 마지막 선택 인자 `since?: Date | null` 추가. `null/undefined`면 기존 쿼리와 **바이트 단위로 동일**해야 한다(기존 spec 그대로 통과).
- [ ] 경기 기반 쿼리: `game.date >= :since` (date 컬럼, `toISOString().slice(0,10)`로 바인딩).
- [ ] 일자 쿼리: 기존 기준 유지 — `CAST(log."createdAt" AS DATE) >= :since`. `findByDaily(date)`는 `date < since`면 쿼리하지 않고 `[]`.
- [ ] spec: 각 메서드에 since 있을 때 조건 포함 / 없을 때 미포함.
- [ ] 커밋: `feat: 통계 조회 저장소에 무료 기간 하한 인자 추가`

### Task 6: 랭킹 — 리더만 무료

- [ ] `RankingsResponse`에 `leaders: { category: string; label: string; top: { playerId: number; name: string; value: number }[] }[]`, `locked: boolean` 추가.
- [ ] 리더 산출은 **서버 `computeRankings` 결과에서** 한다 — 프론트 `RankingLeaders`가 지금 어떤 카테고리·정렬로 리더를 뽑는지 먼저 읽고 **같은 규칙을 서버로 옮긴다**(규칙이 두 곳에 갈라지면 pro/free 리더가 달라진다). pro 응답에도 `leaders`를 채워 프론트가 한 경로만 쓰게 한다.
- [ ] free: `seasonId` 무시, `since` 적용, `rankings: []`, `leaders`는 카테고리별 top 3, `locked: true`.
- [ ] spec: free면 seasonId를 넘겨도 저장소에 seasonId 없이·since 있게 호출 / rankings 빈 배열 / 카테고리당 3명 이하.
- [ ] 커밋: `feat: 무료 그룹 랭킹은 최근 30일 부문별 상위 3명만 제공`

### Task 7: 원본 로그·일자 API

- [ ] `getLogByPlayerId`, `getLogByGroupId`, `getLogByDaily`, `getDailyDates`, `getDailyGames`: 대상 그룹 플랜을 구해 `since` 전달. 대상 그룹은 playerId → `player.groupId`(소프트 삭제 포함 조회), 그 외는 `groupId` 파라미터.
- [ ] free + `seasonId` 지정 → seasonId 무시.
- [ ] `/log/game/:id`, `/game` 목록은 **건드리지 않는다**(설계 2.5 — 경기 상세는 기간 무제한).
- [ ] 커밋: `feat: 무료 그룹의 선수·일자 로그 조회를 최근 30일로 제한`

### Task 8: 선수 리포트 마스킹

| 엔드포인트 | free 응답 |
|---|---|
| `/player/:id/contribution` | `since` 적용. `axes` **유지**(레이더 무료). `ovr`, `rank` → `null`. `locked: true` |
| `/player/:id/team-impact` | `since` 적용. `contributions`(팀 내 비중 공유 카드)·`games`(최근 경기) **유지**. 시즌 성적표용(`record`, `matchPoints*`, `winRate`, `streak`, `avgTeamScore`, `avgOpponentScore`, `avgMargin`, `clutch` 등)과 `bestTeammates` → `null`. `locked: true` |
| `/player/:id/ability` | `since` 적용만(필드 유지) |

- [ ] 구현 전 `SeasonReportCard`·`ChemistryCard`·`PlayerDetailClient`(`buildHeadline`/`buildSummary`)·`opengraph-image.tsx`가 읽는 team-impact/contribution 필드를 전부 목록화하고, 위 표를 **"무료 카드가 읽는 필드 = 유지"** 기준으로 확정한다. 표와 다르면 표를 고친다.
- [ ] 마스킹은 `compute*` 이후 별도 순수 함수 `maskContribution(x)`, `maskTeamImpact(x)`로 — spec으로 필드 단위 검증.
- [ ] 커밋: `feat: 무료 그룹 선수 리포트에서 누적 수치·순위·케미 숨김`

## Phase C — 프론트엔드

### Task 9: `ProLock` + 샘플 데이터

- [ ] `ProLock({ title, children })`: children을 `filter: blur(6px); pointer-events: none; user-select: none` 래퍼에 넣고 위에 "프로" 배지 + "프로로 전체 기록 보기" 버튼(`/subscription`). 스타일은 같은 위치 `styles/` 모듈 규칙을 따른다.
- [ ] children에는 **`planSamples.ts`의 고정 샘플**만 넘긴다(서버가 유료 필드를 안 주므로 실데이터는 없다).
- [ ] GA: CTA 클릭 시 `pro_lock_click`(위치 파라미터) 이벤트 — 검증 지표(어느 잠금이 결제 동기인지).
- [ ] 커밋: `feat: 프로 잠금 미리보기 컴포넌트 추가`

### Task 10: 랭킹·선수 리포트·시즌 선택

- [ ] 랭킹: 리더는 서버 `leaders`로 렌더(pro/free 공통). `locked`면 순위표 자리에 `ProLock`. **`leaders`가 없는 구버전 백엔드 응답이면 기존 클라이언트 계산으로 폴백**(배포 순서 안전장치).
- [ ] `ContributionCard`: `ovr`/`rank`가 null이고 `locked`면 숫자 자리에 잠금 배지, 레이더는 그대로.
- [ ] `SeasonReportCard`, `ChemistryCard`: `locked`면 `ProLock` + 샘플.
- [ ] `PlayerDetailClient` headline/summary: null 필드 안전 처리.
- [ ] `opengraph-image.tsx`: 레이더 조건을 `axes.length >= 3`로(현재 `ovr`/`rank` 필수라 free 그룹 OG에서 레이더가 사라진다).
- [ ] `SeasonSelector`: `/subscription/status`의 `tier === 'free'`면 비활성 + "최근 30일" 표시. **단, 보고 있는 그룹이 내 그룹이 아닐 때**(로그아웃 방문·타 그룹 랭킹)는 status API가 내 그룹 기준이므로 쓸 수 없다 → 각 응답의 `locked`로 판단한다. 판정 근거를 응답 `locked`로 통일하는 편이 안전하다.
- [ ] `pnpm build` 통과.
- [ ] 커밋: `feat: 랭킹·선수 리포트에 프로 잠금 표시`

### Task 11: 일자·구독 화면

- [ ] `/daily`: 날짜 목록이 서버에서 이미 잘려 오므로 목록 끝에 "30일 이전 기록은 프로에서 볼 수 있어요" 안내만.
- [ ] `/subscription`, `/settings`, `/games`: 무료 경기 카운터·402 관련 UI 제거(`games/page.tsx:544` 주변). tier 표시, comp면 "무료 프로 ~YYYY.MM.DD", 가격 옆 "15명 기준 1인당 월 660원"(9,900/15 반올림, 연은 99,000/12/15).
- [ ] 프론트 axios 인터셉터의 `SUBSCRIPTION_REQUIRED` 402 처리는 **남겨 둔다**(구버전 백엔드 대비, 무해).
- [ ] 커밋: `feat: 구독 화면을 기간 기반 플랜 표시로 교체`

## Phase D — 커뮤니케이션·운영

### Task 12: comp 만료 배너

- [ ] `CompBanner`: `/subscription/status`가 `kind === 'comp'`이고 `currentPeriodEnd`까지 14일 이하이면 상단 배너 "무료 프로가 M월 D일에 끝나요 — 연간 결제 시 2개월 무료" + `/subscription` 링크. 닫으면 `localStorage`로 당일 숨김. 로그인 상태에서만.
- [ ] `useMounted`로 hydration 보호.
- [ ] 커밋: `feat: 무료 프로 만료 임박 배너 추가`

### Task 13: comp 만료 리마인드 메일

- [ ] `comp-reminder.cron.ts`: 매일 1회, `kind='comp' AND status IN active AND currentPeriodEnd <= now+14d AND reminderSentAt IS NULL` → 그룹 소유 사용자 이메일로 발송 후 `reminderSentAt=now`. 발송 실패 시 `reminderSentAt` 미기록(다음날 재시도).
- [ ] `MailService` 재사용(`MAIL_FROM` 없으면 콘솔 폴백 — dev 동작 확인용).
- [ ] 레거시 아이디(이메일 없음) 그룹은 skip + 로그.
- [ ] spec: 대상 선정 조건, 중복 발송 방지.
- [ ] 커밋: `feat: 무료 프로 만료 2주 전 리마인드 메일`

### Task 14: 유료화 시작 공지 문구

- [ ] 관리자 "유료화 시작" 버튼 확인 모달 문구 갱신: "기존 그룹 전원에게 90일 무료 프로가 부여되고, 이후 무료 그룹은 최근 30일·기본 기능만 보입니다. 되돌릴 수 없습니다."
- [ ] 시작 공지 메일(기존 그룹 대상)은 **이 계획에서 자동화하지 않는다** — 그룹 수가 적어 수동 발송(문안은 `docs/marketing/`에 추가). 활성 그룹은 1:1 연락이 원칙(마케팅 설계 4.1).
- [ ] 커밋: `docs: 유료화 시작 공지 문안 추가`

### Task 15: 배포 순서·스모크

- [ ] `docker-compose.yaml` backend `environment`에 `FREE_WINDOW_DAYS: ${FREE_WINDOW_DAYS:-30}` 추가. (go-live 계획서 3.1 — compose가 env를 안 넘기면 `.env`를 바꿔도 컨테이너에 안 들어간다)
- [ ] **배포 순서: 백엔드 먼저.** 응답 변경은 전부 추가·nullable화라 구버전 프론트 + 신 백엔드 조합이 안전하다. 반대(신 프론트 + 구 백엔드)도 Task 10의 `leaders` 폴백으로 동작해야 한다 — 로컬에서 두 조합 모두 확인.
- [ ] 유료화 **미시작 상태로 배포**한다. 미시작이면 전원 pro라 사용자 체감 변화는 구독 화면 문구뿐이다. 시작 버튼은 설계 2.1의 활성화 기준 달성 + 토스 go-live 완료 후 누른다.
- [ ] 스모크(배포 후, CI 헬스체크는 기존 라우트만 본다):
  - [ ] 미시작: `/log/rankings` 응답 `locked:false`, `rankings` 비어 있지 않음, `leaders` 존재
  - [ ] 로컬 DB에서 시작 버튼 → 모든 기존 그룹에 comp 90일 행 1개씩, 경기 생성 정상
  - [ ] 로컬에서 comp 행을 지워 free 만들기 → 랭킹 리더만, 선수 리포트 ovr/rank null, 레이더 표시, 30일 이전 일자 안 보임, 경기 상세는 오래된 것도 보임
  - [ ] free 그룹 선수 공유 링크를 로그아웃 상태로 열어 OG 이미지에 레이더 표시
  - [ ] comp resume 400, comp 상태에서 테스트 키 결제 → paid로 교체
- [ ] 이 문서와 CLAUDE.md의 "백엔드 아키텍처"에 플랜 판정(대상 그룹 기준·30일·comp) 한 단락 추가.

## 범위 밖

- 토스 실결제 활성화 — `docs/superpowers/specs/2026-07-21-subscription-go-live-design.md` Phase 1~5가 별도로 진행.
- 시즌 결산 패키지(신규 유료 기능) — 경계 적용 후 별도 설계.
- 경기 상세 반복 호출 우회 차단.
- `Group.freeGamesUsed` 컬럼 제거.
