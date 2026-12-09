import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactElement,
} from 'react';
import {
  Download,
  ImagePlus,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DeckPracticePickerDialog } from '@/features/review';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import { Dialog } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';
import { buildDeckReviewRoute, ROUTES } from '@/shared/constants/routes';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { processAndResizeVocabImage } from '@/shared/utils/imageProcessor';
import {
  useDecksQuery,
  useVocabItemsQuery,
  useVocabMutations,
} from '../hooks/useVocabManager';
import { exportDeckVocabItems } from '../services/vocabRepository';
import type { DeckItem, VocabItem, VocabSrsStatus } from '../types/vocabImport.types';
import { exportDeckToXlsx } from '../utils/fileParsers';

const STATUS_LABELS: Record<VocabSrsStatus, string> = {
  new: 'Chưa học',
  learning: 'Đang học',
  review: 'Đang ôn',
  mastered: 'Đã thuộc',
};

interface WordFormState {
  id: string | null;
  deckId: string;
  hanzi: string;
  traditional: string;
  pinyin: string;
  meaningVi: string;
  exampleCn: string;
  exampleVi: string;
  hskLevel: string;
  imageData: string | null;
}

export function DeckWordManagerTab(): ReactElement {
  const navigate = useNavigate();
  const wordImageInputRef = useRef<HTMLInputElement>(null);
  const { data: decks = [], isLoading: decksLoading } = useDecksQuery();
  const [selectedDeckId, setSelectedDeckId] = useState<string>('');
  const [practiceDeckId, setPracticeDeckId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [pageOffset, setPageOffset] = useState(0);
  const pageSize = 50;

  const { data: vocabList, isLoading: vocabLoading } = useVocabItemsQuery({
    deckId: selectedDeckId || null,
    search,
    limit: pageSize,
    offset: pageOffset,
  });

  const {
    toggleDeckMutation,
    deleteDeckMutation,
    upsertVocabMutation,
    deleteVocabMutation,
  } = useVocabMutations();

  const [editingForm, setEditingForm] = useState<WordFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [exportingDeckId, setExportingDeckId] = useState<string | null>(null);
  const [deckNotice, setDeckNotice] = useState<string | null>(null);

  const handleExportDeckExcel = async (deck: DeckItem): Promise<void> => {
    setDeckNotice(null);
    if (!isTauriRuntime()) {
      setDeckNotice('Xuất Excel bộ từ chỉ khả dụng trên ứng dụng desktop.');
      return;
    }

    setExportingDeckId(deck.id);
    try {
      const deckItems = await exportDeckVocabItems(deck.id);
      if (deckItems.length === 0) {
        setDeckNotice(`Bộ "${deck.name}" chưa có từ vựng nào để xuất.`);
        return;
      }
      exportDeckToXlsx(deck.name, deckItems);
      setDeckNotice(
        `Đã xuất ${deckItems.length} từ của bộ "${deck.name}" ra file Excel (.xlsx).`,
      );
    } catch (err: unknown) {
      setDeckNotice(
        err instanceof Error ? err.message : 'Không thể xuất file Excel.',
      );
    } finally {
      setExportingDeckId(null);
    }
  };

  const openCreateWordDialog = (): void => {
    const defaultDeck = selectedDeckId || decks[0]?.id || '';
    if (!defaultDeck) return;
    setFormError(null);
    setEditingForm({
      id: null,
      deckId: defaultDeck,
      hanzi: '',
      traditional: '',
      pinyin: '',
      meaningVi: '',
      exampleCn: '',
      exampleVi: '',
      hskLevel: '',
      imageData: null,
    });
  };

  const openEditWordDialog = (item: VocabItem): void => {
    setFormError(null);
    setEditingForm({
      id: item.id,
      deckId: item.deckId,
      hanzi: item.hanzi,
      traditional: item.traditional ?? '',
      pinyin: item.pinyin,
      meaningVi: item.meaningVi,
      exampleCn: item.exampleCn ?? '',
      exampleVi: item.exampleVi ?? '',
      hskLevel: item.hskLevel ? String(item.hskLevel) : '',
      imageData: item.imageData ?? null,
    });
  };

  const handleWordImageUpload = async (
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !editingForm) return;
    setFormError(null);

    try {
      const processed = await processAndResizeVocabImage(file);
      setEditingForm((prev) =>
        prev ? { ...prev, imageData: processed.dataUrl } : prev,
      );
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể xử lý ảnh đã chọn.',
      );
    }
  };

  const handleSaveWord = async (
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault();
    if (!editingForm) return;
    setFormError(null);

    const parsedHsk = editingForm.hskLevel.trim()
      ? Number.parseInt(editingForm.hskLevel.trim(), 10)
      : null;

    try {
      await upsertVocabMutation.mutateAsync({
        id: editingForm.id,
        deckId: editingForm.deckId,
        hanzi: editingForm.hanzi.trim(),
        traditional: editingForm.traditional.trim() || null,
        pinyin: editingForm.pinyin.trim(),
        meaningVi: editingForm.meaningVi.trim(),
        exampleCn: editingForm.exampleCn.trim() || null,
        exampleVi: editingForm.exampleVi.trim() || null,
        hskLevel:
          parsedHsk !== null && parsedHsk >= 1 && parsedHsk <= 6
            ? parsedHsk
            : null,
        imageData: editingForm.imageData,
      });
      setEditingForm(null);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể lưu từ vựng.',
      );
    }
  };

  const items = vocabList?.items ?? [];
  const total = vocabList?.total ?? 0;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Danh sách bộ từ vựng</CardTitle>
          <CardDescription>
            Bật/tắt trạng thái &quot;Đang ôn tập&quot; để quyết định bộ từ nào xuất hiện khi đến giờ nhắc.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {decksLoading ? (
            <p className="text-sm text-muted-foreground">Đang tải bộ từ...</p>
          ) : decks.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Chưa có bộ từ nào. Hãy import file hoặc thêm từ Kho từ gợi ý HSK.
            </p>
          ) : (
            <div className="divide-y rounded-lg border">
              {decks.map((deck) => (
                <div
                  key={deck.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{deck.name}</span>
                      <Badge variant="outline">{deck.vocabCount} từ</Badge>
                      <Badge variant="secondary">
                        Đến hạn: {deck.dueCount}
                      </Badge>
                    </div>
                    {deck.description && (
                      <p className="truncate text-xs text-muted-foreground">
                        {deck.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={deck.vocabCount === 0}
                      onClick={() => setPracticeDeckId(deck.id)}
                    >
                      <Play className="h-3.5 w-3.5" />
                      Ôn tập theo bộ
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={
                        deck.vocabCount === 0 || exportingDeckId === deck.id
                      }
                      onClick={() => void handleExportDeckExcel(deck)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {exportingDeckId === deck.id ? 'Đang xuất...' : 'Xuất Excel'}
                    </Button>

                    <Button
                      size="sm"
                      variant={deck.isActive ? 'default' : 'outline'}
                      onClick={() =>
                        void toggleDeckMutation.mutateAsync({
                          deckId: deck.id,
                          isActive: !deck.isActive,
                        })
                      }
                    >
                      {deck.isActive ? 'Đang ôn tập' : 'Tạm ẩn'}
                    </Button>

                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      title="Xóa mềm bộ từ"
                      onClick={() => {
                        if (selectedDeckId === deck.id) {
                          setSelectedDeckId('');
                        }
                        void deleteDeckMutation.mutateAsync(deck.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {deckNotice && (
            <p className="mt-3 text-xs font-medium text-muted-foreground">
              {deckNotice}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">
              Quản lý từng từ vựng ({total})
            </CardTitle>
            <CardDescription>
              Tìm kiếm, thêm từ lẻ hoặc chỉnh sửa nghĩa và ví dụ ghi nhớ.
            </CardDescription>
          </div>

          <Button
            size="sm"
            onClick={openCreateWordDialog}
            disabled={decks.length === 0}
          >
            <Plus className="h-4 w-4" />
            Thêm từ mới
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <select
              value={selectedDeckId}
              onChange={(e) => {
                setSelectedDeckId(e.target.value);
                setPageOffset(0);
              }}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="">Tất cả bộ từ</option>
              {decks.map((deck) => (
                <option key={deck.id} value={deck.id}>
                  {deck.name}
                </option>
              ))}
            </select>

            <div className="relative min-w-52 flex-1">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPageOffset(0);
                }}
                placeholder="Tìm theo Hán tự, Pinyin hoặc nghĩa tiếng Việt..."
                className="pl-9"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Chữ Hán</th>
                  <th className="px-3 py-2">Ảnh</th>
                  <th className="px-3 py-2">Pinyin</th>
                  <th className="px-3 py-2">Nghĩa tiếng Việt</th>
                  <th className="px-3 py-2">Bộ từ</th>
                  <th className="px-3 py-2">Trạng thái</th>
                  <th className="px-3 py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {vocabLoading ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-6 text-center text-muted-foreground"
                    >
                      Đang tải từ vựng...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-3 py-6 text-center text-muted-foreground"
                    >
                      Không tìm thấy từ vựng phù hợp.
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-hanzi text-sm font-semibold">
                        {item.hanzi}
                      </td>
                      <td className="px-3 py-2">
                        {item.imageData ? (
                          <img
                            src={item.imageData}
                            alt={item.hanzi}
                            className="h-8 w-11 rounded border object-cover"
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {item.pinyin || '—'}
                      </td>
                      <td className="px-3 py-2">{item.meaningVi}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {item.deckName}
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            item.srsStatus === 'mastered'
                              ? 'success'
                              : item.srsStatus === 'learning'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {STATUS_LABELS[item.srsStatus]}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7"
                            onClick={() => openEditWordDialog(item)}
                            title="Sửa từ"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={() =>
                              void deleteVocabMutation.mutateAsync(item.id)
                            }
                            title="Xóa mềm từ"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {total > pageSize && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Hiển thị {pageOffset + 1}–{Math.min(pageOffset + pageSize, total)}{' '}
                / {total} từ
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pageOffset === 0}
                  onClick={() =>
                    setPageOffset((prev) => Math.max(0, prev - pageSize))
                  }
                >
                  Trang trước
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pageOffset + pageSize >= total}
                  onClick={() => setPageOffset((prev) => prev + pageSize)}
                >
                  Trang sau
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={editingForm !== null}
        onClose={() => setEditingForm(null)}
        title={editingForm?.id ? 'Chỉnh sửa từ vựng' : 'Thêm từ vựng mới'}
      >
        {editingForm && (
          <form onSubmit={(e) => void handleSaveWord(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  Bộ từ vựng
                </label>
                <select
                  value={editingForm.deckId}
                  onChange={(e) =>
                    setEditingForm({ ...editingForm, deckId: e.target.value })
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                >
                  {decks.map((deck) => (
                    <option key={deck.id} value={deck.id}>
                      {deck.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  Cấp độ HSK (1–6)
                </label>
                <Input
                  value={editingForm.hskLevel}
                  onChange={(e) =>
                    setEditingForm({ ...editingForm, hskLevel: e.target.value })
                  }
                  placeholder="Ví dụ: 1"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  Chữ Hán (Giản thể) *
                </label>
                <Input
                  required
                  value={editingForm.hanzi}
                  onChange={(e) =>
                    setEditingForm({ ...editingForm, hanzi: e.target.value })
                  }
                  placeholder="学习"
                  className="font-hanzi"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  Pinyin
                </label>
                <Input
                  value={editingForm.pinyin}
                  onChange={(e) =>
                    setEditingForm({ ...editingForm, pinyin: e.target.value })
                  }
                  placeholder="xué xí"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">
                Nghĩa tiếng Việt (ngăn cách bằng dấu ;) *
              </label>
              <Input
                required
                value={editingForm.meaningVi}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, meaningVi: e.target.value })
                }
                placeholder="học tập; học"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">
                Câu ví dụ tiếng Trung
              </label>
              <Input
                value={editingForm.exampleCn}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, exampleCn: e.target.value })
                }
                placeholder="我每天学习中文。"
                className="font-hanzi"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-muted-foreground">
                Nghĩa câu ví dụ
              </label>
              <Input
                value={editingForm.exampleVi}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, exampleVi: e.target.value })
                }
                placeholder="Tôi học tiếng Trung mỗi ngày."
              />
            </div>

            <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium">
                    Ảnh minh họa (Tùy chọn — Tự động chuẩn hóa 400×300 px)
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Từ có ảnh sẽ có thêm lịch ôn tập hiển thị ảnh song song với lịch ôn từ.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => wordImageInputRef.current?.click()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {editingForm.imageData ? 'Đổi ảnh' : 'Chọn ảnh'}
                  </Button>
                  {editingForm.imageData && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setEditingForm({ ...editingForm, imageData: null })
                      }
                    >
                      Xóa ảnh
                    </Button>
                  )}
                  <input
                    ref={wordImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleWordImageUpload(e)}
                    className="hidden"
                  />
                </div>
              </div>

              {editingForm.imageData && (
                <img
                  src={editingForm.imageData}
                  alt={editingForm.hanzi || 'Ảnh từ vựng'}
                  className="aspect-[4/3] w-44 rounded-lg border object-cover"
                />
              )}
            </div>

            {formError && (
              <p className="text-xs font-medium text-destructive">{formError}</p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingForm(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={upsertVocabMutation.isPending}>
                {upsertVocabMutation.isPending ? 'Đang lưu...' : 'Lưu thay đổi'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <DeckPracticePickerDialog
        open={Boolean(practiceDeckId)}
        initialDeckId={practiceDeckId}
        onClose={() => setPracticeDeckId(null)}
        onSelectDeck={(deckId, limit) =>
          navigate(buildDeckReviewRoute(deckId, ROUTES.IMPORT, limit))
        }
      />
    </div>
  );
}
