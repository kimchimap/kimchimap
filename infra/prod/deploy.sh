#!/usr/bin/env bash
# 국산김치맵 운영 배포 스크립트. 운영 서버에서 실행한다. 설명은 docs/deployment.md.
#
#   deploy.sh deploy --tag <커밋 SHA> --arch <arm64|amd64> --services "<api web db 중 바뀐 것>" [--reconcile]
#   deploy.sh rollback <api|web|db>
#   deploy.sh cleanup
#   deploy.sh status
#   deploy.sh admin <create|password|reset-otp|suspend|activate> <관리자 아이디>
#
# deploy는 표준 입력으로 "이름=base64(값)" 줄을 받아 서버의 권한 600 파일에 보관한다.
# 비밀값은 명령 인자와 출력에 쓰지 않는다.
set -euo pipefail
set +x
umask 077

HOME_DIR="${KIMCHIMAP_HOME:-$(cd "$(dirname "$0")" && pwd)}"
SECRETS_DIR="$HOME_DIR/secrets"
STATE_DIR="$HOME_DIR/state"
COMPOSE_FILE="$HOME_DIR/compose.yaml"
RUNTIME_ENV="$HOME_DIR/runtime.env"
IMAGE_PREFIX="${IMAGE_PREFIX:-ghcr.io/kimchimap}"
PROJECT="${COMPOSE_PROJECT_NAME:-kimchimap}"
KEEP_IMAGES="${KEEP_IMAGES:-3}"
WAIT_TIMEOUT="${WAIT_TIMEOUT:-240}"
# 로컬 시험 전용: 레지스트리 로그인·pull 없이 이 컴퓨터의 이미지를 쓴다.
LOCAL_IMAGES="${DEPLOY_LOCAL_IMAGES:-0}"
# 서버 전체의 dangling 이미지와 빌드 캐시까지 정리할지 여부. 0이면 이 서비스의 이미지만 정리한다.
PRUNE_SHARED="${PRUNE_SHARED:-1}"
SERVICES="db api web"
PROVIDED_REQUIRED="GHCR_USERNAME GHCR_TOKEN DB_PASSWORD REDIS_PASSWORD PUBLIC_ORIGIN KAKAO_CLIENT_ID KAKAO_CLIENT_SECRET"
PROVIDED_OPTIONAL="DISCORD_OPS_WEBHOOK_URL DISCORD_ERROR_WEBHOOK_URL"
GENERATED="MIGRATOR_PASSWORD APP_PASSWORD SEARCH_CURSOR_SECRET OTP_ENCRYPTION_KEY JWT_KEY_ID"
DOCKER=(docker)
LOCK_HELD=0
LOGGED_IN=0

log() { printf '[배포] %s\n' "$*"; }
fail() { printf '[배포 실패] %s\n' "$*" >&2; exit 1; }

finish() {
  local code=$?
  if [ "$LOGGED_IN" = 1 ]; then "${DOCKER[@]}" logout ghcr.io >/dev/null 2>&1 || true; fi
  if [ "$LOCK_HELD" = 1 ]; then rm -rf "$STATE_DIR/lock"; fi
  exit "$code"
}
trap finish EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

service_known() { case " $SERVICES " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
upper() { printf '%s' "$1" | tr '[:lower:]' '[:upper:]'; }
state_get() { if [ -f "$STATE_DIR/$1.$2" ]; then cat "$STATE_DIR/$1.$2"; fi; }
state_set() { printf '%s\n' "$3" > "$STATE_DIR/$1.$2.tmp"; mv "$STATE_DIR/$1.$2.tmp" "$STATE_DIR/$1.$2"; }
digest() { if command -v sha256sum >/dev/null 2>&1; then sha256sum | cut -d' ' -f1; else shasum -a 256 | cut -d' ' -f1; fi; }
random_hex() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }

prepare_directories() {
  mkdir -p "$HOME_DIR" "$SECRETS_DIR" "$STATE_DIR"
  chmod 700 "$HOME_DIR" "$SECRETS_DIR" "$STATE_DIR"
  [ -f "$COMPOSE_FILE" ] || fail "compose.yaml이 없습니다: 배포 파일을 먼저 올리세요."
}

