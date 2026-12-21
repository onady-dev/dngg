# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 프로젝트 개요

DNGG (dn.gg) — 스포츠 경기 기록/랭킹 앱. 이 저장소에는 두 개의 앱과 루트의 배포 설정이 함께 있다:

- `frontend/` — Next.js 14 App Router + styled-components + Zustand + TanStack Query (개발 포트 **3011**, 운영 컨테이너 포트 **3000**)
- `backend/` — NestJS 11 + TypeORM + PostgreSQL 15 (포트 **3010**)
- 루트 — docker-compose 파일, PM2 설정(`ecosystem.config.cjs`), EC2 시작/중지 스크립트, Postgres 데이터 디렉토리(`pg-data/`, 절대 건드리지 말 것)

루트의 `PROJECT_CONTEXT.md`에 상세한 운영 이력(FK 제거, mixed-content 디버깅, 배포 주의사항)이 있다 — 배포나 Player/Log 데이터 모델을 수정하기 전에 반드시 읽을 것.

## 명령어

패키지 매니저는 **pnpm**. 각 앱에 별도의 `package.json`이 있으므로 `frontend/` 또는 `backend/` 디렉토리 안에서 명령을 실행한다.

### 백엔드 (`backend/`)

```bash
pnpm dev                 # nest start --watch, NODE_ENV=dev (.env.dev 로드)
pnpm build               # NODE_ENV=prod nest build
pnpm lint                # eslint --fix
pnpm test                # jest (src/ 아래 모든 *.spec.ts)
pnpm test -- path/to/file.spec.ts   # 단일 테스트 파일 실행
pnpm test:e2e            # test/jest-e2e.json 설정으로 jest 실행
pnpm migration:run       # typeorm migration:run -d src/data-source.ts
```

### 프론트엔드 (`frontend/`)

```bash
pnpm dev                 # next dev -p 3011
pnpm build               # next build
pnpm lint                # next lint
```

### 로컬에서 전체 스택 실행

**최초 세팅 (한 번만)**

1. Docker 엔진 준비. Mac은 Docker Desktop 대안으로 Colima 권장:
   ```bash
   brew install colima docker docker-compose
   colima start                             # Linux VM + dockerd 부팅
   ```
2. 각 앱 의존성 설치. `bcrypt`·`@nestjs/core`·`@swc/core`·`unrs-resolver`의 postinstall은 `pnpm-workspace.yaml`의 `allowBuilds`로 자동 승인됨:
   ```bash
   cd backend && pnpm install
   cd ../frontend && pnpm install
   ```
3. 로컬 env 파일 준비:
   - `backend/.env.dev` — 팀 시크릿에서 받아서 배치 (`pnpm dev`가 `NODE_ENV=dev`로 로드)
   - `frontend/.env.dev`를 `frontend/.env.development`로 복사 (next dev가 자동 로드하는 이름)
   - 루트 `.env` — docker compose가 읽는 `DB_USERNAME/DB_PASSWORD/DB_DATABASE` 등
4. (선택) 운영 DB에서 로컬 Postgres로 스냅샷 복사. 로컬 컨테이너를 먼저 띄운 뒤 실행:
   ```bash
   ssh dngg 'docker exec -e PGPASSWORD=<PW> postgres pg_dump -U postgres -d dngg \
       --clean --if-exists --no-owner --no-privileges' \
   | docker exec -i -e PGPASSWORD=<PW> postgres psql -U postgres -d dngg
   ```

**매번 개발 시작할 때**

```bash
colima start                                    # Mac: docker 데몬 켜기 (재부팅 후만 필요)
docker compose up -d db                         # Postgres 컨테이너 (개발 시 가장 일반적)

# 방식 A — 터미널 2개로 실행 (권장, 로그 분리)
cd backend  && pnpm dev                         # :3010
cd frontend && pnpm dev                         # :3011

# 방식 B — 한 번에 백그라운드 실행
pm2 start ecosystem.config.cjs                  # backend + frontend watch 모드; pm2 logs로 로그 확인

# 방식 C — 전부 컨테이너로
docker compose -f docker-compose.dev.yml up
```

접속: 프론트 `http://localhost:3011`, API `http://localhost:3010`, DB `localhost:5432`.

운영 배포는 루트 `docker-compose.yaml` 기준(frontend :3000, backend :3010, db :5432)이며 이미지는 `onady/dngg-frontend` / `onady/dngg-backend`를 사용한다. `start-dngg.sh` / `stop-dngg.sh`는 EC2 인스턴스를 시작/중지한다.

### 운영 트래픽 경로 (컨테이너 포트 ≠ 공개 포트)

