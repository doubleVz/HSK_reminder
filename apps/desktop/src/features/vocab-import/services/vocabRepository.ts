import {
  UNIFIED_SCHEMA_STATEMENTS,
  type SqlRow,
  type SqlStatement,
  type SyncOperation,
  type SyncTableName,
} from '@hanzipop/core';
import { desktopStorageAdapter } from '@/shared/adapters/desktopStorageAdapter';
import type {
  BulkImportPayload,
  BulkImportResult,
  CreateOrUpdateVocabPayload,
  DeckItem,
  VocabItem,
  VocabListResponse,
  VocabSrsStatus,
} from '../types/vocabImport.types';

interface PrefRow extends SqlRow {
  value: string;
}

interface DeckRow extends SqlRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  source: string;
  is_active: number;
  created_at: string;
  updated_at: string;
  vocab_count: number;
  due_count: number | null;
}

interface ExistingHanziRow extends SqlRow {
  id: string;
  hanzi: string;
  created_at: string;
  image_data: string | null;
}

interface ExistingVocabIdRow extends SqlRow {
  id: string;
}

interface VocabRow extends SqlRow {
  id: string;
  deck_id: string;
  deck_name: string;
  hanzi: string;
  traditional: string | null;
  pinyin: string;
  meaning_vi: string;
  example_cn: string | null;
  example_vi: string | null;
  hsk_level: number | null;
  image_data: string | null;
  srs_status: string;
  lapses: number;
  updated_at: string;
}

interface CountRow extends SqlRow {
  total: number;
}

