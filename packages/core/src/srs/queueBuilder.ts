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
  /** Optional vocabIds already answered correctly in the current deck cycle. */
  completedVocabIds?: readonly string[] | ReadonlySet<string>;
  /** Optional number of words to pick for this batch; omit or <= 0 for all remaining. */
  limit?: number | null;
  random?: () => number;
}

/**
 * Builds a deck practice queue of distinct words (randomly choosing word or image prompt
 * when a word has an image), excluding words already completed in the current deck cycle
 * until every word in the deck has been reviewed.
 */
export function buildDeckReviewQueue<T extends QueueCandidate>(
  candidates: readonly T[],
  options: BuildDeckQueueOptions = {},
): T[] {
  if (candidates.length === 0) {
    return [];
  }

  const random = options.random ?? Math.random;
  const groupedByVocab = new Map<string, T[]>();
  for (const candidate of candidates) {
    const existing = groupedByVocab.get(candidate.vocabId);
    if (existing) {
      existing.push(candidate);
    } else {
      groupedByVocab.set(candidate.vocabId, [candidate]);
    }
  }

  const completedSet =
    options.completedVocabIds instanceof Set
      ? options.completedVocabIds
      : new Set(options.completedVocabIds ?? []);

  const allGroups = Array.from(groupedByVocab.entries());
  const unreviewedGroups = allGroups.filter(
    ([vocabId]) => !completedSet.has(vocabId),
  );
  const activeGroups = unreviewedGroups.length > 0 ? unreviewedGroups : allGroups;

  const shuffledGroups = fisherYatesShuffle(activeGroups, random);
  const normalizedLimit =
    typeof options.limit === 'number' && Number.isFinite(options.limit)
      ? Math.floor(options.limit)
      : 0;
  const selectedGroups =
    normalizedLimit > 0
      ? shuffledGroups.slice(0, normalizedLimit)
      : shuffledGroups;

  return selectedGroups.map(([, groupCards]) => {
    if (groupCards.length === 1) {
      return groupCards[0];
    }
    const pickedIndex = Math.min(
      groupCards.length - 1,
      Math.floor(random() * groupCards.length),
    );
    return groupCards[pickedIndex] ?? groupCards[0];
  });
}
