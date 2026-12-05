import type { ReactElement } from 'react';
import { ImageIcon, Volume2 } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import type { ReviewCardItem } from '../types/review.types';

interface VocabCardProps {
  card: ReviewCardItem;
  revealed: boolean;
  isSpeaking: boolean;
  isTtsSupported: boolean;
  onSpeak: () => void;
}

export function VocabCard({
  card,
  revealed,
  isSpeaking,
  isTtsSupported,
  onSpeak,
}: VocabCardProps): ReactElement {
  const isImageCard = card.cardMode === 'image' && Boolean(card.imageData);

  return (
    <div className="flex flex-col items-center gap-4">
      {isImageCard && card.imageData ? (
        <div className="flex flex-col items-center gap-3">
          <img
            src={card.imageData}
            alt="Ảnh minh họa từ vựng"
            className="aspect-[4/3] w-72 rounded-xl border bg-white object-cover shadow-xs sm:w-80"
          />
          {revealed && (
            <div className="font-hanzi text-3xl font-bold tracking-wider text-foreground">
              {card.hanzi}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="font-hanzi text-7xl font-bold tracking-wider text-foreground select-none sm:text-[80px]">
            {card.hanzi}
          </div>

          {card.traditional && card.traditional !== card.hanzi && (
            <p className="font-hanzi text-sm text-muted-foreground">
              Phồn thể: {card.traditional}
            </p>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2">
        {(!isImageCard || revealed) && (
          <Button
            variant="outline"
            size="sm"
            onClick={onSpeak}
            disabled={!isTtsSupported}
            title="Nghe phát âm (Ctrl+Space)"
            className={isSpeaking ? 'border-primary text-primary' : ''}
          >
            <Volume2 className="h-4 w-4" />
            Nghe phát âm
          </Button>
        )}

        {isImageCard && (
          <Badge variant="secondary" className="gap-1">
            <ImageIcon className="h-3 w-3" />
            Ôn qua ảnh
          </Badge>
        )}

        {card.hskLevel ? (
          <Badge variant="secondary">HSK {card.hskLevel}</Badge>
        ) : null}

        <Badge variant="outline">Bộ: {card.deckName}</Badge>
      </div>
    </div>
  );
}
