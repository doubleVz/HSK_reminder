import { useEffect, useRef, type FormEvent, type ReactElement } from 'react';
import { CheckCircle2, Lightbulb } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { cn } from '@/shared/lib/cn';
import type {
  AnswerFeedbackState,
  HintLevel,
  ReviewCardMode,
} from '../types/review.types';

interface MeaningInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onHint: () => void;
  hintLevel: HintLevel;
  feedbackState: AnswerFeedbackState;
  feedbackMessage: string | null;
  shakeNonce: number;
  cardKey: string;
  cardMode: ReviewCardMode;
}

export function MeaningInput({
  value,
  onChange,
  onSubmit,
  onHint,
  hintLevel,
  feedbackState,
  feedbackMessage,
  shakeNonce,
  cardKey,
  cardMode,
}: MeaningInputProps): ReactElement {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, [cardKey]);

  useEffect(() => {
    if (feedbackState === 'wrong' && shakeNonce > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [feedbackState, shakeNonce]);

  const isSuccess =
    feedbackState === 'correct' || feedbackState === 'typo_warning';
  const isWrong = feedbackState === 'wrong';

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form onSubmit={handleFormSubmit} className="w-full space-y-3">
      <div className="space-y-1.5">
        <label
          htmlFor="review-meaning-input"
          className="block text-sm font-medium text-muted-foreground"
        >
          {cardMode === 'image'
            ? 'Nhập nghĩa tiếng Việt, Chữ Hán hoặc Pinyin của ảnh:'
            : 'Nhập nghĩa tiếng Việt:'}
        </label>

        <div key={shakeNonce} className={cn(isWrong && 'animate-shake')}>
          <Input
            ref={inputRef}
            id="review-meaning-input"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              cardMode === 'image'
                ? 'VD: quả táo, 苹果, hoặc pingguo...'
                : 'Gõ nghĩa tiếng Việt...'
            }
            autoComplete="off"
            autoFocus
            readOnly={isSuccess}
            className={cn(
              'h-11 text-base transition-colors',
              isSuccess &&
                'border-emerald-500 ring-2 ring-emerald-500/25 focus-visible:ring-emerald-500',
              isWrong &&
                'border-rose-500 ring-2 ring-rose-500/25 focus-visible:ring-rose-500',
            )}
          />
        </div>

        <div className="min-h-5 text-xs">
          {isSuccess && (
            <p className="flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {feedbackMessage ?? 'Chính xác! Nhấn Enter để tiếp tục.'}
            </p>
          )}
          {isWrong && feedbackMessage && (
            <p className="font-medium text-rose-600 dark:text-rose-400">
              {feedbackMessage}
            </p>
          )}
          {feedbackState === 'idle' && feedbackMessage && (
            <p className="text-amber-600 dark:text-amber-400">
              {feedbackMessage}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onHint}
          disabled={hintLevel >= 3 || isSuccess}
        >
          <Lightbulb className="h-4 w-4" />
          Gợi ý (Ctrl+H)
          {hintLevel > 0 ? ` [${hintLevel}/3]` : ''}
        </Button>

        <Button type="submit" size="sm">
          {isSuccess ? 'Tiếp tục (Enter)' : 'Kiểm tra (Enter)'}
        </Button>
      </div>
    </form>
  );
}
