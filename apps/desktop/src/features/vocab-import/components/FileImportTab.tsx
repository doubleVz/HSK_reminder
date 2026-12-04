import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactElement,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Play,
  Upload,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import { Input } from '@/shared/components/ui/input';
import { buildDeckReviewRoute, ROUTES } from '@/shared/constants/routes';
import { cn } from '@/shared/lib/cn';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { useDecksQuery, useVocabMutations } from '../hooks/useVocabManager';
import type {
  BulkImportResult,
  ColumnMapping,
  DuplicateStrategy,
  RawParsedTable,
} from '../types/vocabImport.types';
import {
  autoDetectColumnMapping,
  downloadSampleCsv,
  downloadSampleXlsx,
  parseVocabFile,
  validateMappedRows,
} from '../utils/fileParsers';

interface MappingField {
  key: keyof ColumnMapping;
  label: string;
  required?: boolean;
}

const MAPPING_FIELDS: MappingField[] = [
  { key: 'hanzi', label: 'Chữ Hán (Giản thể)', required: true },
  { key: 'meaningVi', label: 'Nghĩa tiếng Việt', required: true },
  { key: 'pinyin', label: 'Pinyin' },
  { key: 'traditional', label: 'Phồn thể' },
  { key: 'exampleCn', label: 'Ví dụ tiếng Trung' },
  { key: 'exampleVi', label: 'Nghĩa ví dụ' },
  { key: 'hskLevel', label: 'Cấp độ HSK' },
];

