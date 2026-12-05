import { matchImageAnswer, matchVietnameseAnswer } from '@hanzipop/core';
import { create } from 'zustand';
import type {
  AnswerFeedbackState,
  DesktopReviewSession,
  HintLevel,
  ReviewCardItem,
  ReviewSessionMode,
} from '../types/review.types';

interface ReviewStoreState {
  sessionId: string;
  userId: string;
  deviceId: string;
  mode: ReviewSessionMode;
  deckId: string | null;
  deckName: string | null;
  queue: ReviewCardItem[];
  totalInitialCards: number;
  completedCount: number;
  retriedVocabIds: Record<string, boolean>;
  cardStartedAtMs: number;
  hintLevel: HintLevel;
  wrongAttemptsOnCard: number;
  hadWrongOnCurrentCard: boolean;
  feedbackState: AnswerFeedbackState;
  feedbackMessage: string | null;
  strictMode: boolean;
  autoPlayAudio: boolean;
  ignoreVnDiacritics: boolean;
  isLoading: boolean;
  error: string | null;
  shakeNonce: number;

  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  initSession: (session: DesktopReviewSession) => void;
  revealNextHint: () => HintLevel;
  evaluateAnswer: (userInput: string) => {
    matched: boolean;
    passedCleanly: boolean;
    card: ReviewCardItem | null;
    hintLevelUsed: HintLevel;
    responseTimeMs: number;
    isRetryInSession: boolean;
  };
  advanceQueueAfterMatch: () => boolean;
}

