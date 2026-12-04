import { useMemo, useState, type ReactElement } from 'react';
import { BookOpen, Check, Eye, Plus, Search } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import { Dialog } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { useDecksQuery, useVocabMutations } from '../hooks/useVocabManager';
import { SUGGESTED_DECKS } from '../services/suggestedDecks';
import type { SuggestedDeck } from '../types/vocabImport.types';

export function SuggestedDecksTab(): ReactElement {
  const { data: existingDecks = [] } = useDecksQuery();
  const { bulkImportMutation } = useVocabMutations();

  const [previewDeck, setPreviewDeck] = useState<SuggestedDeck | null>(null);
  const [previewSearch, setPreviewSearch] = useState('');
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const installedNames = useMemo(
    () => new Set(existingDecks.map((d) => d.name.trim().toLowerCase())),
    [existingDecks],
  );

  const handleInstallDeck = async (deck: SuggestedDeck): Promise<void> => {
    if (!isTauriRuntime()) {
      setStatusMessage(
        'Chức năng cài bộ từ vào SQLite chỉ khả dụng trong ứng dụng desktop HanziPop.',
      );
      return;
    }

    setInstallingId(deck.id);
    setStatusMessage(null);
    try {
      const result = await bulkImportMutation.mutateAsync({
        newDeckName: deck.name,
        newDeckDescription: deck.description,
        source: 'preset_hsk',
        duplicateStrategy: 'skip',
        items: deck.words,
      });
      setStatusMessage(
        `Đã thêm bộ "${result.deckName}" (${result.insertedCount} từ mới).`,
      );
    } catch (err: unknown) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Không thể thêm bộ từ gợi ý.',
      );
    } finally {
      setInstallingId(null);
    }
  };

  const filteredPreviewWords = useMemo(() => {
    if (!previewDeck) return [];
    const query = previewSearch.trim().toLowerCase();
    if (!query) return previewDeck.words;
    return previewDeck.words.filter(
      (w) =>
        w.hanzi.toLowerCase().includes(query) ||
        w.pinyin.toLowerCase().includes(query) ||
        w.meaningVi.toLowerCase().includes(query),
    );
  }, [previewDeck, previewSearch]);

  return (
    <div className="space-y-4">
      {statusMessage && (
        <div className="rounded-lg border bg-card px-4 py-2.5 text-sm text-foreground">
          {statusMessage}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {SUGGESTED_DECKS.map((deck) => {
          const isInstalled = installedNames.has(deck.name.trim().toLowerCase());
          const isInstalling = installingId === deck.id;

          return (
            <Card key={deck.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <BookOpen className="h-4 w-4 text-primary" />
                      {deck.name}
                    </CardTitle>
                    <CardDescription>{deck.description}</CardDescription>
                  </div>
                  <Badge variant="secondary">{deck.level}</Badge>
                </div>
              </CardHeader>

              <CardContent>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{deck.words.length} từ vựng</Badge>
                  {isInstalled && <Badge variant="success">Đã thêm</Badge>}
                </div>
              </CardContent>

              <CardFooter className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setPreviewSearch('');
                    setPreviewDeck(deck);
                  }}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Xem danh sách
                </Button>

                <Button
                  size="sm"
                  disabled={isInstalled || isInstalling}
                  onClick={() => void handleInstallDeck(deck)}
                >
                  {isInstalled ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Đã thêm vào lộ trình
                    </>
                  ) : isInstalling ? (
                    'Đang thêm...'
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Thêm vào lộ trình học
                    </>
                  )}
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>

      <Dialog
        open={previewDeck !== null}
        onClose={() => setPreviewDeck(null)}
        title={previewDeck ? `${previewDeck.name} (${previewDeck.words.length} từ)` : ''}
        description={previewDeck?.description}
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={previewSearch}
              onChange={(e) => setPreviewSearch(e.target.value)}
              placeholder="Tìm theo Hán tự, Pinyin hoặc nghĩa..."
              className="pl-9"
            />
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Chữ Hán</th>
                  <th className="px-3 py-2">Pinyin</th>
                  <th className="px-3 py-2">Nghĩa tiếng Việt</th>
                  <th className="px-3 py-2">Ví dụ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredPreviewWords.map((word) => (
                  <tr key={word.hanzi}>
                    <td className="px-3 py-2 font-hanzi text-sm font-medium">
                      {word.hanzi}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{word.pinyin}</td>
                    <td className="px-3 py-2">{word.meaningVi}</td>
                    <td className="px-3 py-2 font-hanzi text-muted-foreground">
                      {word.exampleCn || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
