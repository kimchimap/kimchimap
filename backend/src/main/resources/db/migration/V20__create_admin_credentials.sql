ALTER TABLE app.member DROP CONSTRAINT member_provider_check;
ALTER TABLE app.member ADD CONSTRAINT member_provider_check CHECK (provider IN ('KAKAO', 'ADMIN'));
CREATE TABLE app.admin_credential (
    member_id uuid PRIMARY KEY REFERENCES app.member,
    password_hash varchar(100) NOT NULL CHECK (password_hash LIKE '$2_$%'),
    otp_secret bytea,
    otp_last_step bigint,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((otp_secret IS NULL) = (otp_last_step IS NULL))
);
COMMENT ON COLUMN app.admin_credential.otp_secret IS '서버 키로 암호화한 OTP 비밀. 비어 있으면 다음 로그인에서 연결한다';
COMMENT ON COLUMN app.admin_credential.otp_last_step IS '마지막으로 받아들인 인증번호의 시간 구간. 같은 번호를 다시 받지 않는다';
