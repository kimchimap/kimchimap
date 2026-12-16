-- 읽고 쓰는 코드가 한 번도 없던 표다. 예상과 달리 자료가 있으면 지우지 않고 멈춘다.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM app.labeling_rule) THEN
        RAISE EXCEPTION 'app.labeling_rule에 자료가 있어 삭제를 멈췄습니다.';
    END IF;
END $$;
DROP TABLE app.labeling_rule;
