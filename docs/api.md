# API 계약

기본 경로는 `/api/v1`이다. 실제 리소스·입력·응답·enum은 [생성 OpenAPI](api/openapi.json)와 frontend/src/api/generated.d.ts를 기준으로 한다. `api-generate`로 생성하고 `api-check`로 서버 계약과 비교한다. 아래 내용은 자체 서비스 계약이며 외부 데이터 제공 API 명세가 아니다.

| 기능 | 리소스·경계 |
| --- | --- |
| 검색·상세(로그인 필요) | POST /restaurants/search, POST /restaurants/places, GET /restaurants/{id}, GET /restaurants/{id}/likes |
| 카탈로그(로그인 필요) | GET /catalogs/ingredients, /catalogs/countries |
| 인증 | GET /auth/login/kakao, /auth/callback/kakao, /auth/csrf; POST /auth/refresh, /auth/logout, /auth/logout-all |
| 관리자 로그인 | POST /auth/admin/password, /auth/admin/code |
| 회원 | GET/DELETE /members/me, PUT /members/me/profile |
| 랭킹(로그인 필요) | GET /rankings/reports?period= |
| 좋아요 | GET /likes, GET/PUT/DELETE /likes/{restaurantId} |
| 사진 | POST /media, GET /media/{id}, GET /media/{id}/public, POST /media/avatars, GET /media/{id}/avatar |
| 제보 | POST/GET /reports, GET/PATCH /reports/{id}, POST /reports/{id}/withdraw |
| 제보 검수 | GET /admin/reports 및 상세, POST /admin/reports/{id}/reviews |
| 오류 신고 | POST/GET /information-reports 및 GET 상세, 관리자 목록·상세와 POST /admin/information-reports/{id}/resolution |
| 관리 요약 | GET /admin/overview |
| 가게 찾기·정정 | GET /admin/restaurants?name=, GET /admin/restaurants/{id}, POST /admin/restaurants/{id}/corrections |
| 원산지·지정·매칭 | /admin/origins, /admin/origin-corrections, /admin/designations, /admin/matches |
| 수집 | /admin/ingestion/sources, /jobs 및 상세·events·quarantines, POST /sources/{id}/runs |

## 검색과 상세 조회

검색, 장소 등록 여부, 가게 상세, 좋아요 수, 카탈로그는 로그인한 회원의 Bearer 토큰이 있어야 한다. 토큰 없는 GET은 401 `AUTHENTICATION_REQUIRED`, 토큰 없는 POST는 403 `ACCESS_DENIED`다. 로그인 없이 열린 것은 로그인 절차, `GET /system/status`, `GET /media/{id}/public`, `GET /media/{id}/avatar`뿐이다([결정](decisions/0027-login-required-home.md)).

지도 영역 또는 반경과 원산지 groups를 함께 받는다. 현재 화면은 동일 김치 scope의 배추/고춧가루 DOMESTIC 조건을 구성한다. 서로 다른 재료는 AND, 같은 조건 안 복수 국가는 OR다. 혼합·미확인·분쟁·만료는 순수 국내산 조건에 해당하지 않는다. SQL 파라미터를 바인딩하고 공간 계산은 DB에서 수행한다.

반경은 미터 단위이며 최대 50km, 페이지 limit은 최대 100이다. 지도 UI 누적 상한은 200이며 넓은 영역·잘린 결과를 전체 결과처럼 표시하지 않는다. 거리 동률은 업소 ID로 정렬한다. cursor는 조건·조회 기준 시점·마지막 거리/ID를 포함하고 변조·다른 조건 재사용을 거부한다. asOf는 완전한 DB snapshot 보장이 아니다.

