import type { ReactElement } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import type { LeechVocab } from '../types/dashboard.types';

interface LeechesListProps {
  leeches: LeechVocab[];
}

export function LeechesList({ leeches }: LeechesListProps): ReactElement {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          Từ hay quên nhất (Leeches)
        </CardTitle>
        <CardDescription>
          Top 10 từ có số lần quên nhiều nhất để bạn chú ý ôn kỹ hơn.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {leeches.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Chưa có từ nào bị đánh dấu quên.
          </p>
        ) : (
          <div className="divide-y rounded-lg border">
            {leeches.map((item) => (
              <div
                key={item.vocabId}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
              >
                <div className="flex items-baseline gap-3">
                  <span className="font-hanzi text-base font-bold">
                    {item.hanzi}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {item.pinyin}
                  </span>
                  <span className="text-foreground">{item.meaningVi}</span>
                </div>

                <div className="flex items-center gap-2">
                  <Badge variant="outline">{item.deckName}</Badge>
                  <Badge variant="destructive">Quên {item.lapses} lần</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
