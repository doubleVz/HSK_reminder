import type { ReactElement } from 'react';
import { Volume2 } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import type { ReviewCardItem } from '../types/review.types';

interface VocabCardProps {
  card: ReviewCardItem;
  isSpeaking: boolean;
  isTtsSupported: boolean;
  onSpeak: () => void;
}

export function VocabCard({
  card,
  isSpeaking,
  isTtsSupported,
  onSpeak,
}: VocabCardProps): ReactElement {
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="font-hanzi text-7xl font-bold tracking-wider text-foreground select-none sm:text-[80px]">
        {card.hanzi}
      </div>

      {card.traditional && card.traditional !== card.hanzi && (
        <p className="font-hanzi text-sm text-muted-foreground">
          Phồn thể: {card.traditional}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2">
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

        {card.hskLevel ? (
          <Badge variant="secondary">HSK {card.hskLevel}</Badge>
        ) : null}

        <Badge variant="outline">Bộ: {card.deckName}</Badge>
      </div>
    </div>
  );
}
