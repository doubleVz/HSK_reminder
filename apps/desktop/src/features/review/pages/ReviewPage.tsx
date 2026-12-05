import type { ReactElement } from 'react';
import { ArrowLeft, BookPlus, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Card, CardContent } from '@/shared/components/ui/card';
import { HintPanel } from '../components/HintPanel';
import { MeaningInput } from '../components/MeaningInput';
import { SessionProgress } from '../components/SessionProgress';
import { VocabCard } from '../components/VocabCard';
import { useReviewSession } from '../hooks/useReviewSession';

export function ReviewPage(): ReactElement {
  const {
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
    reloadSession,
  } = useReviewSession();

  if (isLoading) {
    return (
      <Card className="w-full max-w-lg shadow-sm">
        <CardContent className="flex flex-col items-center justify-center gap-3 py-16">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">
            Đang chuẩn bị phiên ôn tập...
          </p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="w-full max-w-lg shadow-sm">
        <CardContent className="flex flex-col items-center gap-4 py-12 text-center">
          <p className="text-sm font-medium text-destructive">{error}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={reloadSession}>
              <RefreshCw className="h-4 w-4" />
              Thử lại
            </Button>
            <Button size="sm" onClick={() => void handleOpenImport()}>
              Về Dashboard
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (feedbackState === 'completed') {
    return (
      <Card className="w-full max-w-lg border-emerald-500/40 shadow-sm">
        <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold">
              {mode === 'deck_all' && deckName
                ? `Hoàn thành bộ "${deckName}"!`
                : 'Hoàn thành phiên ôn tập!'}
            </h2>
            <p className="text-sm text-muted-foreground">
              Bạn đã trả lời đúng {totalInitialCards} / {totalInitialCards} từ.{' '}
              {mode === 'deck_all'
                ? 'Đang quay lại màn hình chính...'
                : 'Cửa sổ sẽ tự động ẩn xuống System Tray.'}
            </p>
          </div>
          {mode === 'deck_all' && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleExitDeckReview()}
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại ngay
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  if (!currentCard) {
    return (
      <Card className="w-full max-w-lg shadow-sm">
        <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold">
              {mode === 'deck_all'
                ? `Bộ "${deckName ?? ''}" chưa có từ vựng nào`
                : 'Chưa có từ nào đến hạn ôn tập'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {mode === 'deck_all'
                ? 'Hãy thêm hoặc import thêm từ vựng vào bộ này rồi bắt đầu ôn tập lại.'
                : 'Hãy nhập từ vựng hoặc chọn bộ HSK có sẵn để bắt đầu lịch ôn tập tự động.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {mode === 'deck_all' && (
              <Button
                variant="outline"
                onClick={() => void handleExitDeckReview()}
              >
                <ArrowLeft className="h-4 w-4" />
                Quay lại
              </Button>
            )}
            <Button onClick={() => void handleOpenImport()}>
              <BookPlus className="h-4 w-4" />
              Mở Kho từ &amp; Import
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex w-full max-w-lg flex-col gap-4">
      <SessionProgress
        mode={mode}
        deckName={deckName}
        completedCount={completedCount}
        totalCount={totalInitialCards}
        strictMode={strictMode}
        onSnooze={() => void handleSnooze()}
        onExitDeckReview={() => void handleExitDeckReview()}
      />

      <Card className="border-border/80 shadow-sm">
        <CardContent className="flex flex-col items-center gap-5 py-7">
          <VocabCard
            card={currentCard}
            revealed={
              hintLevel >= 1 ||
              feedbackState === 'correct' ||
              feedbackState === 'typo_warning'
            }
            isSpeaking={isSpeaking}
            isTtsSupported={isTtsSupported}
            onSpeak={handleSpeak}
          />

          <HintPanel
            card={currentCard}
            hintLevel={hintLevel}
            feedbackState={feedbackState}
          />

          <MeaningInput
            value={inputValue}
            onChange={setInputValue}
            onSubmit={handleSubmit}
            onHint={handleHint}
            hintLevel={hintLevel}
            feedbackState={feedbackState}
            feedbackMessage={feedbackMessage}
            shakeNonce={shakeNonce}
            cardKey={`${currentCard.vocabId}:${currentCard.cardMode}`}
            cardMode={currentCard.cardMode}
          />
        </CardContent>
      </Card>
    </div>
  );
}
