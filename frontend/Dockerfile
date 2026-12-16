# 빌드 문맥은 저장소 루트다: docker build -f frontend/Dockerfile .
# 기반 이미지는 버전과 digest로 고정한다. 근거는 docs/versions.md.

# 검사 단계: 타입 검사, 린트, 단위 테스트.
FROM node:24.20.0-trixie-slim@sha256:50c3b2f6988dfc307b86e5301d69611af31f4789bdf232863b07d3b02fe55ae0 AS check
ENV CI=true
# 로컬 하네스와 같은 방식으로 고정한 pnpm을 설치한다. 앱 의존성의 lifecycle script는 실행하지 않는다.
RUN npm install --prefix /opt/pnpm pnpm@12.3.4 --ignore-scripts --no-audit --no-fund \
  && node /opt/pnpm/node_modules/pnpm/install.js
ENV PATH=/opt/pnpm/node_modules/.bin:$PATH
WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/package.json frontend/package.json
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY frontend frontend
RUN pnpm --dir frontend typecheck \
  && pnpm --dir frontend lint \
  && pnpm --dir frontend test:run

FROM check AS build
# 카카오 JavaScript 키는 브라우저에 전달되는 공개 키지만 이미지 기록에 남지 않게 빌드 비밀로 받는다.
# 서버 키·시크릿은 넣지 않는다. 키가 없으면 지도 안내 화면으로 빌드된다.
RUN --mount=type=secret,id=kakao_javascript_key \
  KAKAO_JAVASCRIPT_KEY="$(cat /run/secrets/kakao_javascript_key 2>/dev/null || true)" \
  pnpm --dir frontend build

FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS runtime
LABEL org.opencontainers.image.source="https://github.com/kimchimap/kimchimap" \
      kr.kimchimap.service="web"
RUN addgroup -S -g 10002 web \
  && adduser -S -D -H -u 10002 -G web web \
  && mkdir -p /data /config \
  && chown -R 10002:10002 /data /config
COPY frontend/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /workspace/frontend/dist /srv
RUN SITE_ADDRESS=http:// caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
ARG APP_VERSION=local
ENV APP_VERSION=${APP_VERSION}
USER 10002:10002
EXPOSE 8080 8443 8443/udp
