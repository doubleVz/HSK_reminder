import { z } from 'zod';

export const ImportVocabEntrySchema = z.object({
  hanzi: z.string().trim().min(1, 'Thiếu Chữ Hán'),
  traditional: z.string().trim().nullable().optional(),
  pinyin: z.string().trim().default(''),
  meaningVi: z.string().trim().min(1, 'Thiếu nghĩa tiếng Việt'),
  exampleCn: z.string().trim().nullable().optional(),
  exampleVi: z.string().trim().nullable().optional(),
  hskLevel: z.number().int().min(1).max(6).nullable().optional(),
  imageData: z.string().trim().nullable().optional(),
});

export type ImportVocabEntry = z.infer<typeof ImportVocabEntrySchema>;

export interface RawImportRowInput {
  hanzi?: unknown;
  traditional?: unknown;
  pinyin?: unknown;
  meaningVi?: unknown;
  exampleCn?: unknown;
  exampleVi?: unknown;
  hskLevel?: unknown;
  imageData?: unknown;
}

export interface ValidatedImportRow {
  rowNumber: number;
  valid: boolean;
  error?: string;
  entry: ImportVocabEntry;
}

function toOptionalTrimmedString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseHskLevel(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6) {
    return value;
  }
  if (typeof value === 'string') {
    const match = value.match(/[1-6]/);
    if (match) {
      return Number.parseInt(match[0], 10);
    }
  }
  return null;
}

export function validateImportRows(rows: readonly RawImportRowInput[]): {
  validatedRows: ValidatedImportRow[];
  validEntries: ImportVocabEntry[];
  invalidCount: number;
} {
  const validatedRows: ValidatedImportRow[] = [];
  const validEntries: ImportVocabEntry[] = [];
  let invalidCount = 0;

  rows.forEach((raw, idx) => {
    const candidate = {
      hanzi: typeof raw.hanzi === 'string' ? raw.hanzi.trim() : String(raw.hanzi ?? '').trim(),
      traditional: toOptionalTrimmedString(raw.traditional),
      pinyin: typeof raw.pinyin === 'string' ? raw.pinyin.trim() : String(raw.pinyin ?? '').trim(),
      meaningVi:
        typeof raw.meaningVi === 'string'
          ? raw.meaningVi.trim()
          : String(raw.meaningVi ?? '').trim(),
      exampleCn: toOptionalTrimmedString(raw.exampleCn),
      exampleVi: toOptionalTrimmedString(raw.exampleVi),
      hskLevel: parseHskLevel(raw.hskLevel),
      imageData: toOptionalTrimmedString(raw.imageData),
    };

    const parsed = ImportVocabEntrySchema.safeParse(candidate);
    if (parsed.success) {
      validEntries.push(parsed.data);
      validatedRows.push({
        rowNumber: idx + 1,
        valid: true,
        entry: parsed.data,
      });
    } else {
      invalidCount += 1;
      const errorMsg = parsed.error.issues.map((i) => i.message).join(' & ');
      validatedRows.push({
        rowNumber: idx + 1,
        valid: false,
        error: errorMsg,
        entry: candidate,
      });
    }
  });

  return { validatedRows, validEntries, invalidCount };
}
