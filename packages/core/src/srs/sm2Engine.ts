import type { HintLevel, VocabSrsStatus } from '../types/domain.types';

export const DEFAULT_EASE_FACTOR = 2.5;
export const MIN_EASE_FACTOR = 1.3;
export const MASTERED_INTERVAL_DAYS = 21;
export const LAPSE_INTERVAL_DAYS = 0.5;
export const FAST_RESPONSE_THRESHOLD_MS = 4_000;

export interface SrsCardState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
}

export interface SrsUpdateResult {
  status: VocabSrsStatus;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  nextReviewAt: string;
}

export type SrsQuality = 1 | 3 | 4 | 5;

export function computeQuality(
  isCorrect: boolean,
  hintLevelUsed: HintLevel,
  responseTimeMs: number,
): SrsQuality {
  if (!isCorrect || hintLevelUsed >= 3) {
    return 1;
  }
  if (hintLevelUsed >= 1) {
    return 3;
  }
  return responseTimeMs <= FAST_RESPONSE_THRESHOLD_MS ? 5 : 4;
}

export function classifySrsStatus(
  intervalDays: number,
  quality: number,
): VocabSrsStatus {
  if (quality < 3) {
    return 'learning';
  }
  return intervalDays >= MASTERED_INTERVAL_DAYS ? 'mastered' : 'review';
}

export function calculateNextSrs(
  current: SrsCardState,
  quality: SrsQuality,
  nowMs: number = Date.now(),
  fuzzRandomUnit: number = Math.random(),
): SrsUpdateResult {
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const nextEaseFactor = Math.max(MIN_EASE_FACTOR, current.easeFactor + delta);

  if (quality >= 3) {
    let intervalDays: number;
    if (current.repetitions === 0) {
      intervalDays = 1;
    } else if (current.repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(current.intervalDays * nextEaseFactor));
    }

    if (intervalDays >= 7) {
      const clamped = Math.min(1, Math.max(0, fuzzRandomUnit));
      const jitter = 0.95 + clamped * 0.1;
      intervalDays = Math.max(7, Math.round(intervalDays * jitter));
    }

    const nextRepetitions = current.repetitions + 1;
    const status = classifySrsStatus(intervalDays, quality);
    const nextReviewAt = new Date(
      nowMs + Math.round(intervalDays * 86_400_000),
    ).toISOString();

    return {
      status,
      easeFactor: nextEaseFactor,
      intervalDays,
      repetitions: nextRepetitions,
      lapses: current.lapses,
      nextReviewAt,
    };
  }

  const nextReviewAt = new Date(
    nowMs + Math.round(LAPSE_INTERVAL_DAYS * 86_400_000),
  ).toISOString();

  return {
    status: 'learning',
    easeFactor: nextEaseFactor,
    intervalDays: LAPSE_INTERVAL_DAYS,
    repetitions: 0,
    lapses: current.lapses + 1,
    nextReviewAt,
  };
}