interface DeckFullRow extends SqlRow {
  id: string;
  user_id: string;
  name: string;
  description: string;
  source: string;
  is_active: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SrsFullRow extends SqlRow {
  vocab_id: string;
  user_id: string;
  status: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  updated_at: string;
  deleted_at: string | null;
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createOutboxStatement(
  tableName: SyncTableName,
  recordId: string,
  operation: SyncOperation,
  payload: unknown,
  createdAt: string,
): SqlStatement {
  return {
    sql: `INSERT INTO sync_outbox (
            table_name, record_id, operation, payload_json, created_at
          ) VALUES (?, ?, ?, ?, ?)`,
    params: [tableName, recordId, operation, JSON.stringify(payload), createdAt],
  };
}

async function ensureReadyAndGetUserId(): Promise<string> {
  await desktopStorageAdapter.initializeSchema(UNIFIED_SCHEMA_STATEMENTS);
  const rows = await desktopStorageAdapter.query<PrefRow>(
    "SELECT value FROM device_preferences WHERE key = 'active_user_id'",
  );
  const userId = rows[0]?.value?.trim();
  return userId && userId.length > 0 ? userId : 'local_guest';
}

export async function listDecks(): Promise<DeckItem[]> {
  const userId = await ensureReadyAndGetUserId();
  const nowIso = new Date().toISOString();

  const rows = await desktopStorageAdapter.query<DeckRow>(
    `SELECT d.id, d.user_id, d.name, COALESCE(d.description, '') AS description,
            d.source, d.is_active, d.created_at, d.updated_at,
            COUNT(v.id) AS vocab_count,
            SUM(
              (CASE
                WHEN v.id IS NOT NULL AND (s.status = 'new' OR s.next_review_at <= ?)
                THEN 1 ELSE 0
              END) +
              (CASE
                WHEN v.id IS NOT NULL
                  AND v.image_data IS NOT NULL
                  AND TRIM(v.image_data) != ''
                  AND (COALESCE(s.image_status, 'new') = 'new' OR COALESCE(s.image_next_review_at, s.next_review_at) <= ?)
                THEN 1 ELSE 0
              END)
            ) AS due_count
     FROM decks d
     LEFT JOIN vocabularies v ON v.deck_id = d.id AND v.deleted_at IS NULL
     LEFT JOIN srs_progress s ON s.vocab_id = v.id AND s.deleted_at IS NULL
     WHERE d.user_id = ? AND d.deleted_at IS NULL
     GROUP BY d.id
     ORDER BY d.created_at DESC`,
    [nowIso, nowIso, userId],
  );

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    source: row.source,
    isActive: Number(row.is_active) !== 0,
    vocabCount: Number(row.vocab_count),
    dueCount: Number(row.due_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function toggleDeckActive(
  deckId: string,
  isActive: boolean,
): Promise<void> {
  const userId = await ensureReadyAndGetUserId();
  const nowIso = new Date().toISOString();

  const rows = await desktopStorageAdapter.query<DeckFullRow>(
    `SELECT id, user_id, name, COALESCE(description, '') AS description,
            source, is_active, created_at, updated_at, deleted_at
     FROM decks
     WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
    [deckId, userId],
  );

  const deck = rows[0];
  if (!deck) {
    throw new Error('Không tìm thấy bộ từ vựng để cập nhật.');
  }

  const nextActive = isActive ? 1 : 0;
  const updatedDeck = {
    ...deck,
    is_active: nextActive,
    updated_at: nowIso,
  };

  await desktopStorageAdapter.executeBatch([
    {
      sql: 'UPDATE decks SET is_active = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      params: [nextActive, nowIso, deckId, userId],
    },
    createOutboxStatement('decks', deckId, 'upsert', updatedDeck, nowIso),
  ]);
}

export async function deleteDeck(deckId: string): Promise<void> {
  const userId = await ensureReadyAndGetUserId();
  const nowIso = new Date().toISOString();

  const deckRows = await desktopStorageAdapter.query<DeckFullRow>(
    `SELECT id, user_id, name, COALESCE(description, '') AS description,
            source, is_active, created_at, updated_at, deleted_at
     FROM decks
     WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
    [deckId, userId],
  );

  const deck = deckRows[0];
  if (!deck) {
    throw new Error('Không tìm thấy bộ từ vựng để xóa.');
  }

  const vocabRows = await desktopStorageAdapter.query<ExistingVocabIdRow>(
    `SELECT id FROM vocabularies
     WHERE deck_id = ? AND user_id = ? AND deleted_at IS NULL`,
    [deckId, userId],
  );

  const statements: SqlStatement[] = [
    {
      sql: `UPDATE decks SET deleted_at = ?, updated_at = ?
            WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      params: [nowIso, nowIso, deckId, userId],
    },
    createOutboxStatement(
      'decks',
      deckId,
      'delete',
      { ...deck, updated_at: nowIso, deleted_at: nowIso },
      nowIso,
    ),
    {
      sql: `UPDATE vocabularies SET deleted_at = ?, updated_at = ?
            WHERE deck_id = ? AND user_id = ? AND deleted_at IS NULL`,
      params: [nowIso, nowIso, deckId, userId],
    },
    {
      sql: `UPDATE srs_progress SET deleted_at = ?, updated_at = ?
            WHERE user_id = ? AND deleted_at IS NULL
              AND vocab_id IN (SELECT id FROM vocabularies WHERE deck_id = ?)`,
      params: [nowIso, nowIso, userId, deckId],
    },
  ];

  for (const vocab of vocabRows) {
    statements.push(
      createOutboxStatement(
        'vocabularies',
        vocab.id,
        'delete',
        { id: vocab.id, user_id: userId, updated_at: nowIso, deleted_at: nowIso },
        nowIso,
      ),
      createOutboxStatement(
        'srs_progress',
        vocab.id,
        'delete',
        {
          vocab_id: vocab.id,
          user_id: userId,
          updated_at: nowIso,
          deleted_at: nowIso,
        },
        nowIso,
      ),
    );
  }

  await desktopStorageAdapter.executeBatch(statements);
}

export async function bulkImportVocab(
  payload: BulkImportPayload,
): Promise<BulkImportResult> {
  if (payload.items.length === 0) {
    throw new Error('Danh sách từ vựng cần import đang trống.');
  }

  const userId = await ensureReadyAndGetUserId();
  const nowIso = new Date().toISOString();
  const statements: SqlStatement[] = [];

  let targetDeckId = payload.deckId?.trim() || '';
  let targetDeckName = '';

  if (targetDeckId) {
    const existingDecks = await desktopStorageAdapter.query<DeckFullRow>(
      `SELECT id, user_id, name, COALESCE(description, '') AS description,
              source, is_active, created_at, updated_at, deleted_at
       FROM decks
       WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      [targetDeckId, userId],
    );
    const existing = existingDecks[0];
    if (!existing) {
      throw new Error('Bộ từ vựng đã chọn không tồn tại.');
    }
    targetDeckName = existing.name;
    statements.push(
      {
        sql: 'UPDATE decks SET updated_at = ? WHERE id = ? AND user_id = ?',
        params: [nowIso, targetDeckId, userId],
      },
      createOutboxStatement(
        'decks',
        targetDeckId,
        'upsert',
        { ...existing, updated_at: nowIso },
        nowIso,
      ),
    );
  } else {
    const newName = payload.newDeckName?.trim() || '';
    if (!newName) {
      throw new Error('Vui lòng nhập tên cho bộ từ vựng mới.');
    }
    targetDeckId = createUuid();
    targetDeckName = newName;
    const description = payload.newDeckDescription?.trim() || '';
    const source = payload.source === 'preset_hsk' ? 'preset_hsk' : 'user';

    const newDeck = {
      id: targetDeckId,
      user_id: userId,
      name: targetDeckName,
      description,
      source,
      is_active: 1,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };

    statements.push(
      {
        sql: `INSERT INTO decks (
                id, user_id, name, description, source, is_active, created_at, updated_at, deleted_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        params: [
          newDeck.id,
          newDeck.user_id,
          newDeck.name,
          newDeck.description,
          newDeck.source,
          newDeck.is_active,
          newDeck.created_at,
          newDeck.updated_at,
        ],
      },
      createOutboxStatement('decks', targetDeckId, 'upsert', newDeck, nowIso),
    );
  }

  const existingRows = await desktopStorageAdapter.query<ExistingHanziRow>(
    `SELECT id, hanzi, created_at, image_data FROM vocabularies
     WHERE deck_id = ? AND user_id = ? AND deleted_at IS NULL`,
    [targetDeckId, userId],
  );
  const existingMap = new Map<
    string,
    { id: string; createdAt: string; imageData: string | null }
  >();
  for (const row of existingRows) {
    existingMap.set(row.hanzi, {
      id: row.id,
      createdAt: row.created_at,
      imageData: row.image_data,
    });
  }

  let insertedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  for (const item of payload.items) {
    const hanzi = item.hanzi.trim();
    const meaningVi = item.meaningVi.trim();
    if (!hanzi || !meaningVi) {
      skippedCount += 1;
      continue;
    }

    const pinyin = item.pinyin.trim();
    const traditional = item.traditional?.trim() || null;
    const exampleCn = item.exampleCn?.trim() || null;
    const exampleVi = item.exampleVi?.trim() || null;
    const hskLevel = item.hskLevel ?? null;
    const incomingImage = item.imageData?.trim() || null;

    const existing = existingMap.get(hanzi);
    if (existing) {
      if (payload.duplicateStrategy === 'skip') {
        skippedCount += 1;
      } else {
        const finalImageData = incomingImage ?? existing.imageData;
        const updatedVocab = {
          id: existing.id,
          deck_id: targetDeckId,
          user_id: userId,
          hanzi,
          traditional,
          pinyin,
          meaning_vi: meaningVi,
          example_cn: exampleCn,
          example_vi: exampleVi,
          hsk_level: hskLevel,
          image_data: finalImageData,
          created_at: existing.createdAt,
          updated_at: nowIso,
          deleted_at: null,
        };
        statements.push(
          {
            sql: `UPDATE vocabularies
                  SET traditional = ?, pinyin = ?, meaning_vi = ?,
                      example_cn = ?, example_vi = ?, hsk_level = ?,
                      image_data = ?, updated_at = ?
                  WHERE id = ? AND user_id = ?`,
            params: [
              traditional,
              pinyin,
              meaningVi,
              exampleCn,
              exampleVi,
              hskLevel,
              finalImageData,
              nowIso,
              existing.id,
              userId,
            ],
          },
          createOutboxStatement(
            'vocabularies',
            existing.id,
            'upsert',
            updatedVocab,
            nowIso,
          ),
        );
        updatedCount += 1;
      }
    } else {
      const vocabId = createUuid();
      const newVocab = {
        id: vocabId,
        deck_id: targetDeckId,
        user_id: userId,
        hanzi,
        traditional,
        pinyin,
        meaning_vi: meaningVi,
        example_cn: exampleCn,
        example_vi: exampleVi,
        hsk_level: hskLevel,
        image_data: incomingImage,
        created_at: nowIso,
        updated_at: nowIso,
        deleted_at: null,
      };
      const newSrs = {
        vocab_id: vocabId,
        user_id: userId,
        status: 'new',
        ease_factor: 2.5,
        interval_days: 0.0,
        repetitions: 0,
        lapses: 0,
        next_review_at: nowIso,
        last_reviewed_at: null,
        image_status: 'new',
        image_ease_factor: 2.5,
        image_interval_days: 0.0,
        image_repetitions: 0,
        image_lapses: 0,
        image_next_review_at: nowIso,
        image_last_reviewed_at: null,
        updated_at: nowIso,
        deleted_at: null,
      };

      statements.push(
        {
          sql: `INSERT INTO vocabularies (
                  id, deck_id, user_id, hanzi, traditional, pinyin,
                  meaning_vi, example_cn, example_vi, hsk_level, image_data,
                  created_at, updated_at, deleted_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
          params: [
            newVocab.id,
            newVocab.deck_id,
            newVocab.user_id,
            newVocab.hanzi,
            newVocab.traditional,
            newVocab.pinyin,
            newVocab.meaning_vi,
            newVocab.example_cn,
            newVocab.example_vi,
            newVocab.hsk_level,
            newVocab.image_data,
            newVocab.created_at,
            newVocab.updated_at,
          ],
        },
        {
          sql: `INSERT INTO srs_progress (
                  vocab_id, user_id, status, ease_factor, interval_days,
                  repetitions, lapses, next_review_at, last_reviewed_at,
                  image_status, image_ease_factor, image_interval_days,
                  image_repetitions, image_lapses, image_next_review_at, image_last_reviewed_at,
                  updated_at, deleted_at
                ) VALUES (?, ?, 'new', 2.5, 0.0, 0, 0, ?, NULL, 'new', 2.5, 0.0, 0, 0, ?, NULL, ?, NULL)`,
          params: [newSrs.vocab_id, newSrs.user_id, nowIso, nowIso, nowIso],
        },
        createOutboxStatement('vocabularies', vocabId, 'upsert', newVocab, nowIso),
        createOutboxStatement('srs_progress', vocabId, 'upsert', newSrs, nowIso),
      );

      existingMap.set(hanzi, {
        id: vocabId,
        createdAt: nowIso,
        imageData: incomingImage,
      });
      insertedCount += 1;
    }
  }

  await desktopStorageAdapter.executeBatch(statements);

  return {
    deckId: targetDeckId,
    deckName: targetDeckName,
    insertedCount,
    updatedCount,
    skippedCount,
  };
}

export async function listVocabItems(params: {
  deckId?: string | null;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<VocabListResponse> {
  const userId = await ensureReadyAndGetUserId();
  const deckFilter = params.deckId?.trim() || null;
  const searchPattern = params.search?.trim() ? `%${params.search.trim()}%` : null;
  const limit = Math.min(500, Math.max(1, params.limit ?? 50));
  const offset = Math.max(0, params.offset ?? 0);

  const countRows = await desktopStorageAdapter.query<CountRow>(
    `SELECT COUNT(*) AS total
     FROM vocabularies v
     INNER JOIN decks d ON d.id = v.deck_id
     WHERE v.user_id = ?
       AND v.deleted_at IS NULL
       AND d.deleted_at IS NULL
       AND (? IS NULL OR v.deck_id = ?)
       AND (? IS NULL OR v.hanzi LIKE ? OR v.pinyin LIKE ? OR v.meaning_vi LIKE ? OR COALESCE(v.traditional, '') LIKE ?)`,
    [
      userId,
      deckFilter,
      deckFilter,
      searchPattern,
      searchPattern,
      searchPattern,
      searchPattern,
      searchPattern,
    ],
  );
  const total = Number(countRows[0]?.total ?? 0);

  const rows = await desktopStorageAdapter.query<VocabRow>(
    `SELECT v.id, v.deck_id, d.name AS deck_name, v.hanzi, v.traditional,
            v.pinyin, v.meaning_vi, v.example_cn, v.example_vi, v.hsk_level, v.image_data,
            COALESCE(s.status, 'new') AS srs_status, COALESCE(s.lapses, 0) AS lapses,
            v.updated_at
     FROM vocabularies v
     INNER JOIN decks d ON d.id = v.deck_id
     LEFT JOIN srs_progress s ON s.vocab_id = v.id AND s.deleted_at IS NULL
     WHERE v.user_id = ?
       AND v.deleted_at IS NULL
       AND d.deleted_at IS NULL
       AND (? IS NULL OR v.deck_id = ?)
       AND (? IS NULL OR v.hanzi LIKE ? OR v.pinyin LIKE ? OR v.meaning_vi LIKE ? OR COALESCE(v.traditional, '') LIKE ?)
     ORDER BY v.updated_at DESC, v.hanzi ASC
     LIMIT ? OFFSET ?`,
    [
      userId,
      deckFilter,
      deckFilter,
      searchPattern,
      searchPattern,
      searchPattern,
      searchPattern,
      searchPattern,
      limit,
      offset,
    ],
  );

  return {
    total,
    items: rows.map((row) => ({
      id: row.id,
      deckId: row.deck_id,
      deckName: row.deck_name,
      hanzi: row.hanzi,
      traditional: row.traditional,
      pinyin: row.pinyin,
      meaningVi: row.meaning_vi,
      exampleCn: row.example_cn,
      exampleVi: row.example_vi,
      hskLevel: row.hsk_level !== null ? Number(row.hsk_level) : null,
      imageData: row.image_data ?? null,
      srsStatus: row.srs_status as VocabSrsStatus,
      lapses: Number(row.lapses),
      updatedAt: row.updated_at,
    })),
  };
}

export async function upsertVocabItem(
  payload: CreateOrUpdateVocabPayload,
): Promise<VocabItem> {
  const hanzi = payload.hanzi.trim();
  const meaningVi = payload.meaningVi.trim();
  if (!hanzi || !meaningVi) {
    throw new Error('Chữ Hán và nghĩa tiếng Việt không được để trống.');
  }

  const userId = await ensureReadyAndGetUserId();
  const nowIso = new Date().toISOString();

  const deckRows = await desktopStorageAdapter.query<{ name: string } & SqlRow>(
    'SELECT name FROM decks WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
    [payload.deckId, userId],
  );
  const deckName = deckRows[0]?.name;
  if (!deckName) {
    throw new Error('Bộ từ vựng không tồn tại.');
  }

  const pinyin = payload.pinyin.trim();
  const traditional = payload.traditional?.trim() || null;
  const exampleCn = payload.exampleCn?.trim() || null;
  const exampleVi = payload.exampleVi?.trim() || null;
  const hskLevel = payload.hskLevel ?? null;
  const imageData = payload.imageData?.trim() || null;

  const existingId = payload.id?.trim() || null;
  const statements: SqlStatement[] = [];
  let vocabId: string;

  if (existingId) {
    vocabId = existingId;
    const prevRows = await desktopStorageAdapter.query<{ created_at: string } & SqlRow>(
      'SELECT created_at FROM vocabularies WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
      [vocabId, userId],
    );
    const createdAt = prevRows[0]?.created_at ?? nowIso;

    const updatedVocab = {
      id: vocabId,
      deck_id: payload.deckId,
      user_id: userId,
      hanzi,
      traditional,
      pinyin,
      meaning_vi: meaningVi,
      example_cn: exampleCn,
      example_vi: exampleVi,
      hsk_level: hskLevel,
      image_data: imageData,
      created_at: createdAt,
      updated_at: nowIso,
      deleted_at: null,
    };

    statements.push(
      {
        sql: `UPDATE vocabularies
              SET deck_id = ?, hanzi = ?, traditional = ?, pinyin = ?,
                  meaning_vi = ?, example_cn = ?, example_vi = ?,
                  hsk_level = ?, image_data = ?, updated_at = ?
              WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
        params: [
          payload.deckId,
          hanzi,
          traditional,
          pinyin,
          meaningVi,
          exampleCn,
          exampleVi,
          hskLevel,
          imageData,
          nowIso,
          vocabId,
          userId,
        ],
      },
      createOutboxStatement('vocabularies', vocabId, 'upsert', updatedVocab, nowIso),
    );

    if (imageData) {
      statements.push({
        sql: `UPDATE srs_progress
              SET image_next_review_at = COALESCE(image_next_review_at, ?),
                  updated_at = ?
              WHERE vocab_id = ? AND user_id = ?`,
        params: [nowIso, nowIso, vocabId, userId],
      });
    }
  } else {
    vocabId = createUuid();
    const newVocab = {
      id: vocabId,
      deck_id: payload.deckId,
      user_id: userId,
      hanzi,
      traditional,
      pinyin,
      meaning_vi: meaningVi,
      example_cn: exampleCn,
      example_vi: exampleVi,
      hsk_level: hskLevel,
      image_data: imageData,
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    };
    const newSrs = {
      vocab_id: vocabId,
      user_id: userId,
      status: 'new',
      ease_factor: 2.5,
      interval_days: 0.0,
      repetitions: 0,
      lapses: 0,
      next_review_at: nowIso,
      last_reviewed_at: null,
      image_status: 'new',
      image_ease_factor: 2.5,
      image_interval_days: 0.0,
      image_repetitions: 0,
      image_lapses: 0,
      image_next_review_at: nowIso,
      image_last_reviewed_at: null,
      updated_at: nowIso,
      deleted_at: null,
    };

    statements.push(
      {
        sql: `INSERT INTO vocabularies (
                id, deck_id, user_id, hanzi, traditional, pinyin,
                meaning_vi, example_cn, example_vi, hsk_level, image_data,
                created_at, updated_at, deleted_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        params: [
          newVocab.id,
          newVocab.deck_id,
          newVocab.user_id,
          newVocab.hanzi,
          newVocab.traditional,
          newVocab.pinyin,
          newVocab.meaning_vi,
          newVocab.example_cn,
          newVocab.example_vi,
          newVocab.hsk_level,
          newVocab.image_data,
          newVocab.created_at,
          newVocab.updated_at,
        ],
      },
      {
        sql: `INSERT INTO srs_progress (
                vocab_id, user_id, status, ease_factor, interval_days,
                repetitions, lapses, next_review_at, last_reviewed_at,
                image_status, image_ease_factor, image_interval_days,
                image_repetitions, image_lapses, image_next_review_at, image_last_reviewed_at,
                updated_at, deleted_at
              ) VALUES (?, ?, 'new', 2.5, 0.0, 0, 0, ?, NULL, 'new', 2.5, 0.0, 0, 0, ?, NULL, ?, NULL)`,
        params: [newSrs.vocab_id, newSrs.user_id, nowIso, nowIso, nowIso],
      },
      createOutboxStatement('vocabularies', vocabId, 'upsert', newVocab, nowIso),
      createOutboxStatement('srs_progress', vocabId, 'upsert', newSrs, nowIso),
    );
  }

  await desktopStorageAdapter.executeBatch(statements);

  const savedRows = await desktopStorageAdapter.query<VocabRow>(
    `SELECT v.id, v.deck_id, ? AS deck_name, v.hanzi, v.traditional, v.pinyin,
            v.meaning_vi, v.example_cn, v.example_vi, v.hsk_level, v.image_data,
            COALESCE(s.status, 'new') AS srs_status, COALESCE(s.lapses, 0) AS lapses,
            v.updated_at
     FROM vocabularies v
     LEFT JOIN srs_progress s ON s.vocab_id = v.id AND s.deleted_at IS NULL
     WHERE v.id = ?`,
    [deckName, vocabId],
  );

  const saved = savedRows[0];
  if (!saved) {
    throw new Error('Không thể đọc lại từ vựng vừa lưu.');
  }

  return {
    id: saved.id,
    deckId: saved.deck_id,
    deckName: saved.deck_name,
    hanzi: saved.hanzi,
    traditional: saved.traditional,
    pinyin: saved.pinyin,
    meaningVi: saved.meaning_vi,
    exampleCn: saved.example_cn,
    exampleVi: saved.example_vi,
    hskLevel: saved.hsk_level !== null ? Number(saved.hsk_level) : null,
    imageData: saved.image_data ?? null,
    srsStatus: saved.srs_status as VocabSrsStatus,
    lapses: Number(saved.lapses),
    updatedAt: saved.updated_at,
  };
}

export async function deleteVocabItem(vocabId: string): Promise<void> {
  const userId = await ensureReadyAndGetUserId();
  const nowIso = new Date().toISOString();

  const existing = await desktopStorageAdapter.query<ExistingVocabIdRow>(
    'SELECT id FROM vocabularies WHERE id = ? AND user_id = ? AND deleted_at IS NULL',
    [vocabId, userId],
  );
  if (existing.length === 0) {
    throw new Error('Không tìm thấy từ vựng để xóa.');
  }

  const srsRows = await desktopStorageAdapter.query<SrsFullRow>(
    `SELECT vocab_id, user_id, status, ease_factor, interval_days,
            repetitions, lapses, next_review_at, last_reviewed_at, updated_at, deleted_at
     FROM srs_progress
     WHERE vocab_id = ? AND user_id = ?`,
    [vocabId, userId],
  );

  const statements: SqlStatement[] = [
    {
      sql: `UPDATE vocabularies SET deleted_at = ?, updated_at = ?
            WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      params: [nowIso, nowIso, vocabId, userId],
    },
    createOutboxStatement(
      'vocabularies',
      vocabId,
      'delete',
      { id: vocabId, user_id: userId, updated_at: nowIso, deleted_at: nowIso },
      nowIso,
    ),
    {
      sql: `UPDATE srs_progress SET deleted_at = ?, updated_at = ?
            WHERE vocab_id = ? AND user_id = ? AND deleted_at IS NULL`,
      params: [nowIso, nowIso, vocabId, userId],
    },
  ];

  if (srsRows[0]) {
    statements.push(
      createOutboxStatement(
        'srs_progress',
        vocabId,
        'delete',
        { ...srsRows[0], updated_at: nowIso, deleted_at: nowIso },
        nowIso,
      ),
    );
  }

  await desktopStorageAdapter.executeBatch(statements);
}

export async function exportDeckVocabItems(deckId: string): Promise<VocabItem[]> {
  const userId = await ensureReadyAndGetUserId();

  const rows = await desktopStorageAdapter.query<VocabRow>(
    `SELECT v.id, v.deck_id, d.name AS deck_name, v.hanzi, v.traditional,
            v.pinyin, v.meaning_vi, v.example_cn, v.example_vi, v.hsk_level, v.image_data,
            COALESCE(s.status, 'new') AS srs_status, COALESCE(s.lapses, 0) AS lapses,
            v.updated_at
     FROM vocabularies v
     INNER JOIN decks d ON d.id = v.deck_id
     LEFT JOIN srs_progress s ON s.vocab_id = v.id AND s.deleted_at IS NULL
     WHERE v.deck_id = ?
       AND v.user_id = ?
       AND v.deleted_at IS NULL
       AND d.deleted_at IS NULL
     ORDER BY v.created_at ASC, v.hanzi ASC`,
    [deckId, userId],
  );

  return rows.map((row) => ({
    id: row.id,
    deckId: row.deck_id,
    deckName: row.deck_name,
    hanzi: row.hanzi,
    traditional: row.traditional,
    pinyin: row.pinyin,
    meaningVi: row.meaning_vi,
    exampleCn: row.example_cn,
    exampleVi: row.example_vi,
    hskLevel: row.hsk_level !== null ? Number(row.hsk_level) : null,
    imageData: row.image_data ?? null,
    srsStatus: row.srs_status as VocabSrsStatus,
    lapses: Number(row.lapses),
    updatedAt: row.updated_at,
  }));
}
