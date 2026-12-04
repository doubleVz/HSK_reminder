export interface QueueCandidate {
  vocabId: string;
  status: 'new' | 'learning' | 'review' | 'mastered';
  nextReviewAt: string;
}

export interface BuildQueueOptions {
  wordsPerSession: number;
  remainingNewWordsToday: number;
  nowIso?: string;
  random?: () => number;
}

export function fisherYatesShuffle<T>(
  items: readonly T[],
  random: () => number = Math.random,
): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

/**
 * Selects overdue cards first (weighted random among oldest due), fills remaining slots
 * with 'new' cards up to daily quota, and shuffles with Fisher-Yates.
 */
export function buildReviewQueue<T extends QueueCandidate>(
  candidates: readonly T[],
  options: BuildQueueOptions,
): T[] {
  const sessionLimit = Math.max(1, options.wordsPerSession);
  const nowIso = options.nowIso ?? new Date().toISOString();
  const random = options.random ?? Math.random;

  const duePool = candidates
    .filter((c) => c.status !== 'new' && c.nextReviewAt <= nowIso)
    .sort((a, b) => a.nextReviewAt.localeCompare(b.nextReviewAt));

  let selected: T[];
  if (duePool.length <= sessionLimit) {
    selected = [...duePool];
  } else {
    const guaranteedCount = Math.floor(sessionLimit / 2);
    const guaranteed = duePool.slice(0, guaranteedCount);
    const remainderPool = fisherYatesShuffle(
      duePool.slice(guaranteedCount, sessionLimit * 2),
      random,
    );
    selected = [
      ...guaranteed,
      ...remainderPool.slice(0, sessionLimit - guaranteedCount),
    ];
  }

  if (selected.length < sessionLimit && options.remainingNewWordsToday > 0) {
    const newPool = fisherYatesShuffle(
      candidates.filter((c) => c.status === 'new'),
      random,
    );
    const needed = Math.min(
      sessionLimit - selected.length,
      options.remainingNewWordsToday,
    );
    selected.push(...newPool.slice(0, needed));
  }

  return fisherYatesShuffle(selected, random);
}

export interface BuildDeckQueueOptions {
  random?: () => number;
}

/**
 * Builds a full-deck practice queue containing every candidate word in the deck
 * regardless of SRS due date, daily quota, or session size limits.
 */
export function buildDeckReviewQueue<T extends QueueCandidate>(
  candidates: readonly T[],
  options: BuildDeckQueueOptions = {},
): T[] {
  if (candidates.length === 0) {
    return [];
  }
  return fisherYatesShuffle(candidates, options.random ?? Math.random);
}
