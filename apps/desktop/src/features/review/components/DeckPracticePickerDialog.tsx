import type { ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Play } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog } from '@/shared/components/ui/dialog';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { listReviewableDecks } from '../services/reviewRepository';

interface DeckPracticePickerDialogProps {
  open: boolean;
  onClose: () => void;
  onSelectDeck: (deckId: string) => void;
}

export function DeckPracticePickerDialog({
  open,
  onClose,
  onSelectDeck,
}: DeckPracticePickerDialogProps): ReactElement {
  const { data: decks = [], isLoading } = useQuery({
    queryKey: ['review', 'decks'],
    queryFn: async () => {
      if (!isTauriRuntime()) return [];
      return listReviewableDecks();
    },
    enabled: open,
    staleTime: 0,
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ôn tập theo bộ"
      description="Chọn một bộ từ đã import hoặc bộ HSK để ôn luyện toàn bộ các từ trong bộ đó."
      className="max-w-xl"
    >
      {isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Đang tải danh sách bộ từ...
        </p>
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
                  <Badge variant="secondary">Đến hạn: {deck.dueCount}</Badge>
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
                onClick={() => {
                  onClose();
                  onSelectDeck(deck.id);
                }}
              >
                <Play className="h-3.5 w-3.5" />
                Ôn toàn bộ ({deck.vocabCount})
              </Button>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
