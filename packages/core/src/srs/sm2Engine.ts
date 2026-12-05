import type { HintLevel, VocabSrsStatus } from '../types/domain.types';

export const DEFAULT_EASE_FACTOR = 2.5;
export const MIN_EASE_FACTOR = 1.3;
export const MASTERED_INTERVAL_DAYS = 21;
export const DEFAULT_MAX_INTERVAL_DAYS = 365;
export const LAPSE_INTERVAL_DAYS = 0.5;
export const FAST_RESPONSE_THRESHOLD_MS = 4_000;

export interface SrsCalculationOptions {
  /** Maximum interval cap in days. 0 or null disables the ceiling. */
  maxIntervalDays?: number | null;
}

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
  options?: SrsCalculationOptions,
): SrsUpdateResult {
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const nextEaseFactor = Math.max(MIN_EASE_FACTOR, current.easeFactor + delta);
  const rawMaxInterval = options?.maxIntervalDays;
  const maxIntervalDays =
    typeof rawMaxInterval === 'number' && Number.isFinite(rawMaxInterval) && rawMaxInterval > 0
      ? Math.max(1, Math.round(rawMaxInterval))
      : null;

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

    if (maxIntervalDays !== null) {
      intervalDays = Math.min(intervalDays, maxIntervalDays);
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

/**
 * Re-applies a newly configured interval ceiling to an existing SRS track so cards
 * scheduled beyond `maxIntervalDays` immediately return closer (or due now) in the queue.
 */
export function applyMaxIntervalCapToTrack(params: {
  status: VocabSrsStatus;
  intervalDays: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  updatedAt: string;
  maxIntervalDays: number;
  nowMs?: number;
}): { intervalDays: number; nextReviewAt: string } | null {
  if (!Number.isFinite(params.maxIntervalDays) || params.maxIntervalDays <= 0) {
    return null;
  }
  if (params.status === 'new') {
    return null;
  }

  const capDays = Math.max(1, Math.round(params.maxIntervalDays));
  const nowMs = params.nowMs ?? Date.now();
  const anchorIso = params.lastReviewedAt || params.updatedAt;
  const anchorMs = Date.parse(anchorIso);
  const safeAnchorMs = Number.isFinite(anchorMs) ? anchorMs : nowMs;
  const cappedNextReviewMs = safeAnchorMs + capDays * 86_400_000;
  const currentNextMs = params.nextReviewAt ? Date.parse(params.nextReviewAt) : Number.NaN;

  const needsIntervalCap = params.intervalDays > capDays;
  const needsDuePullBack = Number.isFinite(currentNextMs) && currentNextMs > cappedNextReviewMs;

  if (!needsIntervalCap && !needsDuePullBack) {
    return null;
  }

  return {
    intervalDays: Math.min(params.intervalDays, capDays),
    nextReviewAt: new Date(cappedNextReviewMs).toISOString(),
  };
}
