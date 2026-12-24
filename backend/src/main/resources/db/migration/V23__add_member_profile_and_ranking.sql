-- 닉네임을 정해야 가입이 끝난다. 프로필 사진은 고르지 않아도 된다.
ALTER TABLE app.member ADD COLUMN nickname varchar(12);
ALTER TABLE app.member ADD COLUMN profile_media_id uuid REFERENCES app.media;
ALTER TABLE app.member ADD COLUMN profile_completed_at timestamptz;
ALTER TABLE app.member ADD CONSTRAINT member_nickname_length
    CHECK (nickname IS NULL OR char_length(nickname) BETWEEN 2 AND 12);
ALTER TABLE app.member ADD CONSTRAINT member_profile_needs_nickname
    CHECK (nickname IS NOT NULL OR profile_media_id IS NULL);
ALTER TABLE app.member ADD CONSTRAINT member_nickname_completed
    CHECK (nickname IS NULL OR profile_completed_at IS NOT NULL);
-- 탈퇴하면 닉네임과 프로필 사진 연결을 지운다.
ALTER TABLE app.member ADD CONSTRAINT member_withdrawn_profile_cleared
    CHECK (status <> 'WITHDRAWN' OR nickname IS NULL);
CREATE UNIQUE INDEX member_nickname_unique ON app.member(lower(nickname)) WHERE nickname IS NOT NULL;
CREATE INDEX member_profile_media ON app.member(profile_media_id) WHERE profile_media_id IS NOT NULL;
COMMENT ON COLUMN app.member.nickname IS '랭킹과 제보한 가게 정보에 보이는 이름. 비어 있으면 가입을 마치지 않은 계정이다';

-- 프로필 사진은 제보 증빙과 공개 규칙·보관 기간이 달라 용도를 나눈다.
ALTER TABLE app.media ADD COLUMN purpose varchar(10) NOT NULL DEFAULT 'EVIDENCE'
    CHECK (purpose IN ('EVIDENCE', 'AVATAR'));
ALTER TABLE app.media ADD CONSTRAINT media_avatar_not_evidence_public
    CHECK (purpose = 'EVIDENCE' OR NOT publicly_visible);
CREATE INDEX media_avatar_attached ON app.media(created_at, id) WHERE purpose = 'AVATAR' AND state = 'ATTACHED';

-- 제보 랭킹은 승인 시각으로 기간을 나눈다.
CREATE INDEX report_review_approved_at ON app.report_review(created_at, report_id) WHERE decision = 'APPROVED';
