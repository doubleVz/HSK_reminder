import type {
  HintLevel,
  ReviewCardItem,
  ReviewCardMode,
  VocabSrsStatus,
} from '@hanzipop/core';

export type { HintLevel, ReviewCardItem, ReviewCardMode, VocabSrsStatus };

export type AnswerFeedbackState =
  | 'idle'
  | 'correct'
  | 'typo_warning'
  | 'wrong'
  | 'completed';

export type ReviewSessionMode = 'scheduled' | 'deck_all';

export interface DesktopReviewSession {
  sessionId: string;
  userId: string;
  deviceId: string;
  mode: ReviewSessionMode;
  deckId?: string;
  deckName?: string;
  cards: ReviewCardItem[];
  strictMode: boolean;
  autoPlayAudio: boolean;
  ignoreVnDiacritics: boolean;
}

export interface ReviewableDeckSummary {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  vocabCount: number;
  dueCount: number;
  reviewedInCycleCount: number;
  remainingInCycleCount: number;
}

export interface SubmitReviewAnswerInput {
  sessionId: string;
  userId: string;
  deviceId: string;
  vocabId: string;
  cardMode: ReviewCardMode;
  isCorrect: boolean;
  hintLevelUsed: HintLevel;
  responseTimeMs: number;
  isRetryInSession: boolean;
}