검색 결과의 각 업소는 지도 핀에 쓸 `markerIngredientIds`를 함께 받는다. 대표 김치 품목 하나에서 현재 공개되고 상충 없는 기록이 순수 국내산(`DOMESTIC`)인 배추·고춧가루의 식재료 ID이며 배추, 고춧가루 순서다. 두 ID가 함께 오는 것은 같은 품목에서 두 재료가 모두 국내산일 때뿐이고, 서로 다른 품목의 재료를 합치지 않는다. 대표 품목은 조건에 맞은 품목(조건이 없으면 업소의 확인된 김치 품목) 중 두 재료 국내산, 배추만, 고춧가루만 순으로 고른다. 미확인·혼합·수입·상충·만료·비공개·기록 없음은 넣지 않으므로 빈 목록일 수 있다. 근거 종류·관찰일 조건은 대표 품목을 고르는 데만 쓰이고 재료별 판정을 바꾸지 않는다. 판정과 대표 선택의 근거는 [재료별 지도 핀 결정](decisions/0020-ingredient-markers.md)에 있다. 페이지 크기·정렬·cursor는 그대로다.

상세의 `scopes[].origins`는 검색과 같은 조건으로 지금 국내산이 확인된 재료만 담는다. 수입·혼합·미확인·상충·만료·철회만 남은 재료는 빠지고 그런 품목의 `origins`는 빈 배열이다. `claims`는 지금 유효한 공개 기록만 담는다([결정](decisions/0026-domestic-only-detail.md)). 이용자 제보로 만든 기록의 `reporterNickname`은 제보한 회원의 닉네임이며, 수집 자료이거나 제보자가 탈퇴·정지됐으면 없다. 닉네임 말고는 제보자를 가리키는 값을 주지 않는다. 상세는 원산지 관찰일·원문 갱신일·수집일·마지막 수집 성공일·검토일·승인일을 구분한다. Claim.approvedAt은 실제 제보 승인 이력이며 수집일로 대체하지 않는다. 지정 정보는 별도 적용 품목·기준·지정일을 유지한다. 연락처 contact는 검증된 display/number/sourceName이며 출처의 재게시 허가가 없으면 공개하지 않는다.

## 인증·오류

카카오 callback은 `/api/v1/auth/callback/kakao`, 로컬 Redirect URI는 `http://localhost:5173/api/v1/auth/callback/kakao`다. 인가 코드·state·PKCE·OIDC를 서버에서 처리하고 Refresh 쿠키를 설정한 뒤 토큰 없는 `/auth/complete`로 이동한다. 키가 없으면 시작을 503으로 거부한다.

관리자 로그인은 두 요청이다. `password`는 아이디와 비밀번호를 확인하고 5분짜리 `challenge`를 주며, OTP를 연결한 적이 없을 때만 `otpSecret`과 `otpUri`를 함께 준다. `code`는 `challenge`와 인증번호 6자리를 받아 Refresh 쿠키를 설정하고 204를 준다. 실패는 401 `ADMIN_LOGIN_INVALID`(없는 아이디·틀린 비밀번호·정지 구분 없음), `ADMIN_CODE_INVALID`, `ADMIN_LOGIN_EXPIRED`, 429 `ADMIN_LOGIN_LIMITED`다. 관리자의 `DELETE /members/me`는 409 `ADMIN_WITHDRAWAL_UNAVAILABLE`이다.

갱신·로그아웃은 동일 Origin과 CSRF 토큰/쿠키가 필요하다. 전체 로그아웃은 서비스 Bearer도 필요하다. 보호 API는 JWT와 활성 Redis 세션·현재 계정 상태를 검사한다. 회원 탈퇴는 전체 세션 폐기와 공급자 식별자 연결 제거를 수행하며 동일 카카오 재가입은 별도 회원이다.

오류는 application/problem+json의 한국어 안내·안정적인 code·traceId·필드 오류를 제공한다. 400 입력, 401 인증, 403 인가/CSRF, 404 비공개/미존재, 409 버전, 413 크기, 415 형식, 422 처리 불가, 429 제한, 503 의존 장애를 구분한다. 내부 SQL·Entity·스택·토큰은 노출하지 않는다. 인증·개인 자료는 no-store다.

## 가입 완료와 프로필

`GET /members/me`는 `id`·`role`·`registered`·`nickname`·`avatarMediaId`를 준다. `registered`는 닉네임을 정했거나 관리자 계정이면 참이다. 거짓인 회원의 요청은 403 `PROFILE_REQUIRED`로 거절한다. 로그인 절차(`/auth/**`), `GET·DELETE /members/me`, `PUT /members/me/profile`, `POST /media/avatars`만 예외다.