export const useReviewStore = create<ReviewStoreState>((set, get) => ({
  sessionId: '',
  userId: 'local_guest',
  deviceId: 'desktop-windows',
  mode: 'scheduled',
  deckId: null,
  deckName: null,
  queue: [],
  totalInitialCards: 0,
  completedCount: 0,
  retriedVocabIds: {},
  cardStartedAtMs: Date.now(),
  hintLevel: 0,
  wrongAttemptsOnCard: 0,
  hadWrongOnCurrentCard: false,
  feedbackState: 'idle',
  feedbackMessage: null,
  strictMode: false,
  autoPlayAudio: true,
  ignoreVnDiacritics: false,
  isLoading: false,
  error: null,
  shakeNonce: 0,

  setLoading: (isLoading) => set({ isLoading }),

  setError: (error) => set({ error, isLoading: false }),

  initSession: (session) =>
    set({
      sessionId: session.sessionId,
      userId: session.userId,
      deviceId: session.deviceId,
      mode: session.mode,
      deckId: session.deckId ?? null,
      deckName: session.deckName ?? null,
      queue: session.cards,
      totalInitialCards: session.cards.length,
      completedCount: 0,
      retriedVocabIds: {},
      cardStartedAtMs: Date.now(),
      hintLevel: 0,
      wrongAttemptsOnCard: 0,
      hadWrongOnCurrentCard: false,
      feedbackState: 'idle',
      feedbackMessage: null,
      strictMode: session.strictMode,
      autoPlayAudio: session.autoPlayAudio,
      ignoreVnDiacritics: session.ignoreVnDiacritics,
      isLoading: false,
      error: null,
      shakeNonce: 0,
    }),

  revealNextHint: () => {
    const current = get().hintLevel;
    const next = (current < 3 ? current + 1 : 3) as HintLevel;
    set({
      hintLevel: next,
      feedbackState: get().feedbackState === 'wrong' ? 'idle' : get().feedbackState,
      feedbackMessage:
        next === 3
          ? 'Đã mở đáp án — hãy gõ lại đúng nghĩa để tiếp tục.'
          : get().feedbackMessage,
    });
    return next;
  },

  evaluateAnswer: (userInput) => {
    const state = get();
    const currentCard = state.queue[0] ?? null;

    if (!currentCard) {
      return {
        matched: false,
        passedCleanly: false,
        card: null,
        hintLevelUsed: state.hintLevel,
        responseTimeMs: 0,
        isRetryInSession: false,
      };
    }

    const match =
      currentCard.cardMode === 'image'
        ? matchImageAnswer(userInput, {
            hanzi: currentCard.hanzi,
            traditional: currentCard.traditional,
            pinyin: currentCard.pinyin,
            meaningVi: currentCard.meaningVi,
            ignoreVnDiacritics: state.ignoreVnDiacritics,
          })
        : matchVietnameseAnswer(
            userInput,
            currentCard.meaningVi,
            state.ignoreVnDiacritics,
          );

    const cardRetryKey = `${currentCard.vocabId}:${currentCard.cardMode}`;

    if (!match.isMatch) {
      const nextWrong = state.wrongAttemptsOnCard + 1;
      const autoHintLevel: HintLevel =
        nextWrong >= 2 && state.hintLevel < 1 ? 1 : state.hintLevel;

      set({
        wrongAttemptsOnCard: nextWrong,
        hadWrongOnCurrentCard: true,
        hintLevel: autoHintLevel,
        feedbackState: 'wrong',
        feedbackMessage:
          nextWrong >= 2
            ? currentCard.cardMode === 'image'
              ? 'Chưa chính xác, đã tự động mở Gợi ý cấp 1 (Chữ Hán & Pinyin).'
              : 'Chưa chính xác, đã tự động mở Gợi ý cấp 1 (Pinyin).'
            : 'Chưa chính xác, thử lại hoặc bấm Gợi ý (Ctrl+H)',
        shakeNonce: state.shakeNonce + 1,
      });

      return {
        matched: false,
        passedCleanly: false,
        card: currentCard,
        hintLevelUsed: autoHintLevel,
        responseTimeMs: Math.max(0, Date.now() - state.cardStartedAtMs),
        isRetryInSession: Boolean(state.retriedVocabIds[cardRetryKey]),
      };
    }

    const responseTimeMs = Math.max(0, Date.now() - state.cardStartedAtMs);
    const isRetryInSession = Boolean(state.retriedVocabIds[cardRetryKey]);
    const passedCleanly = !state.hadWrongOnCurrentCard && state.hintLevel < 3;

    const feedbackState: AnswerFeedbackState =
      match.matchType === 'typo_warning' ? 'typo_warning' : 'correct';
    const feedbackMessage =
      match.matchType === 'typo_warning' && match.matchedMeaning
        ? `Đúng (lưu ý chính tả: ${match.matchedMeaning})`
        : null;

    set({
      feedbackState,
      feedbackMessage,
    });

    return {
      matched: true,
      passedCleanly,
      card: currentCard,
      hintLevelUsed: state.hintLevel,
      responseTimeMs,
      isRetryInSession,
    };
  },

  advanceQueueAfterMatch: () => {
    const state = get();
    const currentCard = state.queue[0];
    if (!currentCard) {
      set({ feedbackState: 'completed' });
      return true;
    }

    const rest = state.queue.slice(1);
    const passedCleanly = !state.hadWrongOnCurrentCard && state.hintLevel < 3;
    const cardRetryKey = `${currentCard.vocabId}:${currentCard.cardMode}`;

    if (passedCleanly) {
      const nextCompleted = state.completedCount + 1;
      const isDone = rest.length === 0;
      set({
        queue: rest,
        completedCount: nextCompleted,
        cardStartedAtMs: Date.now(),
        hintLevel: 0,
        wrongAttemptsOnCard: 0,
        hadWrongOnCurrentCard: false,
        feedbackState: isDone ? 'completed' : 'idle',
        feedbackMessage: null,
      });
      return isDone;
    }

    set({
      queue: [...rest, currentCard],
      retriedVocabIds: {
        ...state.retriedVocabIds,
        [cardRetryKey]: true,
      },
      cardStartedAtMs: Date.now(),
      hintLevel: 0,
      wrongAttemptsOnCard: 0,
      hadWrongOnCurrentCard: false,
      feedbackState: 'idle',
      feedbackMessage: null,
    });
    return false;
  },
}));
