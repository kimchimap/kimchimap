-- 검색으로 고른 가게를 카카오 장소 ID로 한 번만 등록하기 위한 출처다. 자동 수집은 하지 않는다.
INSERT INTO app.data_source(id,code,name,official_url,terms_reference,collection_allowed,republication_allowed)
VALUES ('5b7f0c1e-2a4d-4f0e-9c3a-7d1e8b6a4c21','KAKAO_PLACE','카카오 장소 검색',
        'https://developers.kakao.com/docs/latest/ko/local/common',
        '2026-12-24 서비스 운영자가 제보자가 고른 장소의 이름·주소·위치를 저장할 수 있다고 확인',false,true);
