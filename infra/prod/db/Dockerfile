# 빌드 문맥은 저장소 루트다: docker build -f infra/prod/db/Dockerfile .
# 로컬의 postgis/postgis 이미지는 AMD64 전용이므로, 운영은 공식 멀티 아키텍처 PostgreSQL에
# PGDG의 PostGIS 패키지를 올린다. 버전과 digest 근거는 docs/versions.md.
FROM postgres:18.7-trixie@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
LABEL org.opencontainers.image.source="https://github.com/kimchimap/kimchimap" \
      kr.kimchimap.service="db"
# 로컬과 같은 PostGIS 3.6.4를 고정한다. PGDG 본 저장소는 최신 판만 두므로 보존 저장소에서 받는다.
ARG POSTGIS_PACKAGE_VERSION=3.6.4+dfsg-2.pgdg13+1
RUN set -eux; \
  apt-get update; \
  apt-get install -y --no-install-recommends ca-certificates; \
  echo "deb [ signed-by=/usr/local/share/keyrings/postgres.gpg.asc ] https://apt-archive.postgresql.org/pub/repos/apt trixie-pgdg-archive main" > /etc/apt/sources.list.d/pgdg-archive.list; \
  apt-get update; \
  apt-get install -y --no-install-recommends \
    "postgresql-18-postgis-3=${POSTGIS_PACKAGE_VERSION}" \
    "postgresql-18-postgis-3-scripts=${POSTGIS_PACKAGE_VERSION}"; \
  rm /etc/apt/sources.list.d/pgdg-archive.list; \
  rm -rf /var/lib/apt/lists/*; \
  postgres --version | grep -F "18.7"
COPY --chmod=755 infra/prod/db/10-postgis.sh /docker-entrypoint-initdb.d/10-postgis.sh
COPY --chmod=755 infra/init-roles.sh /docker-entrypoint-initdb.d/20-kimchimap-roles.sh
