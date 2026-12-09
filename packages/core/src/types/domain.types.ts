export type VocabSrsStatus = 'new' | 'learning' | 'review' | 'mastered';

export type ReviewCardMode = 'word' | 'image';

export type HintLevel = 0 | 1 | 2 | 3;

export type DeckSource = 'user' | 'preset_hsk';

export type SyncTableName =
  | 'decks'
  | 'vocabularies'
  | 'srs_progress'
  | 'review_logs'
  | 'user_settings';

export type SyncOperation = 'upsert' | 'delete';

export interface Deck {
  id: string;
  userId: string;
  name: string;
  description: string;
  source: DeckSource;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Vocabulary {
  id: string;
  deckId: string;
  userId: string;
  hanzi: string;
  traditional: string | null;
  pinyin: string;
  meaningVi: string;
  exampleCn: string | null;
  exampleVi: string | null;
  hskLevel: number | null;
  imageData: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface SrsProgress {
  vocabId: string;
  userId: string;
  status: VocabSrsStatus;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  nextReviewAt: string;
  lastReviewedAt: string | null;
  imageStatus: VocabSrsStatus;
  imageEaseFactor: number;
  imageIntervalDays: number;
  imageRepetitions: number;
  imageLapses: number;
  imageNextReviewAt: string | null;
  imageLastReviewedAt: string | null;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ReviewLog {
  id: string;
  userId: string;
  vocabId: string;
  sessionId: string;
  deviceId: string;
  cardMode: ReviewCardMode;
  quality: number;
  hintLevelUsed: HintLevel;
  responseTimeMs: number;
  isCorrect: boolean;
  reviewedAt: string;
}

export interface SyncedUserSettings {
  userId: string;
  scheduleTimes: string[];
  scheduleDays: number[];
  wordsPerSession: number;
  newWordsPerDay: number;
  maxIntervalDays: number;
  strictMode: boolean;
  ignoreVnDiacritics: boolean;
  autoPlayAudio: boolean;
  updatedAt: string;
}

export type DevicePreferenceKey =
  | 'device_id'
  | 'autostart_windows'
  | 'always_on_top'
  | 'theme'
  | 'last_pulled_cursor'
  | 'active_user_id'
  | 'last_scheduler_trigger_key'
  | 'toggle_window_shortcut';

export interface ReviewCardItem {
  vocabId: string;
  cardMode: ReviewCardMode;
  deckName: string;
  hanzi: string;
  traditional: string | null;
  pinyin: string;
  meaningVi: string;
  exampleCn: string | null;
  exampleVi: string | null;
  hskLevel: number | null;
  imageData: string | null;
  currentStatus: VocabSrsStatus;
}