```
dngg.one ──DNS(Namecheap)──→ EIP 3.34.242.163 ──→ EC2 t2.micro (ap-northeast-2c)
                                                    └─ nginx (호스트, 80/443, certbot)
                                                         ├─ /      → :3000 frontend (docker)
                                                         └─ /api/  → :3010 backend  (docker)
                                                                       └─ postgres (docker, ./pg-data)
```

- **로드밸런서는 없다.** 과거 ALB가 있었으나 삭제됐다 — 스크립트나 문서에 남은 ALB 참조는 전부 무효다.
- **호스트 nginx가 유일한 진입점**이다. 설정은 `infra/nginx/nginx.conf`로 버전 관리하며, 서버의 `/etc/nginx/nginx.conf`가 실제 사용본이다. 변경은 `nginx -t` 통과 후 `systemctl reload nginx`로 적용한다(restart 아님).
- 프론트는 `NEXT_PUBLIC_API_URL=https://dngg.one/api`로 **nginx를 경유**한다. 보안 그룹에서 3010은 닫혀 있다.
- **CI 배포는 SSH 인바운드(22번)에 의존한다.** GitHub Actions 러너 IP는 매번 달라지므로 22번을 특정 IP로 좁히면 배포가 통째로 막힌다 — 이미지는 빌드되지만 서버에 반영되지 않아 조용히 구버전이 계속 돈다.
- `docker`·`nginx`는 부팅 자동 시작이 등록되어 있다. 이게 풀리면 재부팅 후 사이트가 스스로 복구되지 않는다.

운영 확장·부하 대응은 `docs/runbooks/scaling.md`, 백업·복구는 `docs/runbooks/backup-restore.md`,
매주 월요일 자동 발송되는 마케팅 지표(신규 그룹·막힌 그룹) 해석은 `docs/runbooks/marketing-metrics.md`를 본다.

## 환경 변수

- 백엔드는 `.env.${NODE_ENV}`를 로드한다 (`backend/`의 `.env.dev`, `.env.development`, `.env.prod`). 키: `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`, `PORT`, `JWT_SECRET`, `MAIL_FROM`, `AWS_REGION`. `MAIL_FROM`이 없으면 인증 메일은 실발송 대신 콘솔 로그로 대체된다(dev 폴백) — 운영에는 반드시 설정할 것. SES 자격증명은 EC2 IAM Role을 사용한다.
- 프론트엔드는 `NEXT_PUBLIC_API_URL`을 사용하며 — **빌드 시점에 값이 박힌다**. 서버에서 `.env`만 바꾸고 프론트엔드 이미지를 재빌드하지 않으면 아무 효과가 없다; 브라우저는 계속 예전 API 주소로 호출한다.
- 허용 CORS origin은 `backend/src/main.ts`에 하드코딩되어 있다 (dngg.one, localhost:3011). 새 origin은 여기에 추가한다.

## 백엔드 아키텍처

표준 NestJS 계층 구조지만, 프로젝트 고유의 특이사항이 두 가지 있다:

