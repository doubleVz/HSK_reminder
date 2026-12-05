import type { ReactElement } from 'react';
import { maskMeaningHint } from '@hanzipop/core';
import type {
  AnswerFeedbackState,
  HintLevel,
  ReviewCardItem,
} from '../types/review.types';

interface HintPanelProps {
  card: ReviewCardItem;
  hintLevel: HintLevel;
  feedbackState: AnswerFeedbackState;
}

export function HintPanel({
  card,
  hintLevel,
  feedbackState,
}: HintPanelProps): ReactElement | null {
  const isCorrectReveal =
    feedbackState === 'correct' || feedbackState === 'typo_warning';

  if (hintLevel === 0 && !isCorrectReveal) {
    return null;
  }

  const maskedMeaning = maskMeaningHint(card.meaningVi);
  const isImageCard = card.cardMode === 'image';

  return (
    <div className="w-full space-y-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
      {(hintLevel >= 1 || isCorrectReveal) && (
        <div className="space-y-1">
          {isImageCard && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Chữ Hán
              </span>
              <span className="font-hanzi text-base font-bold text-foreground">
                {card.hanzi}
                {card.traditional && card.traditional !== card.hanzi
                  ? ` (${card.traditional})`
                  : ''}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Pinyin
            </span>
            <span className="font-semibold text-foreground">{card.pinyin || '—'}</span>
          </div>
        </div>
      )}

      {hintLevel >= 2 && !isCorrectReveal && (
        <div className="space-y-1 border-t pt-2">
          {card.exampleCn && (
            <p className="font-hanzi text-sm text-foreground/90">
              {card.exampleCn}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Gợi ý nghĩa:{' '}
            <span className="font-mono font-medium text-foreground">
              {maskedMeaning}
            </span>
          </p>
        </div>
      )}

      {(hintLevel >= 3 || isCorrectReveal) && (
        <div className="space-y-1 border-t pt-2">
          <p className="font-medium text-emerald-700 dark:text-emerald-400">
            Nghĩa: {card.meaningVi}
          </p>
          {isCorrectReveal && card.exampleCn && (
            <p className="font-hanzi text-xs text-muted-foreground">
              {card.exampleCn}
            </p>
          )}
          {card.exampleVi && (
            <p className="text-xs text-muted-foreground">{card.exampleVi}</p>
          )}
        </div>
      )}
    </div>
  );
}
