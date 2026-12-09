import { useEffect, useState, type ReactElement } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, Layers, ListChecks, Play, RotateCcw } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { isTauriRuntime } from '@/shared/lib/tauri';
import {
  listReviewableDecks,
  resetDeckCycleProgress,
} from '../services/reviewRepository';
import type { ReviewableDeckSummary } from '../types/review.types';

interface DeckPracticePickerDialogProps {
  open: boolean;
  onClose: () => void;
  onSelectDeck: (deckId: string, limit?: number | null) => void;
  initialDeckId?: string | null;
}

const PRESET_COUNTS = [5, 10, 20, 30] as const;

export function DeckPracticePickerDialog({
  open,
  onClose,
  onSelectDeck,
  initialDeckId = null,
}: DeckPracticePickerDialogProps): ReactElement {
  const queryClient = useQueryClient();
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(initialDeckId);
  const [customCountInput, setCustomCountInput] = useState<string>('10');
  const [isResetting, setIsResetting] = useState(false);

  const { data: decks = [], isLoading } = useQuery({
    queryKey: ['review', 'decks'],
    queryFn: async () => {
      if (!isTauriRuntime()) return [];
      return listReviewableDecks();
    },
    enabled: open,
    staleTime: 0,
  });

  useEffect(() => {
    if (open) {
      setSelectedDeckId(initialDeckId ?? null);
    }
  }, [initialDeckId, open]);

  const activeDeck: ReviewableDeckSummary | null =
    decks.find((deck) => deck.id === selectedDeckId) ?? null;

  const remainingCount = activeDeck ? activeDeck.remainingInCycleCount : 0;

  useEffect(() => {
    if (!activeDeck) return;
    const defaultCount = Math.min(10, Math.max(1, activeDeck.remainingInCycleCount));
    setCustomCountInput(String(defaultCount));
  }, [activeDeck?.id, activeDeck?.remainingInCycleCount]);

  const parsedCount = Number.parseInt(customCountInput, 10);
  const validCustomCount =
    Number.isFinite(parsedCount) && parsedCount > 0
      ? Math.min(parsedCount, Math.max(1, remainingCount))
      : 0;

  const handleResetCycle = async (deckId: string): Promise<void> => {
    if (!isTauriRuntime()) return;
    setIsResetting(true);
    try {
      await resetDeckCycleProgress(deckId);
      await queryClient.invalidateQueries({ queryKey: ['review', 'decks'] });
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ôn tập theo bộ"
      description={
        activeDeck
          ? 'Chọn ôn tất cả hoặc nhập số lượng từ muốn ôn trong đợt này.'
          : 'Chọn một bộ từ để bắt đầu ôn tập theo đợt hoặc toàn bộ.'
      }
      className="max-w-xl"
    >
      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Đang tải danh sách bộ từ...
        </p>
      ) : activeDeck ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-4 py-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <BookOpen className="h-4 w-4 shrink-0 text-primary" />
                <span className="font-semibold">{activeDeck.name}</span>
                <Badge variant="outline">Tổng {activeDeck.vocabCount} từ</Badge>
                <Badge variant="secondary">
                  Còn lại: {activeDeck.remainingInCycleCount}/{activeDeck.vocabCount}
                </Badge>
              </div>
              {activeDeck.reviewedInCycleCount > 0 && (
                <p className="text-xs text-muted-foreground">
                  Đã ôn đúng {activeDeck.reviewedInCycleCount} từ trong chu kỳ hiện tại. Các từ đã ôn sẽ không lặp lại cho đến khi ôn hết bộ.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              {activeDeck.reviewedInCycleCount > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={isResetting}
                  onClick={() => void handleResetCycle(activeDeck.id)}
                  title="Đặt lại chu kỳ ôn tập về 0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Đặt lại chu kỳ
                </Button>
              )}
              {!initialDeckId && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedDeckId(null)}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Đổi bộ
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col justify-between gap-3 rounded-lg border p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-medium">
                  <Layers className="h-4 w-4 text-primary" />
                  Ôn tất cả
                </div>
                <p className="text-xs text-muted-foreground">
                  Ôn toàn bộ {activeDeck.remainingInCycleCount} từ chưa ôn trong chu kỳ hiện tại (ngẫu nhiên chữ hoặc ảnh).
                </p>
              </div>
              <Button
                disabled={activeDeck.remainingInCycleCount === 0}
                onClick={() => {
                  onClose();
                  onSelectDeck(activeDeck.id, null);
                }}
              >
                <Play className="h-3.5 w-3.5" />
                Ôn tất cả ({activeDeck.remainingInCycleCount})
              </Button>
            </div>

            <div className="flex flex-col justify-between gap-3 rounded-lg border p-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-medium">
                  <ListChecks className="h-4 w-4 text-primary" />
                  Chọn số lượng từ
                </div>
                <p className="text-xs text-muted-foreground">
                  Chọn số từ muốn ôn trong đợt (tối đa {activeDeck.remainingInCycleCount} từ còn lại).
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_COUNTS.filter((n) => n <= remainingCount).map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      size="sm"
                      variant={validCustomCount === preset ? 'secondary' : 'outline'}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => setCustomCountInput(String(preset))}
                    >
                      {preset} từ
                    </Button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={Math.max(1, remainingCount)}
                    value={customCountInput}
                    onChange={(event) => setCustomCountInput(event.target.value)}
                    className="h-9"
                  />
                </div>
              </div>

              <Button
                variant="secondary"
                disabled={remainingCount === 0 || validCustomCount <= 0}
                onClick={() => {
                  onClose();
                  onSelectDeck(activeDeck.id, validCustomCount);
                }}
              >
                <Play className="h-3.5 w-3.5" />
                Ôn {validCustomCount > 0 ? validCustomCount : 0} từ
              </Button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Mỗi từ có ảnh đính kèm sẽ được chọn ngẫu nhiên hiển thị dạng Chữ Hán hoặc Ảnh. Từ trả lời đúng sẽ được đánh dấu đã ôn và không xuất hiện lại ở các đợt sau cho đến khi bạn ôn hết toàn bộ từ của bộ.
          </p>
        </div>
      ) : decks.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Chưa có bộ từ nào. Hãy vào &quot;Kho từ &amp; Import&quot; để thêm từ vựng trước.
        </p>
      ) : (
        <div className="divide-y rounded-lg border">
          {decks.map((deck) => (
            <div
              key={deck.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <BookOpen className="h-4 w-4 shrink-0 text-primary" />
                  <span className="font-medium">{deck.name}</span>
                  <Badge variant="outline">{deck.vocabCount} từ</Badge>
                  <Badge variant="secondary">
                    Còn lại: {deck.remainingInCycleCount}/{deck.vocabCount}
                  </Badge>
                  {!deck.isActive && <Badge variant="outline">Tạm ẩn</Badge>}
                </div>
                {deck.description && (
                  <p className="truncate text-xs text-muted-foreground">
                    {deck.description}
                  </p>
                )}
              </div>

              <Button
                size="sm"
                disabled={deck.vocabCount === 0}
                onClick={() => setSelectedDeckId(deck.id)}
              >
                <Play className="h-3.5 w-3.5" />
                Chọn chế độ ôn
              </Button>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