`PUT /members/me/profile`은 `nickname`과 선택 값 `avatarMediaId`를 받아 저장하고 `ProfileView`(`nickname`·`avatarMediaId`)를 준다. 닉네임은 앞뒤 공백을 뺀 2~12자의 한글·영문·숫자·밑줄이다. 어기면 400 `NICKNAME_INVALID`, 관리자 계정이 아닌데 ‘관리자’·‘운영자’·‘admin’·‘국산김치맵’이 들어 있으면 400 `NICKNAME_RESERVED`, 대소문자만 다른 것을 포함해 다른 회원이 쓰고 있으면 409 `NICKNAME_TAKEN`이다. `avatarMediaId`를 비우면 기본 그림이 되고, 본인이 올린 프로필 사진이 아니면 사진이 없을 때와 같은 404다. 처음 닉네임을 정한 때가 가입 시각이다.

`POST /media/avatars`는 JPEG·PNG 한 장(`file`)을 받아 가운데를 정사각형으로 잘라 256px JPEG로 저장하고 `id`를 준다. 원본은 두지 않는다. 형식·크기 검사와 오류 코드는 증빙 사진과 같다. `GET /media/{id}/avatar`는 지금 활동 중인 회원이 프로필로 쓰는 사진만 주고 그 밖에는 404다. 사진을 바꾸면 ID도 바뀌므로 브라우저에 한 시간 두게 한다.

## 제보 랭킹

`GET /rankings/reports?period=`는 `ALL`·`MONTHLY`·`WEEKLY`·`DAILY`(기본 `ALL`, 그 밖의 값은 400)를 받아 `period`, 집계를 시작한 시각 `since`(전체는 없음), `entries[{rank, nickname, avatarMediaId, reports, me}]`, `mine{rank, reports}`를 준다. 지금 승인 상태인 제보를 마지막 승인 시각으로 가르며 기간의 시작은 한국 시간 오늘 0시·이번 주 월요일 0시·이번 달 1일 0시다. 닉네임이 있는 활동 회원만 올리고 건수가 같으면 순위가 같다. 50위까지 주고, 내 순위는 그 밖이어도 `mine`에 준다. 승인된 제보가 없으면 `mine.rank`가 없고, 닉네임이 없는 관리자에게는 `mine`이 없다([결정](decisions/0029-profile-mypage-ranking.md)).

## 검색한 장소의 등록 여부

`POST /restaurants/places`는 카카오 장소 검색 결과(`places` 1~15개, 각 `placeId`·`name`·`latitude`·`longitude`) 가운데 이미 공개된 가게를 `items[{placeId, restaurantId}]`로 돌려준다. 장소 ID로 등록한 가게를 먼저 찾고, 없으면 공백과 대소문자를 뺀 이름이 같고 100m 안에 있는 가게를 찾는다. 로그인한 회원의 Bearer 토큰으로 부르며 지도 검색과 같은 요청 제한(429 `SEARCH_RATE_LIMITED`)을 받는다. 공개 상세의 `placeUrl`은 장소 ID로 등록한 가게에만 있는 카카오맵 주소다. 근거는 [결정 0025](decisions/0025-place-search-report.md)에 있다.

## 제보·신고·정정

제보 생성은 UUID Idempotency-Key와 기존 restaurantId 또는 newRestaurant 중 하나를 요구한다. 신규 정보는 이름·주소·좌표·선택 업소 전화번호와 검색으로 고른 가게의 카카오 장소 ID(`placeId`)이며 승인 전에는 업소를 생성하지 않는다. `placeId` 없는 신규 정보는 생성과 수정 모두 400 `INVALID_REPORT`다. 스키마에서 `placeId`가 선택 값인 것은 예전에 위치만 골라 접수한 제보를 응답으로 돌려주기 때문이다. 승인할 때 같은 장소 ID의 공개 가게가 있으면 그 가게에 원산지를 더하고, 비공개 가게이거나 이름이 같은 가게가 같은 주소나 100m 안에 있으면 409 `RESTAURANT_MATCH_REQUIRED`다. 표시판 사진·공개 동의·관찰일·같은 품목의 원산지 주장을 받는다. UI는 현재 김치 두 재료만 선택하고 내부 모델의 확장 가능한 카탈로그는 유지한다.

