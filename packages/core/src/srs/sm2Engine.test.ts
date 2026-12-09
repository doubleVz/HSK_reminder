import { describe, expect, it } from 'vitest';
import {
  buildDeckReviewQueue,
  buildReviewQueue,
  fisherYatesShuffle,
} from './queueBuilder';
import {
  applyMaxIntervalCapToTrack,
  calculateNextSrs,
  classifySrsStatus,
  computeQuality,
  MIN_EASE_FACTOR,
} from './sm2Engine';

describe('sm2Engine', () => {
  it('computes quality q in {1, 3, 4, 5} according to behavior rules', () => {
    expect(computeQuality(true, 0, 2_500)).toBe(5);
    expect(computeQuality(true, 0, 4_000)).toBe(5);
    expect(computeQuality(true, 0, 4_001)).toBe(4);
    expect(computeQuality(true, 1, 1_500)).toBe(3);
    expect(computeQuality(true, 2, 1_500)).toBe(3);
    expect(computeQuality(true, 3, 1_500)).toBe(1);
    expect(computeQuality(false, 0, 1_500)).toBe(1);
  });

  it('progresses intervals 1 -> 6 -> round(I * EF) and classifies mastered >= 21 days', () => {
    const nowMs = Date.UTC(2026, 11, 1, 8, 0, 0);

    const step1 = calculateNextSrs(
      { easeFactor: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 },
      5,
      nowMs,
      0.5,
    );
    expect(step1.repetitions).toBe(1);
    expect(step1.intervalDays).toBe(1);
    expect(step1.status).toBe('review');

    const step2 = calculateNextSrs(step1, 4, nowMs, 0.5);
    expect(step2.repetitions).toBe(2);
    expect(step2.intervalDays).toBe(6);
    expect(step2.status).toBe('review');

    const step3 = calculateNextSrs(step2, 5, nowMs, 0.5);
    expect(step3.repetitions).toBe(3);
    expect(step3.intervalDays).toBeGreaterThanOrEqual(15);

    const mastered = calculateNextSrs(
      { easeFactor: 2.5, intervalDays: 10, repetitions: 3, lapses: 0 },
      5,
      nowMs,
      0.5,
    );
    expect(mastered.intervalDays).toBeGreaterThanOrEqual(21);
    expect(mastered.status).toBe('mastered');
    expect(classifySrsStatus(21, 5)).toBe('mastered');
  });

  it('resets repetitions, sets 0.5 day interval, increments lapses on q < 3, and enforces EF floor', () => {
    const nowMs = Date.UTC(2026, 11, 1, 8, 0, 0);
    const lapse = calculateNextSrs(
      { easeFactor: MIN_EASE_FACTOR, intervalDays: 12, repetitions: 4, lapses: 2 },
      1,
      nowMs,
      0.5,
    );

    expect(lapse.repetitions).toBe(0);
    expect(lapse.intervalDays).toBe(0.5);
    expect(lapse.lapses).toBe(3);
    expect(lapse.status).toBe('learning');
    expect(lapse.easeFactor).toBe(MIN_EASE_FACTOR);
  });
});

