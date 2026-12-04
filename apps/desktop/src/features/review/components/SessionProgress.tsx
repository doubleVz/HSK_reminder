import type { ReactElement } from 'react';
import { ArrowLeft, Clock } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Progress } from '@/shared/components/ui/progress';
import type { ReviewSessionMode } from '../types/review.types';

interface SessionProgressProps {
  mode: ReviewSessionMode;
  deckName: string | null;
  completedCount: number;
  totalCount: number;
  strictMode: boolean;
  onSnooze: () => void;
  onExitDeckReview: () => void;
}

export function SessionProgress({
  mode,
  deckName,
  completedCount,
  totalCount,
  strictMode,
  onSnooze,
  onExitDeckReview,
}: SessionProgressProps): ReactElement {
  return (
    <div className="space-y-2">
      {mode === 'deck_all' && deckName && (
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary" className="max-w-xs truncate">
            Ôn tập theo bộ: {deckName}
          </Badge>
          <Button
            variant="ghost"
            size="sm"
            onClick={onExitDeckReview}
            className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại
          </Button>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3">
          <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">
            Tiến độ: {completedCount} / {totalCount} từ
          </span>
          <Progress value={completedCount} max={totalCount} className="h-2 flex-1" />
        </div>

        {mode === 'scheduled' && !strictMode && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onSnooze}
            className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <Clock className="h-3.5 w-3.5" />
            Hoãn 10p
          </Button>
        )}
      </div>
    </div>
  );
}