acquire_lock() {
  local owner=""
  if ! mkdir "$STATE_DIR/lock" 2>/dev/null; then
    if [ -f "$STATE_DIR/lock/pid" ]; then owner="$(cat "$STATE_DIR/lock/pid")"; fi
    if [ -n "$owner" ] && kill -0 "$owner" 2>/dev/null; then
      fail "다른 배포가 진행 중입니다(pid $owner). 끝난 뒤 다시 실행하세요."
    fi
    log "끝나지 않고 남은 잠금을 정리하고 이어서 진행합니다."
    rm -rf "$STATE_DIR/lock"
    mkdir "$STATE_DIR/lock"
  fi
  LOCK_HELD=1
  printf '%s\n' "$$" > "$STATE_DIR/lock/pid"
}

find_docker() {
  if docker info >/dev/null 2>&1; then
    DOCKER=(docker)
  elif sudo -n docker info >/dev/null 2>&1; then
    DOCKER=(sudo -n docker)
  else
    fail "Docker를 실행할 수 없습니다. 접속 계정을 docker 그룹에 넣거나 비밀번호 없는 sudo를 허용하세요."
  fi
  "${DOCKER[@]}" compose version >/dev/null 2>&1 || fail "Docker Compose 플러그인이 필요합니다."
}

compose() { "${DOCKER[@]}" compose -p "$PROJECT" --env-file "$RUNTIME_ENV" -f "$COMPOSE_FILE" "$@"; }

check_architecture() {
  local wanted="$1" machine actual
  machine="$(uname -m)"
  case "$machine" in
    aarch64 | arm64) actual=arm64 ;;
    x86_64 | amd64) actual=amd64 ;;
    *) fail "지원하지 않는 서버 CPU입니다: $machine" ;;
  esac
  case "$wanted" in arm64 | amd64) ;; *) fail "--arch 값은 arm64 또는 amd64여야 합니다." ;; esac
  if [ "$actual" != "$wanted" ]; then
    fail "서버 CPU($machine → $actual)와 이미지 아키텍처($wanted)가 다릅니다. 저장소 variable DEPLOY_ARCH를 $actual 로 바꾼 뒤 전체 강제 배포를 실행하세요."
  fi
}

# NAME='값' 형식의 파일을 셸로 실행하지 않고 자료로 읽는다.
load_env_file() {
  local file="$1" line name value
  [ -f "$file" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    [ -n "$line" ] || continue
    name="${line%%=*}"
    value="${line#*=}"
    value="${value#\'}"
    value="${value%\'}"
    case "$name" in *[!A-Z0-9_]* | "") fail "설정 파일 형식이 잘못되었습니다: $(basename "$file")" ;; esac
    printf -v "$name" '%s' "$value"
  done < "$file"
}

decode() { if printf '' | base64 -d >/dev/null 2>&1; then base64 -d; else base64 -D; fi; }

# 표준 입력의 "이름=base64(값)" 줄을 provided.env로 저장한다. 입력이 없으면 기존 파일을 그대로 쓴다.
read_provided() {
  local tmp="$SECRETS_DIR/provided.env.tmp" line name value received=0
  : > "$tmp"
  while IFS= read -r line || [ -n "$line" ]; do
    [ -n "$line" ] || continue
    name="${line%%=*}"
    case " $PROVIDED_REQUIRED $PROVIDED_OPTIONAL " in
      *" $name "*) ;;
      *) rm -f "$tmp"; fail "허용되지 않은 설정 이름이 전달되었습니다." ;;
    esac
    value="$(printf '%s' "${line#*=}" | decode 2>/dev/null)" || { rm -f "$tmp"; fail "값을 해석하지 못했습니다: $name"; }
    case "$value" in
      *"'"* | *$'\n'* | *$'\r'*) rm -f "$tmp"; fail "$name 값에는 작은따옴표와 줄바꿈을 쓸 수 없습니다." ;;
    esac
    printf "%s='%s'\n" "$name" "$value" >> "$tmp"
    received=1
  done
  if [ "$received" = 1 ]; then
    mv "$tmp" "$SECRETS_DIR/provided.env"
    log "전달받은 설정을 서버의 권한 600 파일에 저장했습니다."
  else
    rm -f "$tmp"
  fi
}