- **모듈 구조**: `src/modules/<feature>/`에 `*.module.ts`, `*.controller.ts`, `*.service.ts`, `*.request.dto.ts`가 있다. 엔티티는 `src/entities/`에 중앙 집중되어 있고, 커스텀 리포지토리는 `src/repository/`에 있다(서비스에 주입). 도메인: `Group` → `User`/`Player`/`Game`/`Team`; `Game`은 `InGamePlayer` 참가자를 가지며, 득점 이벤트는 `Logitem`(이벤트 유형)을 참조하는 `Log` 행으로 기록된다.
- **Player 소프트 삭제와 의도적으로 제거된 FK**: Player는 `deletedAt`을 사용하는 소프트 삭제이며 활성 명단에서는 제외하되 과거 경기/로그·상세 기록 조회에서는 `withDeleted`로 포함한다. 단 `/rankings`의 선수 목록에서는 제외한다(`player.deletedAt IS NULL`) — 팀 스코어·승패 판정에는 삭제 선수 로그를 계속 포함하므로 남은 선수의 승점은 그대로다. `Log.player`와 `InGamePlayer.player`는 기존 하드 삭제 데이터와 운영 DB 호환을 위해 `createForeignKeyConstraints: false` + `nullable: true`를 유지한다. 운영 DB에서 제거한 FK를 다시 만들지 말고, 과거에 이미 하드 삭제된 선수 때문에 `player` relation이 `null`일 가능성도 계속 null-safe하게 처리할 것.
- **`synchronize: true`**가 `app.module.ts`에 설정되어 있어 TypeORM이 부팅 시 스키마를 자동 변경한다. 알려진 리스크다 (`src/migrations/`에 마이그레이션 파일이 있으며 장기적으로는 `synchronize: false`로 전환할 계획). 주의: 엔티티 변경은 백엔드 재시작 즉시 실제 DB에 반영된다.
- **프로/무료 경계(2026-12 수익구조 개편)**: 경기 기록은 무제한 무료이고, 과금은 **조회 범위**로 한다. 판정은 `PlanService.getGroupPlan(groupId)` — **보는 사람이 아니라 보는 대상 그룹**의 구독으로 `pro`/`free`를 정한다(조회 API가 무인증이라서). 유료화 미시작(`AppSetting monetizationStartedAt` 없음)이면 전원 pro. free면 저장소 쿼리에 `since`(최근 `FREE_WINDOW_DAYS`일, 기본 30, KST)를 걸고 시즌 선택을 무시하며, 랭킹은 부문별 톱3 후보만·선수 리포트는 누적 수치를 null로 비우고 `locked: true`를 싣는다. 응답 필드는 지우지 않고 null로 둔다(배포 스큐 방지). 경기 상세(`/log/game/:id`)는 기간 제한이 없다. 무료 프로는 `Subscription.kind='comp'`(billingKey 없음·해지 예약)로 부여한다 — comp는 resume 불가, 결제 시 같은 트랜잭션에서 paid로 교체된다. 관리자는 `/admin`에서 그룹별로 comp를 직접 부여(30·90·365일·무기한=2099년 만료, 사유 기록)·회수할 수 있다 — 기존 comp는 새 기간으로 교체되고, 유료 구독 중인 그룹에는 부여할 수 없다. 카드 PG 고정비(가입비·연관리비) 때문에 당분간 결제는 **계좌이체**로 받는다 — 사용자가 입금 신청(`TransferRequest`, 입금자명 `DN0000`)하면 관리자가 `/admin`에서 통장 입금을 맞춰 보고 확인 → `Subscription.kind='transfer'`(빌링키 없음·해지 예약, 남은 기간 뒤에 이어 붙임) + `Payment(orderId=transfer_<id>)` + 확인 메일. 계좌·문의 링크는 서버 `.env`의 `TRANSFER_*`/`SUPPORT_KAKAO_URL`로만 관리하며, 셋 중 하나라도 비면 기존 토스 카드 화면으로 돌아간다. **유료화 시작 전에는 사용자에게 결제 경로를 전혀 열지 않는다** — `/subscription`은 "모두 무료" 안내만, 입금 신청 API는 거부·계좌 미노출, 만료 배너·리마인드 메일도 보내지 않는다(관리자 화면은 항상 열림). 환불은 관리자가 송금 후 `/admin`에서 기록한다(정책 제안액: 확인 후 7일 내 전액, 이후 남은 기간 비율). 설계: `docs/superpowers/specs/2026-12-18-monetization-model-design.md`.
- 전역 `ValidationPipe`가 `whitelist` + `forbidNonWhitelisted`로 동작한다 — request DTO에 선언되지 않은 프로퍼티는 거부되므로, 새 엔드포인트 필드는 반드시 DTO에 추가해야 한다.
- 전역 `HttpExceptionFilter`와 Winston 콘솔 로깅 사용 (`LoggerMiddleware`가 모든 라우트를 로깅).

## 프론트엔드 아키텍처