제보 상세 응답(`ReportView`, 본인·관리자 공통)은 `restaurantName`·`restaurantAddress`를 함께 준다. 이미 있는 가게 제보와 승인된 제보는 등록된 가게의 현재 이름·주소이고, 아직 가게가 만들어지지 않은 새 가게 제보는 제출본에 담긴 이름·주소다. 두 필드는 선택 값이며 좌표·전화번호는 기존처럼 제출본에서 읽는다.

검수는 expectedVersion·사유·결정이 필수다. 승인은 kimchiReviewed=true, 새 업소는 locationReviewed=true가 필요하다. 배추/고춧가루 중 하나의 국내산 근거가 있어야 공개한다. 동일 이름·주소의 기존 업소는 자동 병합하지 않고 검토 충돌을 반환한다. 생성·원산지 공개·검수 이력·사진 공개 전환은 같은 트랜잭션이다. 승인 후 restaurantId로 공개 업소를 연결한다.

사진은 실제 내용·형식·픽셀·크기를 검증하고 재인코딩한다. 원본과 미승인 정제본은 소유자/관리자만 접근한다. 보존 기간이 지나 삭제된 사진은 소유자·관리자에게 410 MEDIA_RETENTION_EXPIRED, 그 밖에는 404다. 공개 주소는 개인정보 검토 후 공개된 정제본만 반환한다. 첨부 ID의 소유권은 서버가 검사한다.

오류 신고는 UUID Idempotency-Key·업소·유형·설명·최대 3개 사진을 받는다. 접수의 409는 같은 요청 키에 다른 본문을 보낼 때(`IDEMPOTENCY_CONFLICT`)뿐이며 화면은 본문이 바뀌면 새 키를 쓴다. 본인 조회와 관리자 조회를 분리한다. resolution은 expectedVersion·RESOLVED/DISMISSED·사유이며 선택적 correction(원산지 철회)·restaurantCorrection(업소 정정)을 신고 대상에만 같은 트랜잭션으로 반영한다. 접수만으로 공개 정보는 바뀌지 않는다.

업소 정정은 전체 스냅샷·expectedVersion·사유를 받으며 이름/주소/좌표 변경은 동일 업소 확인, 전화 변경은 공개 가능한 업소 연락처 확인을 요구한다. 변경한 필드만 수집 덮어쓰기로부터 보호하고 이전/새 값·행위자·시각을 불변 기록한다. 관리자 조회는 공개 제외 업소도 최근 100건의 이력과 반환한다.

관리 요약(`GET /admin/overview`)은 검토 대기 제보와 오류 신고의 건수·가장 오래된 접수 시각, 확정하지 않은 매칭 건수, 가장 최근 수집 작업 하나를 준다. 기다리는 것이 없으면 시각이, 작업이 없으면 작업이 비어 있다.

관리자 가게 찾기(`GET /admin/restaurants?name=`)는 이름에 글자가 든 가게를 이름순으로 최대 20곳 주고 더 있으면 `truncated`가 참이다. 앞뒤 공백을 뺀 두 글자 이상 200자까지 받으며 어기면 400 `INVALID_RESTAURANT_SEARCH`다. `%`와 `_`는 글자로 찾는다. 폐업했거나 공개에서 빠진 가게도 나오므로 관리자만 쓸 수 있다.

제보와 오류 신고 목록은 조건에 맞는 전체 건수 `totalCount`를 함께 준다. 본인 목록에서는 본인 것만 센다. 제보 목록의 줄은 새 가게 제보인지 알리는 `newLocation`을 준다. 관리자 원산지 목록(`GET /admin/origins`)도 `totalCount`를 주고 `restaurantName`으로 가게 이름을 거른다(200자까지, 글자 그대로 찾음).

원산지 정정은 같은 scope·식재료의 기존 기록만 철회하고 원문과 감사 이력을 보존한다. 지정·매칭·수집은 현재 소스 자격과 이용 조건을 검사한다. 수집 소스의 adapterAvailable은 실제 등록 어댑터 여부이며 현재 실사용 어댑터는 없다. 부적합 일반음식점 소스는 재실행·과거 관찰본 반영도 차단한다.