export function FileImportTab(): ReactElement {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { data: decks = [] } = useDecksQuery();
  const { bulkImportMutation } = useVocabMutations();

  const [isDragging, setIsDragging] = useState(false);
  const [parsedTable, setParsedTable] = useState<RawParsedTable | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({
    hanzi: '',
    traditional: '',
    pinyin: '',
    meaningVi: '',
    exampleCn: '',
    exampleVi: '',
    hskLevel: '',
  });
  const [parseError, setParseError] = useState<string | null>(null);
  const [targetMode, setTargetMode] = useState<'new' | 'existing'>('new');
  const [selectedDeckId, setSelectedDeckId] = useState<string>('');
  const [newDeckName, setNewDeckName] = useState<string>('');
  const [duplicateStrategy, setDuplicateStrategy] =
    useState<DuplicateStrategy>('skip');
  const [importResult, setImportResult] = useState<BulkImportResult | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleFileSelected = async (file: File): Promise<void> => {
    setParseError(null);
    setImportResult(null);
    setSubmitError(null);

    try {
      const table = await parseVocabFile(file);
      if (table.headers.length === 0 || table.rows.length === 0) {
        setParseError('File không chứa dữ liệu hoặc thiếu dòng tiêu đề.');
        setParsedTable(null);
        return;
      }
      setParsedTable(table);
      setMapping(autoDetectColumnMapping(table.headers));

      const baseName = file.name.replace(/\.[^.]+$/, '').trim();
      if (!newDeckName && baseName) {
        setNewDeckName(baseName);
      }
    } catch (err: unknown) {
      setParseError(
        err instanceof Error ? err.message : 'Không thể đọc file đã chọn.',
      );
      setParsedTable(null);
    }
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleFileSelected(file);
    }
  };

  const validation = useMemo(() => {
    if (!parsedTable) {
      return { validatedRows: [], validEntries: [], invalidCount: 0 };
    }
    return validateMappedRows(parsedTable.rows, mapping);
  }, [parsedTable, mapping]);

  const previewRows = validation.validatedRows.slice(0, 20);

  const handleImportSubmit = async (): Promise<void> => {
    setSubmitError(null);
    setImportResult(null);

    if (!isTauriRuntime()) {
      setSubmitError(
        'Chức năng lưu vào SQLite chỉ khả dụng khi chạy trong ứng dụng desktop HanziPop.',
      );
      return;
    }

    if (validation.validEntries.length === 0) {
      setSubmitError('Không có dòng hợp lệ nào để import.');
      return;
    }

    if (targetMode === 'new' && !newDeckName.trim()) {
      setSubmitError('Vui lòng nhập tên bộ từ vựng mới.');
      return;
    }

    if (targetMode === 'existing' && !selectedDeckId) {
      setSubmitError('Vui lòng chọn bộ từ vựng đích.');
      return;
    }

    try {
      const result = await bulkImportMutation.mutateAsync({
        deckId: targetMode === 'existing' ? selectedDeckId : null,
        newDeckName: targetMode === 'new' ? newDeckName.trim() : null,
        source: 'user',
        duplicateStrategy,
        items: validation.validEntries,
      });
      setImportResult(result);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : 'Không thể lưu dữ liệu vào SQLite.',
      );
    }
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">
              Bước 1: Tải file CSV / Excel / JSON
            </CardTitle>
            <CardDescription>
              Hỗ trợ Unicode tiếng Trung & tiếng Việt đầy đủ (`.csv`, `.xlsx`, `.xls`, `.json`).
            </CardDescription>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={downloadSampleXlsx}>
              <Download className="h-3.5 w-3.5" />
              Tải file mẫu (.xlsx)
            </Button>
            <Button variant="outline" size="sm" onClick={downloadSampleCsv}>
              <Download className="h-3.5 w-3.5" />
              Tải file mẫu (.csv)
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors',
              isDragging
                ? 'border-primary bg-primary/5'
                : 'border-border hover:border-primary/50 hover:bg-muted/40',
            )}
          >
            <Upload className="h-8 w-8 text-muted-foreground" />
            <div className="space-y-1">
              <p className="text-sm font-medium">
                Kéo thả file vào đây hoặc bấm để chọn file từ máy tính
              </p>
              <p className="text-xs text-muted-foreground">
                {parsedTable
                  ? `Đang chọn: ${parsedTable.fileName} (${parsedTable.rows.length} dòng)`
                  : 'Chấp nhận định dạng .csv, .xlsx, .xls, .json'}
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.xls,.json"
              onChange={handleFileInputChange}
              className="hidden"
            />
          </div>

          {parseError && (
            <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {parsedTable && (
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-primary" />
                <h4 className="text-sm font-semibold">
                  Ánh xạ cột dữ liệu (Column Mapping)
                </h4>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {MAPPING_FIELDS.map((field) => (
                  <div key={field.key} className="space-y-1">
                    <label className="block text-xs font-medium text-muted-foreground">
                      {field.label}
                      {field.required ? (
                        <span className="ml-1 text-destructive">*</span>
                      ) : null}
                    </label>
                    <select
                      value={mapping[field.key]}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    >
                      <option value="">-- Không chọn --</option>
                      {parsedTable.headers.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {parsedTable && (
        <>
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Bước 2: Xem trước & Kiểm tra dữ liệu (20 dòng đầu)
                </CardTitle>
                <CardDescription>
                  Các dòng thiếu Chữ Hán hoặc Nghĩa tiếng Việt sẽ được bỏ qua khi lưu.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">
                  Tổng: {parsedTable.rows.length} dòng
                </Badge>
                <Badge variant="success">
                  Hợp lệ: {validation.validEntries.length}
                </Badge>
                {validation.invalidCount > 0 && (
                  <Badge variant="destructive">
                    Lỗi: {validation.invalidCount}
                  </Badge>
                )}
              </div>
            </CardHeader>

            <CardContent>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Chữ Hán</th>
                      <th className="px-3 py-2">Pinyin</th>
                      <th className="px-3 py-2">Nghĩa tiếng Việt</th>
                      <th className="px-3 py-2">Ví dụ</th>
                      <th className="px-3 py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {previewRows.map((row) => (
                      <tr
                        key={row.rowNumber}
                        className={cn(!row.valid && 'bg-destructive/5')}
                      >
                        <td className="px-3 py-2 text-muted-foreground">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2 font-hanzi text-sm font-medium">
                          {row.entry.hanzi || '—'}
                        </td>
                        <td className="px-3 py-2">{row.entry.pinyin || '—'}</td>
                        <td className="px-3 py-2">
                          {row.entry.meaningVi || '—'}
                        </td>
                        <td className="max-w-xs truncate px-3 py-2 font-hanzi">
                          {row.entry.exampleCn || '—'}
                        </td>
                        <td className="px-3 py-2">
                          {row.valid ? (
                            <Badge variant="success">Hợp lệ</Badge>
                          ) : (
                            <Badge variant="destructive">{row.error}</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Bước 3: Chọn Bộ từ & Lưu vào SQLite
              </CardTitle>
              <CardDescription>
                Lưu trong 1 Transaction duy nhất kèm `srs_progress` mới và ghi `sync_outbox`.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Đích lưu bộ từ
                  </label>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={targetMode === 'new' ? 'default' : 'outline'}
                      onClick={() => setTargetMode('new')}
                    >
                      Tạo bộ mới
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={targetMode === 'existing' ? 'default' : 'outline'}
                      onClick={() => {
                        setTargetMode('existing');
                        if (!selectedDeckId && decks[0]) {
                          setSelectedDeckId(decks[0].id);
                        }
                      }}
                      disabled={decks.length === 0}
                    >
                      Thêm vào bộ đã có
                    </Button>
                  </div>

                  {targetMode === 'new' ? (
                    <Input
                      value={newDeckName}
                      onChange={(e) => setNewDeckName(e.target.value)}
                      placeholder="Tên bộ từ mới (VD: Từ vựng công việc)"
                    />
                  ) : (
                    <select
                      value={selectedDeckId}
                      onChange={(e) => setSelectedDeckId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
                    >
                      {decks.map((deck) => (
                        <option key={deck.id} value={deck.id}>
                          {deck.name} ({deck.vocabCount} từ)
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Xử lý khi trùng Chữ Hán trong cùng bộ từ
                  </label>
                  <div className="flex flex-col gap-2 text-sm">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="radio"
                        name="duplicateStrategy"
                        checked={duplicateStrategy === 'skip'}
                        onChange={() => setDuplicateStrategy('skip')}
                      />
                      <span>Bỏ qua từ trùng (giữ nguyên dữ liệu cũ)</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="radio"
                        name="duplicateStrategy"
                        checked={duplicateStrategy === 'overwrite'}
                        onChange={() => setDuplicateStrategy('overwrite')}
                      />
                      <span>Cập nhật nghĩa & ví dụ mới</span>
                    </label>
                  </div>
                </div>
              </div>

              {submitError && (
                <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              {importResult && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-700 dark:text-emerald-400">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Đã import vào bộ <strong>{importResult.deckName}</strong>:
                      thêm mới <strong>{importResult.insertedCount}</strong>, cập nhật{' '}
                      <strong>{importResult.updatedCount}</strong>, bỏ qua{' '}
                      <strong>{importResult.skippedCount}</strong> từ.
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      navigate(
                        buildDeckReviewRoute(importResult.deckId, ROUTES.IMPORT),
                      )
                    }
                  >
                    <Play className="h-3.5 w-3.5" />
                    Ôn tập theo bộ
                  </Button>
                </div>
              )}

              <div className="flex justify-end">
                <Button
                  onClick={() => void handleImportSubmit()}
                  disabled={
                    bulkImportMutation.isPending ||
                    validation.validEntries.length === 0
                  }
                >
                  {bulkImportMutation.isPending
                    ? 'Đang lưu vào SQLite...'
                    : `Lưu ${validation.validEntries.length} từ hợp lệ`}
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