- App Router 페이지: `/` (경기 요약), `/games`, `/teams`, `/record/[id]` (실시간 기록), `/daily`, `/rankings`, `/player/[id]`, `/settings` (로그인/회원가입).
- **API 클라이언트**: `frontend/src/lib/axios.ts` (`@/lib/axios`)를 사용할 것 — `localStorage.token`의 JWT를 붙이고, 401을 처리한다(Authorization 헤더를 싣고 나간 요청의 401만 해당) — 로그아웃 후 토스트와 함께 `/settings`로 리다이렉트. `src/app/lib/axios.ts`는 아무 곳에서도 import하지 않는 레거시 중복 파일이다 — 여기에 import를 추가하지 말 것.
- **로그인 아이디**는 이메일 또는 그룹명이다 (`POST /user/login`의 `identifier`). 백엔드는 캐시된 구버전 번들 호환을 위해 레거시 `email` 키도 계속 받는다. 로그인 실패는 아이디 미존재·비밀번호 오류 구분 없이 401 하나로 응답하며, `/user/login`에는 아이디 기준 rate limit(5분 10회, 초과 시 429)과 스프레이 공격을 막는 사이트 전역 rate limit(5분 300회)이 함께 걸려 있다. 백엔드 CI 잡이 실패하고 프론트 잡만 성공한 채 배포되면 새 프론트가 `{identifier, password}`를 보내도 구버전 백엔드가 `@Body('email')`만 읽어 사이트 전체 로그인이 401로 막히는데 `/group/all`만 확인하는 CI 헬스체크는 green을 유지하므로, 이런 스큐가 나지 않게 백엔드를 먼저 배포하거나 `workflow_dispatch`로 동시 배포할 것.
- **인증 상태**는 이원화되어 있다: Zustand persist 스토어(`src/app/stores/useAuthStore.ts`)와 axios 인터셉터가 읽는 raw `localStorage.token`. 로그인/로그아웃 플로우를 수정할 때 둘을 동기화 상태로 유지할 것.
- 그룹 선택은 `src/app/stores/groupStore.ts`에 있고, 서버 데이터는 TanStack Query로 관리한다.
- styled-components에 SSR registry(`src/app/registry.tsx`) 사용; 스타일 파일은 같은 위치의 `styles/*.ts` 모듈에 있다. hydration에 민감한 컴포넌트는 `useMounted` 훅을 사용한다.
- **채팅 문의**: 우측 하단 플로팅 버튼(`components/ChatWidget.tsx`)으로 운영자와 채팅한다. 로그인 사용자의 대화방은 그룹당 하나(`ChatMessage.group`, 토큰의 groupId)이고, 로그인 전 방문자는 이메일+첫 메시지로 대화를 만든다 — 서버가 준 비밀 토큰은 브라우저 localStorage에만 두고 DB에는 SHA-256(`guestKey`)만 저장하며, 토큰이 접근 로그에 남지 않게 `/chat/guest/*`는 전부 POST 본문으로 받는다(IP를 믿을 수 없어 새 방문자 대화 시간당 30개·방문자 메시지 10분 100개의 사이트 전체 상한). 대화는 실시간 소켓 없이 폴링(열림 4초·닫힘 60초 배지)한다. `/record`·`/admin`에서는 숨기고 관리자 계정에는 표시하지 않는다 — 관리자는 `/admin`의 채팅 문의 카드에서 답한다. 새 문의는 운영자 메일(`TRANSFER_NOTIFY_EMAIL`→`MAIL_REPLY_TO`)로 10분 단위로 묶어 알리고, 사용자가 5분 넘게 조용할 때 단 답장은 그룹 이메일로도 보낸다. 다른 화면에서 열 때는 `src/lib/chatBus.ts`의 `openChat()`; 예전 `/inquiry` 페이지는 채팅을 여는 리다이렉트다(이전 문의 내역은 관리자 화면에 남음).
- 토스트는 `src/lib/toastBus.ts`를 거친다 (`showGlobalToast`는 즉시 표시, `setPendingToast`는 페이지 이동 후에도 유지).

## 배포 — CI/CD 자동 배포 (⚠️ main 푸시 = 운영 배포)

**`main`에 푸시하면 `.github/workflows/deploy.yml`이 자동으로 운영에 배포한다.** 수동으로 이미지를 빌드/푸시하지 말 것 — CI가 amd64 네이티브로 빌드한다 (compose 파일 상단의 `npm run deploy` 수동 절차는 레거시).

동작 방식:
- 경로 필터: `backend/**` 변경 → backend 잡, `frontend/**` 변경 → frontend 잡, `docker-compose.yaml`·워크플로 변경 → deploy 잡만 실행. 각 잡은 Docker Hub에 `:latest`와 `:sha-<커밋>` 두 태그를 푸시한다.
- deploy 잡: 레포의 `docker-compose.yaml`을 서버(`/usr/local/project/dngg`)로 scp 동기화 → `docker compose pull frontend backend && up -d`. **서버의 compose 파일을 직접 수정해도 다음 배포에서 덮어써진다.**
- 수동 배포: Actions 탭의 workflow_dispatch 버튼 — 경로 필터와 무관하게 백엔드·프론트를 모두 빌드·배포한다 (동시 배포가 필요한 릴리스에 사용).
- 배포는 sha 태그 핀 방식: deploy 잡이 이번 런에서 빌드 성공한 서비스만 서버 `.env`의 `FRONTEND_VERSION`/`BACKEND_VERSION`을 `sha-<커밋>`으로 갱신한다 (빌드 스킵된 서비스는 직전 배포 sha 유지 — `:latest`는 배포 경로에서 사용하지 않음).
- 롤백: 서버 `.env`의 해당 `*_VERSION`을 이전 `sha-<커밋>`으로 바꾸고 `docker compose up -d <서비스>`. 단, 그 서비스가 재빌드되는 다음 CI 배포가 핀을 덮어쓰므로, 지속적 롤백은 문제 커밋을 revert해 새로 배포하는 방식으로 한다.

