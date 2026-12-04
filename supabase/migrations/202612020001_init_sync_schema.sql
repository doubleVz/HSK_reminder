-- HanziPop Multi-Device Offline-First Cursor Delta Sync Schema & RPCs

-- 1. Tables
CREATE TABLE IF NOT EXISTS public.decks (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'user',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    deleted_at TIMESTAMPTZ,
    server_updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    last_modified_by_device TEXT
);

CREATE TABLE IF NOT EXISTS public.vocabularies (
    id TEXT PRIMARY KEY,
    deck_id TEXT NOT NULL REFERENCES public.decks(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    hanzi TEXT NOT NULL,
    traditional TEXT,
    pinyin TEXT NOT NULL DEFAULT '',
    meaning_vi TEXT NOT NULL,
    example_cn TEXT,
    example_vi TEXT,
    hsk_level INTEGER,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    deleted_at TIMESTAMPTZ,
    server_updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    last_modified_by_device TEXT
);

CREATE TABLE IF NOT EXISTS public.srs_progress (
    vocab_id TEXT PRIMARY KEY REFERENCES public.vocabularies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'new',
    ease_factor DOUBLE PRECISION NOT NULL DEFAULT 2.5,
    interval_days DOUBLE PRECISION NOT NULL DEFAULT 0,
    repetitions INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0,
    next_review_at TIMESTAMPTZ NOT NULL,
    last_reviewed_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL,
    deleted_at TIMESTAMPTZ,
    server_updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    last_modified_by_device TEXT
);

CREATE TABLE IF NOT EXISTS public.review_logs (
    id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    vocab_id TEXT NOT NULL REFERENCES public.vocabularies(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    quality INTEGER NOT NULL,
    hint_level_used INTEGER NOT NULL DEFAULT 0,
    response_time_ms BIGINT NOT NULL,
    is_correct BOOLEAN NOT NULL,
    reviewed_at TIMESTAMPTZ NOT NULL,
    server_updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    last_modified_by_device TEXT
);

CREATE TABLE IF NOT EXISTS public.user_settings (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    schedule_times_json TEXT NOT NULL DEFAULT '["09:30","14:30","20:00"]',
    schedule_days_json TEXT NOT NULL DEFAULT '[1,2,3,4,5,6,7]',
    words_per_session INTEGER NOT NULL DEFAULT 10,
    new_words_per_day INTEGER NOT NULL DEFAULT 15,
    strict_mode BOOLEAN NOT NULL DEFAULT FALSE,
    ignore_vn_diacritics BOOLEAN NOT NULL DEFAULT FALSE,
    auto_play_audio BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL,
    server_updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    last_modified_by_device TEXT
);

-- Indexes for fast cursor-based delta pull
CREATE INDEX IF NOT EXISTS idx_decks_user_cursor ON public.decks(user_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_vocab_user_cursor ON public.vocabularies(user_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_srs_user_cursor ON public.srs_progress(user_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_logs_user_cursor ON public.review_logs(user_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_settings_user_cursor ON public.user_settings(user_id, server_updated_at);

-- 2. Anti-Clock-Skew Trigger
CREATE OR REPLACE FUNCTION public.set_server_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.server_updated_at = clock_timestamp();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_decks_server_ts ON public.decks;
CREATE TRIGGER trg_decks_server_ts
    BEFORE INSERT OR UPDATE ON public.decks
    FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();

DROP TRIGGER IF EXISTS trg_vocabularies_server_ts ON public.vocabularies;
CREATE TRIGGER trg_vocabularies_server_ts
    BEFORE INSERT OR UPDATE ON public.vocabularies
    FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();

DROP TRIGGER IF EXISTS trg_srs_progress_server_ts ON public.srs_progress;
CREATE TRIGGER trg_srs_progress_server_ts
    BEFORE INSERT OR UPDATE ON public.srs_progress
    FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();

DROP TRIGGER IF EXISTS trg_review_logs_server_ts ON public.review_logs;
CREATE TRIGGER trg_review_logs_server_ts
    BEFORE INSERT OR UPDATE ON public.review_logs
    FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();

DROP TRIGGER IF EXISTS trg_user_settings_server_ts ON public.user_settings;
CREATE TRIGGER trg_user_settings_server_ts
    BEFORE INSERT OR UPDATE ON public.user_settings
    FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();

-- 3. Row Level Security (RLS)
ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vocabularies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.srs_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own decks" ON public.decks;
CREATE POLICY "Users manage own decks" ON public.decks
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own vocabularies" ON public.vocabularies;
CREATE POLICY "Users manage own vocabularies" ON public.vocabularies
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own srs_progress" ON public.srs_progress;
CREATE POLICY "Users manage own srs_progress" ON public.srs_progress
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own review_logs" ON public.review_logs;
CREATE POLICY "Users manage own review_logs" ON public.review_logs
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own user_settings" ON public.user_settings;
CREATE POLICY "Users manage own user_settings" ON public.user_settings
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 4. RPC: sync_push(p_device_id, p_batch)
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
                example_cn, example_vi, hsk_level, created_at, updated_at, deleted_at,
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
                updated_at = EXCLUDED.updated_at,
                deleted_at = EXCLUDED.deleted_at,
                last_modified_by_device = p_device_id
            WHERE EXCLUDED.updated_at >= public.vocabularies.updated_at;

        ELSIF v_table = 'srs_progress' THEN
            INSERT INTO public.srs_progress (
                vocab_id, user_id, status, ease_factor, interval_days,
                repetitions, lapses, next_review_at, last_reviewed_at,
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
                updated_at = EXCLUDED.updated_at,
                deleted_at = EXCLUDED.deleted_at,
                last_modified_by_device = p_device_id
            WHERE COALESCE(EXCLUDED.last_reviewed_at, EXCLUDED.updated_at)
               >= COALESCE(public.srs_progress.last_reviewed_at, public.srs_progress.updated_at);

        ELSIF v_table = 'review_logs' THEN
            INSERT INTO public.review_logs (
                id, user_id, vocab_id, session_id, device_id,
                quality, hint_level_used, response_time_ms, is_correct,
                reviewed_at, last_modified_by_device
            ) VALUES (
                v_payload->>'id',
                v_uid,
                v_payload->>'vocab_id',
                v_payload->>'session_id',
                COALESCE(v_payload->>'device_id', p_device_id),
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
                words_per_session, new_words_per_day, strict_mode,
                ignore_vn_diacritics, auto_play_audio, updated_at,
                last_modified_by_device
            ) VALUES (
                v_uid,
                COALESCE(v_payload->>'schedule_times_json', '["09:30","14:30","20:00"]'),
                COALESCE(v_payload->>'schedule_days_json', '[1,2,3,4,5,6,7]'),
                COALESCE((v_payload->>'words_per_session')::int, 10),
                COALESCE((v_payload->>'new_words_per_day')::int, 15),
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

-- 5. RPC: sync_pull(p_last_pulled_at, p_device_id)
CREATE OR REPLACE FUNCTION public.sync_pull(
    p_last_pulled_at TIMESTAMPTZ,
    p_device_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_next_cursor TIMESTAMPTZ := clock_timestamp();
    v_decks JSONB;
    v_vocabs JSONB;
    v_srs JSONB;
    v_logs JSONB;
    v_settings JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Unauthorized';
    END IF;

    SELECT COALESCE(jsonb_agg(to_jsonb(d)), '[]'::jsonb) INTO v_decks
    FROM public.decks d
    WHERE d.user_id = v_uid
      AND (
          p_last_pulled_at IS NULL
          OR (d.server_updated_at > p_last_pulled_at AND COALESCE(d.last_modified_by_device, '') <> p_device_id)
      );

    SELECT COALESCE(jsonb_agg(to_jsonb(v)), '[]'::jsonb) INTO v_vocabs
    FROM public.vocabularies v
    WHERE v.user_id = v_uid
      AND (
          p_last_pulled_at IS NULL
          OR (v.server_updated_at > p_last_pulled_at AND COALESCE(v.last_modified_by_device, '') <> p_device_id)
      );

    SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::jsonb) INTO v_srs
    FROM public.srs_progress s
    WHERE s.user_id = v_uid
      AND (
          p_last_pulled_at IS NULL
          OR (s.server_updated_at > p_last_pulled_at AND COALESCE(s.last_modified_by_device, '') <> p_device_id)
      );

    SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::jsonb) INTO v_logs
    FROM public.review_logs r
    WHERE r.user_id = v_uid
      AND (
          p_last_pulled_at IS NULL
          OR (r.server_updated_at > p_last_pulled_at AND COALESCE(r.last_modified_by_device, '') <> p_device_id)
      );

    SELECT COALESCE(jsonb_agg(to_jsonb(u)), '[]'::jsonb) INTO v_settings
    FROM public.user_settings u
    WHERE u.user_id = v_uid
      AND (
          p_last_pulled_at IS NULL
          OR (u.server_updated_at > p_last_pulled_at AND COALESCE(u.last_modified_by_device, '') <> p_device_id)
      );

    RETURN jsonb_build_object(
        'changes', jsonb_build_object(
            'decks', v_decks,
            'vocabularies', v_vocabs,
            'srs_progress', v_srs,
            'review_logs', v_logs,
            'user_settings', v_settings
        ),
        'nextCursor', v_next_cursor
    );
END;
$$;
