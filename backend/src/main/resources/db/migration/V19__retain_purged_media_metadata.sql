-- 보존 기간이 지난 비공개 사진은 파일만 지우고, 불변 제출본이 가리키는 행은 내용 없는 기록으로 남긴다.
ALTER TABLE app.media DROP CONSTRAINT media_state_check;
ALTER TABLE app.media ADD CONSTRAINT media_state_check
    CHECK (state IN ('TEMPORARY', 'ATTACHED', 'DELETING', 'PURGING', 'PURGED'));
ALTER TABLE app.media ADD COLUMN purged_at timestamptz;
ALTER TABLE app.media ADD CONSTRAINT media_purged_time CHECK ((state = 'PURGED') = (purged_at IS NOT NULL));
CREATE INDEX media_private_attached ON app.media(created_at, id) WHERE state = 'ATTACHED' AND NOT publicly_visible;
CREATE INDEX media_purging ON app.media(created_at, id) WHERE state = 'PURGING';
CREATE INDEX information_report_media_reference ON app.information_report_media(media_id);
CREATE INDEX member_security_history_member ON app.member_security_history(member_id, created_at);