주의(2026-07-18 실제 장애 사례):
- **백엔드·프론트 잡은 독립적이다** — 한쪽이 실패해도 다른 쪽은 `:latest`를 푸시한다. 이후 compose만 바꾼 커밋이 deploy 잡만 실행하면 **신구 버전이 섞여 배포**될 수 있다 (실제로 신규 프론트+구형 백엔드 조합으로 가입 장애 발생). 프론트·백엔드가 함께 가야 하는 변경은 CI가 전부 green인지 확인하고, 필요하면 workflow_dispatch로 동시 배포할 것. (sha 핀 배포 전환 이후에는 deploy만 도는 커밋이 `:latest`를 집어오는 경로 자체가 제거됨)
- CI 헬스체크는 기존 라우트(`/group/all`, 프론트 루트)만 확인한다 — 배포가 success여도 신규 기능 라우트는 직접 스모크할 것.
- CI의 pnpm 버전은 로컬과 정확히 일치시켜 핀한다(현재 `11.13.1` — floating `11`은 금지). pnpm 9는 `packages` 없는 `pnpm-workspace.yaml`(allowBuilds 전용)을 못 읽어 install이 실패하고, pnpm 11.x는 `node:sqlite` 사용으로 **Node 22.13+가 필수**라 CI `setup-node`는 22다 (2026-07-18 배포 실패 원인 — PROJECT_CONTEXT.md 3.3 참고). 운영 컨테이너 Dockerfile은 아직 `node:20`이라 마이너 스큐가 있다.

## 배포 주의사항 (PROJECT_CONTEXT.md 참고)

- 사이트는 `https://dngg.one`에서 서비스된다; 해당 페이지에서 평문 `http://<ip>:3010`으로 백엔드를 호출하면 mixed content로 차단되어 서버 로그에도 남지 않는다. API 접근은 HTTPS 또는 same-origin 프록시로 유지할 것.
- `docker compose down -v`는 Postgres 볼륨을 삭제한다 — 여기서는 절대 `-v`를 쓰지 말 것.

## 트래픽 급증 대응 (⚠️ 마케팅 확대 예정)

**사이트가 느려지거나 트래픽이 늘었다는 이야기가 나오면 `docs/runbooks/scaling.md`의 맨 앞 "🚨 트래픽이 늘었다" 절을 먼저 읽을 것.** 상태 확인 명령, 판단 기준, 조치가 복붙 가능한 형태로 정리되어 있다. 아래는 그 문서를 안 읽고 잘못된 방향으로 가는 것을 막기 위한 핵심 3줄이다.

- **이 서비스는 CPU가 남는 상태에서 먼저 느려진다.** 2026-08-10 부하 테스트에서 동시 100명에 CPU 12.7%·크레딧 무소모인데 p95가 7.2초였다. 병목은 **DB 커넥션 풀**이었고, `DB_POOL_MAX`를 10 → 40으로 올리자 동시 50명 p95가 **3.118초 → 37ms**가 됐다. **p95가 나쁜데 CPU가 여유로우면 인스턴스를 키우지 말고 풀부터 볼 것.** (서버 `.env` 수정 + `docker compose up -d backend`, 재배포 불필요. 상한은 Postgres `max_connections`=100)
- **전역 로그인 rate limit이 IP별이 아니라 전역 단일 버킷(5분 300회)이다.** 스파이크가 스스로를 429로 잠글 수 있다. `SITEWIDE_LOGIN_THROTTLE_LIMIT`을 서버 `.env`에서 올리면 재배포 없이 풀린다.
- **보안 그룹의 SSH(22)를 좁히지 말 것.** CI 배포가 SSH로 서버에 붙는다. 좁히면 이미지는 빌드·푸시되지만 서버에 반영되지 않아 **초록불인 채로 구버전이 계속 돈다** (2026-08-10에 실제로 겪음).

수직 확장(t3.small, +$9/월)은 동시 100명에서 p95 10ms·실패 0건으로 검증됐고 절차도 리허설을 마쳤다 — 다만 다운타임 2~3분이 들고, **`docker compose stop`으로 내린 컨테이너는 `restart: always`로 살아나지 않으므로 기동 후 `docker compose up -d`가 필요하다.**

## Agent skills

### Issue tracker

Issues are tracked in this repository's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Domain docs

This repository uses a single-context domain-doc layout. See `docs/agents/domain.md`.
