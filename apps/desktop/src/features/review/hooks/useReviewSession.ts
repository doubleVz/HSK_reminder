import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ROUTES, type AppRoute } from '@/shared/constants/routes';
import { useTauriEvent } from '@/shared/hooks/useTauriEvent';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { syncWithCloudNow } from '@/shared/services/desktopSyncService';
import {
  markDeckCycleWordCompleted,
  startDesktopReviewSession,
  submitDesktopReviewAnswer,
} from '../services/reviewRepository';
import {
  completeReviewAndHideWindow,
  openMainImportPage,
  setSchedulerReviewActive,
  snoozeReviewScheduler,
} from '../services/reviewWindowIpc';
import { useReviewStore } from '../stores/reviewStore';
import { useChineseTts } from './useChineseTts';

function playCorrectChime(): void {
  try {
    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1318.5, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Ignore audio errors on restricted devices
  }
}

const ALLOWED_RETURN_ROUTES: ReadonlySet<string> = new Set<AppRoute>([
  ROUTES.DASHBOARD,
  ROUTES.IMPORT,
  ROUTES.SETTINGS,
  ROUTES.AUTH,
]);

export function useReviewSession() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedDeckId = searchParams.get('deckId')?.trim() || undefined;
  const rawLimit = searchParams.get('limit')?.trim();
  const requestedLimit =
    rawLimit && Number.isFinite(Number(rawLimit)) && Number(rawLimit) > 0
      ? Math.floor(Number(rawLimit))
      : null;
  const rawReturnTo = searchParams.get('returnTo')?.trim() || ROUTES.DASHBOARD;
  const returnPath = useMemo(
    () => (ALLOWED_RETURN_ROUTES.has(rawReturnTo) ? rawReturnTo : ROUTES.DASHBOARD),
    [rawReturnTo],
  );

  const [inputValue, setInputValue] = useState('');
  const advanceTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const { speak, isSupported: isTtsSupported, isSpeaking } = useChineseTts();

  const {
    sessionId,
    userId,
    deviceId,
    mode,
    deckId,
    deckName,
    queue,
    totalInitialCards,
    completedCount,
    hintLevel,
    feedbackState,
    feedbackMessage,
    strictMode,
    autoPlayAudio,
    isLoading,
    error,
    shakeNonce,
    setLoading,
    setError,
    initSession,
    revealNextHint,
    evaluateAnswer,
    advanceQueueAfterMatch,
  } = useReviewStore();

  const currentCard = queue[0] ?? null;

  const clearTimers = useCallback((): void => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const loadSession = useCallback(async (): Promise<void> => {
    clearTimers();
    setInputValue('');
    setLoading(true);

    if (!isTauriRuntime()) {
      initSession({
        sessionId: 'web-preview-session',
        userId: 'local_guest',
        deviceId: 'web-preview',
        mode: requestedDeckId ? 'deck_all' : 'scheduled',
        deckId: requestedDeckId,
        deckName: requestedDeckId ? 'Bộ từ đã chọn' : undefined,
        cards: [
          {
            vocabId: 'preview-1',
            cardMode: 'word',
            deckName: 'HSK 1 Mẫu',
            hanzi: '学习',
            traditional: '學習',
            pinyin: 'xué xí',
            meaningVi: 'học tập; học',
            exampleCn: '我每天学习中文。',
            exampleVi: 'Tôi học tiếng Trung mỗi ngày.',
            hskLevel: 1,
            imageData: null,
            currentStatus: 'new',
          },
        ],
        strictMode: false,
        autoPlayAudio: true,
        ignoreVnDiacritics: false,
      });
      return;
    }

    try {
      const session = await startDesktopReviewSession({
        deckId: requestedDeckId,
        limit: requestedLimit,
      });
      initSession(session);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể khởi tạo phiên ôn tập.',
      );
    }
  }, [clearTimers, initSession, requestedDeckId, requestedLimit, setError, setLoading]);

  useEffect(() => {
    void loadSession();
    return () => clearTimers();
  }, [clearTimers, loadSession]);

  useTauriEvent<unknown>('scheduler:trigger-review', () => {
    void loadSession();
  });

  useEffect(() => {
    if (
      autoPlayAudio &&
      currentCard &&
      currentCard.cardMode === 'word' &&
      feedbackState === 'idle'
    ) {
      speak(currentCard.hanzi);
    }
  }, [autoPlayAudio, currentCard, feedbackState, speak]);

  const finishCardTransition = useCallback((): void => {
    clearTimers();
    setInputValue('');
    const isCompleted = advanceQueueAfterMatch();

    if (isCompleted) {
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['vocab'] });
      void queryClient.invalidateQueries({ queryKey: ['review'] });
      void syncWithCloudNow();

      if (mode === 'deck_all') {
        if (isTauriRuntime()) {
          void setSchedulerReviewActive(false);
        }
        closeTimerRef.current = window.setTimeout(() => {
          navigate(returnPath);
        }, 1_500);
      } else {
        closeTimerRef.current = window.setTimeout(() => {
          if (isTauriRuntime()) {
            void completeReviewAndHideWindow();
          } else {
            navigate(ROUTES.DASHBOARD);
          }
        }, 1_500);
      }
    }
  }, [advanceQueueAfterMatch, clearTimers, mode, navigate, queryClient, returnPath]);

  const handleSubmit = useCallback((): void => {
    if (feedbackState === 'correct' || feedbackState === 'typo_warning') {
      finishCardTransition();
      return;
    }

    if (!currentCard || feedbackState === 'completed') {
      return;
    }

    const result = evaluateAnswer(inputValue);
    if (!result.matched || !result.card) {
      return;
    }

    playCorrectChime();

    if (isTauriRuntime()) {
      void submitDesktopReviewAnswer({
        sessionId,
        userId,
        deviceId,
        vocabId: result.card.vocabId,
        cardMode: result.card.cardMode,
        isCorrect: result.passedCleanly,
        hintLevelUsed: result.hintLevelUsed,
        responseTimeMs: result.responseTimeMs,
        isRetryInSession: result.isRetryInSession,
      }).catch((err: unknown) => {
        console.error('Lỗi lưu kết quả ôn tập:', err);
      });

      if (mode === 'deck_all' && deckId && result.passedCleanly) {
        void markDeckCycleWordCompleted(userId, deckId, result.card.vocabId).catch(
          (err: unknown) => {
            console.error('Lỗi lưu tiến độ chu kỳ ôn tập theo bộ:', err);
          },
        );
      }
    }

    advanceTimerRef.current = window.setTimeout(() => {
      finishCardTransition();
    }, 1300);
  }, [
    currentCard,
    deckId,
    deviceId,
    evaluateAnswer,
    feedbackState,
    finishCardTransition,
    inputValue,
    mode,
    sessionId,
    userId,
  ]);

  const handleHint = useCallback((): void => {
    if (!currentCard) return;
    if (feedbackState === 'correct' || feedbackState === 'typo_warning') return;

    const nextLevel = revealNextHint();
    if (nextLevel === 1) {
      speak(currentCard.hanzi);
    }
  }, [currentCard, feedbackState, revealNextHint, speak]);

  const handleSpeak = useCallback((): void => {
    if (currentCard) {
      speak(currentCard.hanzi);
    }
  }, [currentCard, speak]);

  const handleSnooze = useCallback(async (): Promise<void> => {
    if (strictMode) return;
    clearTimers();
    if (isTauriRuntime()) {
      await snoozeReviewScheduler(10);
    } else {
      navigate(ROUTES.DASHBOARD);
    }
  }, [clearTimers, navigate, strictMode]);

  const handleExitDeckReview = useCallback(async (): Promise<void> => {
    clearTimers();
    if (isTauriRuntime()) {
      await setSchedulerReviewActive(false);
    }
    navigate(returnPath);
  }, [clearTimers, navigate, returnPath]);

  const handleOpenImport = useCallback(async (): Promise<void> => {
    clearTimers();
    if (isTauriRuntime()) {
      await openMainImportPage();
    }
    navigate(ROUTES.IMPORT);
  }, [clearTimers, navigate]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        handleHint();
        return;
      }

      if (event.ctrlKey && event.code === 'Space') {
        event.preventDefault();
        handleSpeak();
        return;
      }

      if (
        event.key === 'Enter' &&
        (feedbackState === 'correct' || feedbackState === 'typo_warning')
      ) {
        event.preventDefault();
        finishCardTransition();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [feedbackState, finishCardTransition, handleHint, handleSpeak]);

  return {
    currentCard,
    mode,
    deckName,
    totalInitialCards,
    completedCount,
    hintLevel,
    feedbackState,
    feedbackMessage,
    strictMode,
    isLoading,
    error,
    shakeNonce,
    inputValue,
    setInputValue,
    isTtsSupported,
    isSpeaking,
    handleSubmit,
    handleHint,
    handleSpeak,
    handleSnooze,
    handleExitDeckReview,
    handleOpenImport,
    reloadSession: () => void loadSession(),
  };
}
