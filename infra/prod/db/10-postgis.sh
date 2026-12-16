#!/bin/sh
set -eu
# 확장은 빈 볼륨 초기화 때 관리자만 만든다. 마이그레이션 계정에는 확장 생성 권한을 주지 않는다.
psql -v ON_ERROR_STOP=1 --username postgres --dbname "$POSTGRES_DB" -c 'CREATE EXTENSION IF NOT EXISTS postgis;'
