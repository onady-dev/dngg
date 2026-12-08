# Node.js 기반 이미지 사용
FROM node:20

# 빌드 도구 업데이트로 배포가 깨지지 않도록 Node 20 호환 버전으로 고정한다.
RUN npm install -g pnpm@10.34.9

# 작업 디렉토리 설정
WORKDIR /app

# 네이티브 의존성 빌드 허용 목록이 들어 있는 workspace 설정도 함께 복사한다.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# 의존성 설치 (개발 의존성 포함)
RUN pnpm install --frozen-lockfile

# 소스 코드 복사
COPY . .

# TypeScript 컴파일
RUN pnpm run build

# 프로덕션 의존성만 다시 설치
RUN pnpm install --frozen-lockfile --prod

# node 는 Node 환경에서 파일을 실행 시 사용되는 키워드이다.
# dist/main.js 는 node 키워드로 실행하고자 하는 파일의 경로이다.
# 즉, 도커 컨테이너가 실행될 때 dist/main.js 를 같이 실행(node) 한다.
CMD ["node", "dist/main.js"]

# 포트 노출
EXPOSE 3010
