import type { SyncOperation, SyncTableName } from '../types/domain.types';

/**
 * Sync contracts for Offline-First Cursor Delta Sync.
 * All `syncEngine` logic and `sync_outbox` processing reside in `packages/core/src/sync/`.
 */

export interface SyncOutboxRecord {
  id: number;
  tableName: SyncTableName;
  recordId: string;
  operation: SyncOperation;
  payloadJson: string;
  createdAt: string;
  retryCount: number;
  lastError: string | null;
}

export interface RemoteDeckRecord {
  id: string;
  user_id: string;
  name: string;
  description: string;
  source: string;
  is_active: boolean | number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface RemoteVocabRecord {
  id: string;
  deck_id: string;
  user_id: string;
  hanzi: string;
  traditional: string | null;
  pinyin: string;
  meaning_vi: string;
  example_cn: string | null;
  example_vi: string | null;
  hsk_level: number | null;
  image_data?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface RemoteSrsRecord {
  vocab_id: string;
  user_id: string;
  status: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  next_review_at: string;
  last_reviewed_at: string | null;
  image_status?: string;
  image_ease_factor?: number;
  image_interval_days?: number;
  image_repetitions?: number;
  image_lapses?: number;
  image_next_review_at?: string | null;
  image_last_reviewed_at?: string | null;
  updated_at: string;
  deleted_at: string | null;
}

export interface RemoteReviewLogRecord {
  id: string;
  user_id: string;
  vocab_id: string;
  session_id: string;
  device_id: string;
  card_mode?: string;
  quality: number;
  hint_level_used: number;
  response_time_ms: number;
  is_correct: boolean | number;
  reviewed_at: string;
}

export interface RemoteUserSettingsRecord {
  user_id: string;
  schedule_times_json: string;
  schedule_days_json: string;
  words_per_session: number;
  new_words_per_day: number;
  max_interval_days?: number;
  strict_mode: boolean | number;
  ignore_vn_diacritics: boolean | number;
  auto_play_audio: boolean | number;
  updated_at: string;
}

export interface SyncChangesBundle {
  decks: RemoteDeckRecord[];
  vocabularies: RemoteVocabRecord[];
  srs_progress: RemoteSrsRecord[];
  review_logs: RemoteReviewLogRecord[];
  user_settings: RemoteUserSettingsRecord[];
}

export interface SyncPullResponse {
  changes: SyncChangesBundle;
  nextCursor: string;
}

export interface SyncTransport {
  pushOutboxBatch(
    deviceId: string,
    batch: readonly SyncOutboxRecord[],
  ): Promise<number[]>;
  pullChanges(
    lastPulledCursor: string | null,
    deviceId: string,
  ): Promise<SyncPullResponse>;
  broadcastSyncPing?(userId: string, senderDeviceId: string): Promise<void>;
}

export interface SyncRunResult {
  skipped: boolean;
  reason?: 'offline' | 'guest_mode';
  pushedCount: number;
  pulledCount: number;
  nextCursor: string | null;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
