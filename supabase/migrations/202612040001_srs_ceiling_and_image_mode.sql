-- Migration: Configurable SRS max interval ceiling & parallel Image Card SRS mode

ALTER TABLE public.vocabularies
    ADD COLUMN IF NOT EXISTS image_data TEXT;

ALTER TABLE public.srs_progress
    ADD COLUMN IF NOT EXISTS image_status TEXT NOT NULL DEFAULT 'new',
    ADD COLUMN IF NOT EXISTS image_ease_factor DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    ADD COLUMN IF NOT EXISTS image_interval_days DOUBLE PRECISION NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS image_repetitions INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS image_lapses INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS image_next_review_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS image_last_reviewed_at TIMESTAMPTZ;

ALTER TABLE public.review_logs
    ADD COLUMN IF NOT EXISTS card_mode TEXT NOT NULL DEFAULT 'word';

ALTER TABLE public.user_settings
    ADD COLUMN IF NOT EXISTS max_interval_days INTEGER NOT NULL DEFAULT 365;

CREATE OR REPLACE FUNCTION public.sync_push(
    p_device_id TEXT,
    p_batch JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_item JSONB;
    v_table TEXT;
    v_payload JSONB;
    v_outbox_id BIGINT;
    v_processed JSONB := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_batch, '[]'::jsonb))
    LOOP
        v_outbox_id := (v_item->>'id')::bigint;
        v_table := v_item->>'tableName';
        v_payload := COALESCE(v_item->'payload', (v_item->>'payloadJson')::jsonb);

        IF v_table = 'decks' THEN
            INSERT INTO public.decks (
                id, user_id, name, description, source, is_active,
                created_at, updated_at, deleted_at, last_modified_by_device
            ) VALUES (
                v_payload->>'id',
                v_uid,
                COALESCE(v_payload->>'name', 'Bộ từ vựng'),
                COALESCE(v_payload->>'description', ''),
                COALESCE(v_payload->>'source', 'user'),
                COALESCE((v_payload->>'is_active')::int, 1) <> 0,
                COALESCE((v_payload->>'created_at')::timestamptz, (v_payload->>'updated_at')::timestamptz, now()),
                (v_payload->>'updated_at')::timestamptz,
                NULLIF(v_payload->>'deleted_at', '')::timestamptz,
                p_device_id
            )
            ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                description = EXCLUDED.description,
                source = EXCLUDED.source,
                is_active = EXCLUDED.is_active,
                updated_at = EXCLUDED.updated_at,
                deleted_at = EXCLUDED.deleted_at,
                last_modified_by_device = p_device_id
            WHERE EXCLUDED.updated_at >= public.decks.updated_at;

        ELSIF v_table = 'vocabularies' THEN
            INSERT INTO public.vocabularies (
                id, deck_id, user_id, hanzi, traditional, pinyin, meaning_vi,
                example_cn, example_vi, hsk_level, image_data, created_at, updated_at, deleted_at,
                last_modified_by_device
            ) VALUES (
                v_payload->>'id',
                v_payload->>'deck_id',
                v_uid,
                COALESCE(v_payload->>'hanzi', ''),
                NULLIF(v_payload->>'traditional', ''),
                COALESCE(v_payload->>'pinyin', ''),
                COALESCE(v_payload->>'meaning_vi', ''),
                NULLIF(v_payload->>'example_cn', ''),
                NULLIF(v_payload->>'example_vi', ''),
                NULLIF(v_payload->>'hsk_level', '')::int,
                NULLIF(v_payload->>'image_data', ''),
                COALESCE((v_payload->>'created_at')::timestamptz, (v_payload->>'updated_at')::timestamptz, now()),
                (v_payload->>'updated_at')::timestamptz,
                NULLIF(v_payload->>'deleted_at', '')::timestamptz,
                p_device_id
            )
            ON CONFLICT (id) DO UPDATE SET
                deck_id = EXCLUDED.deck_id,
                hanzi = EXCLUDED.hanzi,
                traditional = EXCLUDED.traditional,
                pinyin = EXCLUDED.pinyin,
                meaning_vi = EXCLUDED.meaning_vi,
                example_cn = EXCLUDED.example_cn,
                example_vi = EXCLUDED.example_vi,
                hsk_level = EXCLUDED.hsk_level,
                image_data = EXCLUDED.image_data,
                updated_at = EXCLUDED.updated_at,
                deleted_at = EXCLUDED.deleted_at,
                last_modified_by_device = p_device_id
            WHERE EXCLUDED.updated_at >= public.vocabularies.updated_at;

        ELSIF v_table = 'srs_progress' THEN
            INSERT INTO public.srs_progress (
                vocab_id, user_id, status, ease_factor, interval_days,
                repetitions, lapses, next_review_at, last_reviewed_at,
                image_status, image_ease_factor, image_interval_days,
                image_repetitions, image_lapses, image_next_review_at, image_last_reviewed_at,
                updated_at, deleted_at, last_modified_by_device
            ) VALUES (
                v_payload->>'vocab_id',
                v_uid,
                COALESCE(v_payload->>'status', 'new'),
                COALESCE((v_payload->>'ease_factor')::double precision, 2.5),
                COALESCE((v_payload->>'interval_days')::double precision, 0),
                COALESCE((v_payload->>'repetitions')::int, 0),
                COALESCE((v_payload->>'lapses')::int, 0),
                COALESCE((v_payload->>'next_review_at')::timestamptz, (v_payload->>'updated_at')::timestamptz, now()),
                NULLIF(v_payload->>'last_reviewed_at', '')::timestamptz,
                COALESCE(v_payload->>'image_status', 'new'),
                COALESCE((v_payload->>'image_ease_factor')::double precision, 2.5),
                COALESCE((v_payload->>'image_interval_days')::double precision, 0),
                COALESCE((v_payload->>'image_repetitions')::int, 0),
                COALESCE((v_payload->>'image_lapses')::int, 0),
                NULLIF(v_payload->>'image_next_review_at', '')::timestamptz,
                NULLIF(v_payload->>'image_last_reviewed_at', '')::timestamptz,
                (v_payload->>'updated_at')::timestamptz,
                NULLIF(v_payload->>'deleted_at', '')::timestamptz,
                p_device_id
            )
            ON CONFLICT (vocab_id) DO UPDATE SET
                status = EXCLUDED.status,
                ease_factor = EXCLUDED.ease_factor,
                interval_days = EXCLUDED.interval_days,
                repetitions = EXCLUDED.repetitions,
                lapses = GREATEST(public.srs_progress.lapses, EXCLUDED.lapses),
                next_review_at = EXCLUDED.next_review_at,
                last_reviewed_at = EXCLUDED.last_reviewed_at,
                image_status = EXCLUDED.image_status,
                image_ease_factor = EXCLUDED.image_ease_factor,
                image_interval_days = EXCLUDED.image_interval_days,
                image_repetitions = EXCLUDED.image_repetitions,
                image_lapses = GREATEST(public.srs_progress.image_lapses, EXCLUDED.image_lapses),
                image_next_review_at = EXCLUDED.image_next_review_at,
                image_last_reviewed_at = EXCLUDED.image_last_reviewed_at,
                updated_at = EXCLUDED.updated_at,
                deleted_at = EXCLUDED.deleted_at,
                last_modified_by_device = p_device_id
            WHERE GREATEST(
                    COALESCE(EXCLUDED.last_reviewed_at, EXCLUDED.updated_at),
                    COALESCE(EXCLUDED.image_last_reviewed_at, EXCLUDED.updated_at)
                  )
               >= GREATEST(
                    COALESCE(public.srs_progress.last_reviewed_at, public.srs_progress.updated_at),
                    COALESCE(public.srs_progress.image_last_reviewed_at, public.srs_progress.updated_at)
                  );

        ELSIF v_table = 'review_logs' THEN
            INSERT INTO public.review_logs (
                id, user_id, vocab_id, session_id, device_id, card_mode,
                quality, hint_level_used, response_time_ms, is_correct,
                reviewed_at, last_modified_by_device
            ) VALUES (
                v_payload->>'id',
                v_uid,
                v_payload->>'vocab_id',
                v_payload->>'session_id',
                COALESCE(v_payload->>'device_id', p_device_id),
                COALESCE(v_payload->>'card_mode', 'word'),
                (v_payload->>'quality')::int,
                COALESCE((v_payload->>'hint_level_used')::int, 0),
                COALESCE((v_payload->>'response_time_ms')::bigint, 0),
                COALESCE((v_payload->>'is_correct')::int, 0) <> 0,
                (v_payload->>'reviewed_at')::timestamptz,
                p_device_id
            )
            ON CONFLICT (id) DO NOTHING;

        ELSIF v_table = 'user_settings' THEN
            INSERT INTO public.user_settings (
                user_id, schedule_times_json, schedule_days_json,
                words_per_session, new_words_per_day, max_interval_days, strict_mode,
                ignore_vn_diacritics, auto_play_audio, updated_at,
                last_modified_by_device
            ) VALUES (
                v_uid,
                COALESCE(v_payload->>'schedule_times_json', '["09:30","14:30","20:00"]'),
                COALESCE(v_payload->>'schedule_days_json', '[1,2,3,4,5,6,7]'),
                COALESCE((v_payload->>'words_per_session')::int, 10),
                COALESCE((v_payload->>'new_words_per_day')::int, 15),
                COALESCE((v_payload->>'max_interval_days')::int, 365),
                COALESCE((v_payload->>'strict_mode')::int, 0) <> 0,
                COALESCE((v_payload->>'ignore_vn_diacritics')::int, 0) <> 0,
                COALESCE((v_payload->>'auto_play_audio')::int, 1) <> 0,
                (v_payload->>'updated_at')::timestamptz,
                p_device_id
            )
            ON CONFLICT (user_id) DO UPDATE SET
                schedule_times_json = EXCLUDED.schedule_times_json,
                schedule_days_json = EXCLUDED.schedule_days_json,
                words_per_session = EXCLUDED.words_per_session,
                new_words_per_day = EXCLUDED.new_words_per_day,
                max_interval_days = EXCLUDED.max_interval_days,
                strict_mode = EXCLUDED.strict_mode,
                ignore_vn_diacritics = EXCLUDED.ignore_vn_diacritics,
                auto_play_audio = EXCLUDED.auto_play_audio,
                updated_at = EXCLUDED.updated_at,
                last_modified_by_device = p_device_id
            WHERE EXCLUDED.updated_at >= public.user_settings.updated_at;
        END IF;

        v_processed := v_processed || to_jsonb(v_outbox_id);
    END LOOP;

    RETURN v_processed;
END;
$$;