require_provided() {
  local name missing=""
  load_env_file "$SECRETS_DIR/provided.env"
  for name in $PROVIDED_REQUIRED; do
    if [ -z "${!name:-}" ]; then missing="$missing $name"; fi
  done
  [ -z "$missing" ] || fail "필요한 설정이 없습니다:$missing (GitHub secrets 등록을 확인하세요)"
  case "$PUBLIC_ORIGIN" in
    https://*) ;;
    *) fail "PUBLIC_ORIGIN은 https://도메인 형식이어야 합니다." ;;
  esac
  case "${PUBLIC_ORIGIN#https://}" in
    "" | */* | *[!A-Za-z0-9.:-]*) fail "PUBLIC_ORIGIN은 경로 없는 https://도메인 형식이어야 합니다." ;;
  esac
  if [ "${#DB_PASSWORD}" -lt 16 ] || [ "${#REDIS_PASSWORD}" -lt 16 ]; then
    fail "DB_PASSWORD와 REDIS_PASSWORD는 16자 이상이어야 합니다."
  fi
}

# 사용자가 매번 넣지 않는 값은 서버에 없을 때만 한 번 만들고 이후 재사용한다.
ensure_generated() {
  local file="$SECRETS_DIR/generated.env" name
  load_env_file "$file"
  for name in $GENERATED; do
    if [ -n "${!name:-}" ]; then continue; fi
    if [ "$name" = JWT_KEY_ID ]; then
      printf -v "$name" 'prod-%s-%s' "$(date -u +%Y%m%d)" "$(random_hex | cut -c1-8)"
    else
      printf -v "$name" '%s' "$(random_hex)"
    fi
    printf "%s='%s'\n" "$name" "${!name}" >> "$file"
    log "서버 전용 비밀을 처음 한 번 생성했습니다: $name"
  done
  chmod 600 "$file"
}

ensure_signing_key() {
  local image="$1" file="$SECRETS_DIR/jwt-private.jwk"
  if [ -s "$file" ]; then return 0; fi
  [ -n "$image" ] || fail "JWT 서명 키를 만들 api 이미지가 없습니다. 전체 강제 배포를 먼저 실행하세요."
  if ! "${DOCKER[@]}" run --rm --network none --entrypoint java "$image" \
    -cp /app/app.jar -Dloader.main=kr.kimchimap.auth.config.SigningKeyGenerator \
    org.springframework.boot.loader.launch.PropertiesLauncher "$JWT_KEY_ID" > "$file.tmp" 2>/dev/null; then
    rm -f "$file.tmp"
    fail "JWT 서명 키를 만들지 못했습니다."
  fi
  grep -q '"kty"' "$file.tmp" || { rm -f "$file.tmp"; fail "JWT 서명 키 형식을 확인하지 못했습니다."; }
  # 컨테이너의 루트가 아닌 사용자가 읽어야 하므로 파일은 644, 접근 통제는 권한 700 폴더가 맡는다.
  chmod 644 "$file.tmp"
  mv "$file.tmp" "$file"
  log "JWT 서명 키를 처음 한 번 생성했습니다. 값은 출력하지 않습니다."
}

# Redis 비밀번호는 프로세스 인자에 드러나지 않게 설정 파일로 전달한다. 바뀌면 true를 출력한다.
write_redis_config() {
  local file="$SECRETS_DIR/redis.conf" escaped content
  escaped="${REDIS_PASSWORD//\\/\\\\}"
  escaped="${escaped//\"/\\\"}"
  content="$(printf 'appendonly yes\nprotected-mode yes\nbind 0.0.0.0\nrequirepass "%s"\n' "$escaped")"
  if [ -f "$file" ] && [ "$(cat "$file")" = "$content" ]; then
    printf 'false'
    return 0
  fi
  # 컨테이너가 같은 파일을 계속 보도록 새 파일로 바꾸지 않고 내용만 덮어쓴다.
  printf '%s\n' "$content" > "$file"
  chmod 644 "$file"
  printf 'true'
}

write_runtime_env() {
  local name tmp="$RUNTIME_ENV.tmp"
  {
    printf "IMAGE_PREFIX='%s'\n" "$IMAGE_PREFIX"
    printf "SECRETS_DIR='%s'\n" "$SECRETS_DIR"
    printf "SITE_ADDRESS='%s'\n" "${SITE_ADDRESS:-${PUBLIC_ORIGIN#https://}}"
    for name in PUBLIC_ORIGIN DB_PASSWORD REDIS_PASSWORD KAKAO_CLIENT_ID KAKAO_CLIENT_SECRET $PROVIDED_OPTIONAL $GENERATED; do
      printf "%s='%s'\n" "$name" "${!name:-}"
    done
    for name in HTTP_BIND HTTPS_BIND API_MEMORY; do
      if [ -n "${!name:-}" ]; then printf "%s='%s'\n" "$name" "${!name}"; fi
    done
    printf "API_TAG='%s'\nWEB_TAG='%s'\nDB_TAG='%s'\n" "$API_TAG" "$WEB_TAG" "$DB_TAG"
  } > "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$RUNTIME_ENV"
}

settings_digest() { grep -v '_TAG=' "$RUNTIME_ENV" | digest; }

registry_login() {
  [ "$LOCAL_IMAGES" = 1 ] && return 0
  printf '%s' "$GHCR_TOKEN" | "${DOCKER[@]}" login ghcr.io --username "$GHCR_USERNAME" --password-stdin >/dev/null 2>&1 \
    || fail "GHCR 로그인에 실패했습니다. GHCR_USERNAME과 GHCR_TOKEN(read:packages)을 확인하세요."
  LOGGED_IN=1
}

fetch_image() {
  local image="$1" wanted="$2" actual
  if [ "$LOCAL_IMAGES" != 1 ]; then
    log "이미지를 받습니다: $image"
    "${DOCKER[@]}" pull --quiet "$image" >/dev/null || fail "이미지를 받지 못했습니다: $image"
  fi
  actual="$("${DOCKER[@]}" image inspect --format '{{.Architecture}}' "$image" 2>/dev/null)" \
    || fail "이미지가 서버에 없습니다: $image"
  [ "$actual" = "$wanted" ] || fail "이미지 아키텍처($actual)가 서버($wanted)와 다릅니다: $image"
}

remove_unstarted() {
  # 시작에 실패한 컨테이너는 네트워크 설정이 덜 된 채 남을 수 있다. 다시 켜지 말고 지워서 새로 만들게 한다.
  local stale
  stale="$("${DOCKER[@]}" ps -aq --filter "label=com.docker.compose.project=$PROJECT" --filter status=created --filter status=dead)"
  [ -n "$stale" ] || return 0
  log "시작하지 못하고 남은 컨테이너를 지우고 새로 만듭니다."
  # shellcheck disable=SC2086 # 컨테이너 ID 여러 개를 낱말로 나눠 넘긴다.
  "${DOCKER[@]}" rm -f $stale >/dev/null
}

converge() {
  remove_unstarted
  # 인자가 없으면 전체 서비스를 현재 설정으로 맞춘다.
  compose up -d --wait --wait-timeout "$WAIT_TIMEOUT" --remove-orphans "$@"
}

verify() {
  local _ reason=""
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if ! compose exec -T web wget -q -T 5 -O /dev/null http://127.0.0.1:8081/index.html 2>/dev/null; then
      reason="web 컨테이너가 화면 파일을 내주지 못합니다."
    elif ! compose exec -T web wget -q -T 5 -O - http://api:8080/api/v1/system/status 2>/dev/null | grep -q '"UP"'; then
      reason="web 컨테이너에서 api의 /api/v1/system/status가 UP으로 확인되지 않습니다."
    else
      log "상태 확인 통과: 화면 파일과 /api/v1/system/status"
      return 0
    fi
    sleep 3
  done
  log "상태 확인 실패 원인: $reason"
  log "web 컨테이너의 네트워크와 포트: $("${DOCKER[@]}" inspect --format '{{range $name, $_ := .NetworkSettings.Networks}}{{$name}} {{end}}/ {{json .NetworkSettings.Ports}}' "$(compose ps -q web)" 2>/dev/null || printf '확인하지 못함')"
  return 1
}

record_success() {
  local service="$1" tag="$2" current history
  current="$(state_get "$service" current)"
  if [ "$current" != "$tag" ]; then
    if [ -n "$current" ]; then state_set "$service" previous "$current"; fi
    state_set "$service" current "$tag"
  fi
  history="$(printf '%s\n' "$tag"; state_get "$service" history | grep -vx "$tag" || true)"
  printf '%s\n' "$history" | head -n 20 > "$STATE_DIR/$service.history.tmp"
  mv "$STATE_DIR/$service.history.tmp" "$STATE_DIR/$service.history"
}

# 서비스마다 최근에 배포한 KEEP_IMAGES개 태그만 남긴다. 실행 중인 태그는 지우지 않는다.
cleanup_images() {
  local service repo current previous keep tag kept used
  case "$KEEP_IMAGES" in "" | *[!0-9]* | 0) fail "KEEP_IMAGES는 1 이상의 숫자여야 합니다." ;; esac
  used="$("${DOCKER[@]}" ps -a --format '{{.Image}}')"
  for service in $SERVICES; do
    repo="$IMAGE_PREFIX/kimchimap-$service"
    current="$(state_get "$service" current)"
    previous="$(state_get "$service" previous)"
    keep="$(printf '%s\n%s\n' "$current" "$previous"; state_get "$service" history)"
    keep="$(printf '%s\n' "$keep" | awk 'NF && !seen[$0]++' | head -n "$KEEP_IMAGES")"
    kept=0
    for tag in $("${DOCKER[@]}" image ls "$repo" --format '{{.Tag}}' | sort -u); do
      [ "$tag" != "<none>" ] || continue
      if printf '%s\n' "$keep" | grep -qx "$tag" || [ "$tag" = "$current" ] \
        || printf '%s\n' "$used" | grep -qx "$repo:$tag"; then
        kept=$((kept + 1))
        continue
      fi
      if "${DOCKER[@]}" image rm "$repo:$tag" >/dev/null 2>&1; then
        log "오래된 이미지를 지웠습니다: kimchimap-$service:$tag"
      else
        log "사용 중이라 남겨 둡니다: kimchimap-$service:$tag"
      fi
    done
    log "kimchimap-$service: 이미지 태그 ${kept}개 유지(기준 ${KEEP_IMAGES}개)"
  done
  "${DOCKER[@]}" image prune -f --filter "label=kr.kimchimap.service" >/dev/null 2>&1 || true
  if [ "$PRUNE_SHARED" = 1 ]; then
    "${DOCKER[@]}" image prune -f >/dev/null 2>&1 || true
    "${DOCKER[@]}" builder prune -f >/dev/null 2>&1 || true
    log "dangling 이미지와 빌드 캐시를 정리했습니다."
  fi
}

load_tags() {
  API_TAG="$(state_get api current)"
  WEB_TAG="$(state_get web current)"
  DB_TAG="$(state_get db current)"
}

set_tag() { printf -v "$(upper "$1")_TAG" '%s' "$2"; }
get_tag() { local name; name="$(upper "$1")_TAG"; printf '%s' "${!name:-}"; }

command_deploy() {
  local tag="" arch="" changed="" reconcile=0 service before_api before_web before_db redis_changed previous_digest restore=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --tag) tag="${2:-}"; shift 2 ;;
      --arch) arch="${2:-}"; shift 2 ;;
      --services) changed="${2:-}"; shift 2 ;;
      --reconcile) reconcile=1; shift ;;
      *) fail "알 수 없는 인자: $1" ;;
    esac
  done
  case "$tag" in "" | *[!A-Za-z0-9_.-]*) fail "--tag 에 이미지 태그(커밋 SHA)가 필요합니다." ;; esac
  for service in $changed; do service_known "$service" || fail "알 수 없는 서비스: $service"; done

  prepare_directories
  acquire_lock
  check_architecture "$arch"
  find_docker
  if [ ! -t 0 ]; then read_provided; fi
  require_provided
  ensure_generated

  load_tags
  before_api="$API_TAG"; before_web="$WEB_TAG"; before_db="$DB_TAG"
  registry_login
  for service in $changed; do
    fetch_image "$IMAGE_PREFIX/kimchimap-$service:$tag" "$arch"
    set_tag "$service" "$tag"
  done
  for service in $SERVICES; do
    [ -n "$(get_tag "$service")" ] || fail "$service 이미지가 아직 배포된 적이 없습니다. 전체 강제 배포(workflow_dispatch의 force_all)를 실행하세요."
  done
  ensure_signing_key "$IMAGE_PREFIX/kimchimap-api:$API_TAG"

  redis_changed="$(write_redis_config)"
  previous_digest="$(state_get settings digest)"
  write_runtime_env
  compose config --quiet || fail "compose 설정 검증에 실패했습니다."
  if [ "$(settings_digest)" != "$previous_digest" ]; then
    log "서버 설정이 바뀌어 전체 서비스를 현재 설정으로 맞춥니다."
    reconcile=1
  fi
  if [ "$redis_changed" = true ] && [ -n "$(compose ps -q redis 2>/dev/null)" ]; then
    compose restart redis >/dev/null
  fi

  if [ -z "$changed" ] && [ "$reconcile" = 0 ]; then
    log "바뀐 서비스가 없어 배포를 건너뜁니다."
  else
    log "배포 대상: ${changed:-없음}$([ "$reconcile" = 1 ] && printf ' + 전체 설정 맞춤')"
    # shellcheck disable=SC2086  # 서비스 이름 목록은 공백으로 나눠 전달한다.
    if { if [ "$reconcile" = 1 ]; then converge; else converge $changed; fi; } && verify; then
      for service in $changed; do record_success "$service" "$tag"; done
      state_set settings digest "$(settings_digest)"
      log "배포 성공: ${changed:-설정만 반영} → $tag"
    else
      log "상태 확인에 실패했습니다. 직전 태그로 되돌립니다."
      compose ps || true
      API_TAG="$before_api"; WEB_TAG="$before_web"; DB_TAG="$before_db"
      for service in $changed; do
        if [ -n "$(get_tag "$service")" ]; then restore="$restore $service"; fi
      done
      if [ -n "$restore" ] && [ -n "$API_TAG" ] && [ -n "$WEB_TAG" ] && [ -n "$DB_TAG" ]; then
        write_runtime_env
        # shellcheck disable=SC2086
        if converge $restore && verify; then
          log "되돌리기 완료:$restore"
        else
          log "되돌리기 뒤에도 상태 확인에 실패했습니다. 서버에서 docker compose logs로 원인을 확인하세요."
        fi
      else
        log "되돌릴 직전 태그가 없습니다(최초 배포). 서버에서 docker compose logs로 원인을 확인하세요."
      fi
      cleanup_images || true
      fail "배포에 실패했습니다: ${changed:-설정 반영} → $tag"
    fi
  fi
  cleanup_images
}

command_rollback() {
  local service="${1:-}" current previous
  service_known "$service" || fail "되돌릴 서비스(api, web, db)를 지정하세요."
  prepare_directories
  acquire_lock
  find_docker
  require_provided
  ensure_generated
  load_tags
  current="$(state_get "$service" current)"
  previous="$(state_get "$service" previous)"
  [ -n "$previous" ] || fail "$service 의 직전 태그 기록이 없습니다."
  "${DOCKER[@]}" image inspect "$IMAGE_PREFIX/kimchimap-$service:$previous" >/dev/null 2>&1 \
    || fail "직전 이미지가 서버에 없습니다: kimchimap-$service:$previous"
  set_tag "$service" "$previous"
  write_runtime_env
  log "$service 를 $current → $previous 로 되돌립니다."
  if converge "$service" && verify; then
    state_set "$service" current "$previous"
    state_set "$service" previous "$current"
    log "되돌리기 완료"
  else
    fail "되돌린 뒤 상태 확인에 실패했습니다."
  fi
}

command_status() {
  local service
  prepare_directories
  for service in $SERVICES; do
    printf '%s: 현재=%s 직전=%s\n' "$service" "$(state_get "$service" current)" "$(state_get "$service" previous)"
  done
}

# 가입 화면이 없는 관리자 계정을 DB에 넣고 고친다. 비밀번호는 화면과 명령 인자에 남기지 않고 표준 입력으로 넘긴다.
command_admin() {
  local action="${1:-}" login="${2:-}" password="" again=""
  case "$action" in
    create | password)
      [ -t 0 ] || fail "비밀번호를 직접 입력할 수 있는 터미널에서 실행하세요."
      read -rsp "관리자 비밀번호(12자 이상): " password; printf '\n'
      read -rsp "한 번 더 입력: " again; printf '\n'
      [ "$password" = "$again" ] || fail "두 비밀번호가 다릅니다."
      ;;
    reset-otp | suspend | activate) ;;
    *) fail "관리자 명령은 create, password, reset-otp, suspend, activate입니다." ;;
  esac
  [ -n "$login" ] || fail "관리자 아이디를 지정하세요."
  prepare_directories
  acquire_lock
  find_docker
  [ -n "$(compose ps -q db 2>/dev/null)" ] || fail "먼저 서비스를 배포하세요."
  printf '%s\n' "$password" | compose run --rm -T --no-deps \
    -e DISCORD_OPS_WEBHOOK_URL= -e DISCORD_ERROR_WEBHOOK_URL= api \
    "--app.admin.command=$action" "--app.admin.login-id=$login" \
    --app.ingestion.worker-enabled=false --spring.main.banner-mode=off --logging.level.root=off \
    || fail "관리자 계정을 처리하지 못했습니다: $action $login"
}

main() {
  local command="${1:-}"
  [ $# -gt 0 ] && shift
  case "$command" in
    deploy) command_deploy "$@" ;;
    rollback) command_rollback "$@" ;;
    cleanup) prepare_directories; acquire_lock; find_docker; cleanup_images ;;
    status) command_status ;;
    admin) command_admin "$@" ;;
    *) fail "사용법: deploy.sh deploy|rollback|cleanup|status|admin (docs/deployment.md 참고)" ;;
  esac
}

main "$@"