describe('queueBuilder', () => {
  it('prioritizes due cards, fills remainder with new cards up to quota, and shuffles', () => {
    const candidates = [
      { vocabId: 'due-1', status: 'review' as const, nextReviewAt: '2026-12-01T00:00:00Z' },
      { vocabId: 'due-2', status: 'learning' as const, nextReviewAt: '2026-12-01T01:00:00Z' },
      { vocabId: 'future', status: 'review' as const, nextReviewAt: '2026-12-10T00:00:00Z' },
      { vocabId: 'new-1', status: 'new' as const, nextReviewAt: '2026-12-01T00:00:00Z' },
      { vocabId: 'new-2', status: 'new' as const, nextReviewAt: '2026-12-01T00:00:00Z' },
      { vocabId: 'new-3', status: 'new' as const, nextReviewAt: '2026-12-01T00:00:00Z' },
    ];

    const queue = buildReviewQueue(candidates, {
      wordsPerSession: 4,
      remainingNewWordsToday: 2,
      nowIso: '2026-12-02T00:00:00Z',
      random: () => 0.4,
    });

    const ids = queue.map((c) => c.vocabId);
    expect(ids).toHaveLength(4);
    expect(ids).toContain('due-1');
    expect(ids).toContain('due-2');
    expect(ids).not.toContain('future');
    expect(queue.filter((c) => c.status === 'new')).toHaveLength(2);
  });

  it('preserves all elements in fisherYatesShuffle', () => {
    const input = [1, 2, 3, 4, 5];
    const shuffled = fisherYatesShuffle(input, () => 0.25);
    expect(shuffled).toHaveLength(input.length);
    expect([...shuffled].sort()).toEqual(input);
  });

  it('includes every card regardless of status or future due date in buildDeckReviewQueue', () => {
    const candidates = [
      { vocabId: 'new-1', status: 'new' as const, nextReviewAt: '2026-12-01T00:00:00Z' },
      { vocabId: 'future-1', status: 'review' as const, nextReviewAt: '2099-01-01T00:00:00Z' },
      { vocabId: 'mastered-1', status: 'mastered' as const, nextReviewAt: '2099-06-01T00:00:00Z' },
      { vocabId: 'learning-1', status: 'learning' as const, nextReviewAt: '2026-12-01T00:00:00Z' },
    ];

    const queue = buildDeckReviewQueue(candidates, { random: () => 0.5 });
    const ids = queue.map((c) => c.vocabId);
    expect(ids).toHaveLength(4);
    expect([...ids].sort()).toEqual(['future-1', 'learning-1', 'mastered-1', 'new-1']);
  });

  it('picks one card per word (word or image), excludes completed words until cycle finishes, and respects batch limit', () => {
    const candidates = [
      { vocabId: 'v1', cardMode: 'word' as const, status: 'new' as const, nextReviewAt: '2026-12-01T00:00:00Z' },
      { vocabId: 'v1', cardMode: 'image' as const, status: 'new' as const, nextReviewAt: '2026-12-01T00:00:00Z' },
      { vocabId: 'v2', cardMode: 'word' as const, status: 'review' as const, nextReviewAt: '2099-01-01T00:00:00Z' },
      { vocabId: 'v3', cardMode: 'word' as const, status: 'mastered' as const, nextReviewAt: '2099-01-01T00:00:00Z' },
      { vocabId: 'v3', cardMode: 'image' as const, status: 'mastered' as const, nextReviewAt: '2099-01-01T00:00:00Z' },
    ];

    // v1 already completed in current cycle -> only v2 and v3 remain; limit 1 picks 1 word
    const batch = buildDeckReviewQueue(candidates, {
      completedVocabIds: ['v1'],
      limit: 1,
      random: () => 0.75,
    });
    expect(batch).toHaveLength(1);
    expect(['v2', 'v3']).toContain(batch[0]?.vocabId);

    // When all words are completed -> resets cycle and includes all 3 distinct words (1 card each)
    const resetBatch = buildDeckReviewQueue(candidates, {
      completedVocabIds: ['v1', 'v2', 'v3'],
      random: () => 0.9,
    });
    expect(resetBatch).toHaveLength(3);
    expect(resetBatch.map((c) => c.vocabId).sort()).toEqual(['v1', 'v2', 'v3']);
    expect(resetBatch.find((c) => c.vocabId === 'v1')?.cardMode).toBe('image');
  });

  it('enforces configurable maxIntervalDays cap in calculateNextSrs and recalculates existing tracks', () => {
    const nowMs = Date.UTC(2026, 11, 4, 8, 0, 0);
    const capped = calculateNextSrs(
      { easeFactor: 2.8, intervalDays: 30, repetitions: 4, lapses: 0 },
      5,
      nowMs,
      0.5,
      { maxIntervalDays: 45 },
    );
    expect(capped.intervalDays).toBe(45);
    expect(capped.status).toBe('mastered');

    const uncapped = calculateNextSrs(
      { easeFactor: 2.8, intervalDays: 30, repetitions: 4, lapses: 0 },
      5,
      nowMs,
      0.5,
      { maxIntervalDays: 0 },
    );
    expect(uncapped.intervalDays).toBeGreaterThan(45);

    const recapped = applyMaxIntervalCapToTrack({
      status: 'mastered',
      intervalDays: 120,
      lastReviewedAt: '2026-10-01T00:00:00.000Z',
      nextReviewAt: '2027-01-29T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      maxIntervalDays: 30,
      nowMs,
    });
    expect(recapped).toEqual({
      intervalDays: 30,
      nextReviewAt: '2026-10-31T00:00:00.000Z',
    });
  });
});
