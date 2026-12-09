import {
  validateImportRows,
  type RawImportRowInput,
  type ValidatedImportRow,
} from '@hanzipop/core';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import type {
  ColumnMapping,
  ImportVocabEntry,
  RawParsedTable,
  VocabItem,
} from '../types/vocabImport.types';

function normalizeHeader(value: string): string {
  return value
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, ' ');
}

function findMatchingHeader(
  headers: string[],
  candidates: readonly string[],
): string {
  const normalizedCandidates = candidates.map(normalizeHeader);
  for (const header of headers) {
    if (normalizedCandidates.includes(normalizeHeader(header))) {
      return header;
    }
  }
  for (const header of headers) {
    const norm = normalizeHeader(header);
    if (normalizedCandidates.some((c) => norm.includes(c))) {
      return header;
    }
  }
  return '';
}

export function autoDetectColumnMapping(headers: string[]): ColumnMapping {
  return {
    hanzi: findMatchingHeader(headers, [
      'hanzi',
      'chữ hán',
      'chu han',
      'từ vựng',
      'tu vung',
      'word',
      'simplified',
      'giản thể',
      'chinese',
    ]),
    traditional: findMatchingHeader(headers, [
      'traditional',
      'phồn thể',
      'phon the',
    ]),
    pinyin: findMatchingHeader(headers, ['pinyin', 'phiên âm', 'phien am']),
    meaningVi: findMatchingHeader(headers, [
      'meaning_vi',
      'meaningvi',
      'meaning',
      'nghĩa tiếng việt',
      'nghia tieng viet',
      'nghĩa',
      'nghia',
      'vietnamese',
    ]),
    exampleCn: findMatchingHeader(headers, [
      'example_cn',
      'examplecn',
      'câu ví dụ',
      'cau vi du',
      'ví dụ',
      'vi du',
      'example',
    ]),
    exampleVi: findMatchingHeader(headers, [
      'example_vi',
      'examplevi',
      'nghĩa ví dụ',
      'nghia vi du',
      'example_meaning',
    ]),
    hskLevel: findMatchingHeader(headers, [
      'hsk_level',
      'hsklevel',
      'hsk',
      'cấp độ',
      'cap do',
      'level',
    ]),
    imageData: findMatchingHeader(headers, [
      'image_data',
      'imagedata',
      'image',
      'hình ảnh',
      'hinh anh',
      'ảnh',
      'anh',
      'photo',
      'picture',
      'img',
    ]),
  };
}

function coerceRecordToStrings(
  record: Record<string, unknown>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    const cleanKey = key.trim();
    if (!cleanKey) continue;
    result[cleanKey] =
      value === null || value === undefined ? '' : String(value).trim();
  }
  return result;
}

export async function parseVocabFile(file: File): Promise<RawParsedTable> {
  const lowerName = file.name.toLowerCase();

  if (
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.tsv') ||
    lowerName.endsWith('.txt')
  ) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: 'greedy',
    });

    const rows = parsed.data
      .map(coerceRecordToStrings)
      .filter((row) => Object.values(row).some((val) => val.length > 0));

    const headers =
      parsed.meta.fields?.map((h) => h.trim()).filter(Boolean) ??
      (rows[0] ? Object.keys(rows[0]) : []);

    return {
      fileName: file.name,
      headers,
      rows,
    };
  }

  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new Error('File Excel không có trang tính (sheet) nào.');
    }

    const sheet = workbook.Sheets[firstSheetName];
    const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
    });

    const rows = jsonRows
      .map(coerceRecordToStrings)
      .filter((row) => Object.values(row).some((val) => val.length > 0));

    const headerSet = new Set<string>();
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        headerSet.add(key);
      }
    }

    return {
      fileName: file.name,
      headers: Array.from(headerSet),
      rows,
    };
  }

  if (lowerName.endsWith('.json')) {
    const text = await file.text();
    const raw: unknown = JSON.parse(text);

    let list: unknown[] = [];
    if (Array.isArray(raw)) {
      list = raw;
    } else if (
      typeof raw === 'object' &&
      raw !== null &&
      'words' in raw &&
      Array.isArray((raw as { words: unknown }).words)
    ) {
      list = (raw as { words: unknown[] }).words;
    } else {
      throw new Error(
        'File JSON phải là một mảng object hoặc chứa trường "words".',
      );
    }

    const rows = list
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === 'object' && item !== null,
      )
      .map(coerceRecordToStrings);

    const headerSet = new Set<string>();
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        headerSet.add(key);
      }
    }

    return {
      fileName: file.name,
      headers: Array.from(headerSet),
      rows,
    };
  }

  throw new Error('Chỉ hỗ trợ định dạng .csv, .xlsx, .xls hoặc .json.');
}

export function validateMappedRows(
  rows: Record<string, string>[],
  mapping: ColumnMapping,
): {
  validatedRows: ValidatedImportRow[];
  validEntries: ImportVocabEntry[];
  invalidCount: number;
} {
  const mappedInputs: RawImportRowInput[] = rows.map((row) => ({
    hanzi: mapping.hanzi ? row[mapping.hanzi] : '',
    traditional: mapping.traditional ? row[mapping.traditional] : null,
    pinyin: mapping.pinyin ? row[mapping.pinyin] : '',
    meaningVi: mapping.meaningVi ? row[mapping.meaningVi] : '',
    exampleCn: mapping.exampleCn ? row[mapping.exampleCn] : null,
    exampleVi: mapping.exampleVi ? row[mapping.exampleVi] : null,
    hskLevel: mapping.hskLevel ? row[mapping.hskLevel] : null,
    imageData: mapping.imageData ? row[mapping.imageData] : null,
  }));

  return validateImportRows(mappedInputs);
}

const SAMPLE_ROWS = [
  {
    hanzi: '学习',
    traditional: '學習',
    pinyin: 'xué xí',
    meaning_vi: 'học tập; học',
    example_cn: '我每天学习中文。',
    example_vi: 'Tôi học tiếng Trung mỗi ngày.',
    hsk_level: 1,
  },
  {
    hanzi: '会议',
    traditional: '會議',
    pinyin: 'huì yì',
    meaning_vi: 'cuộc họp; hội nghị',
    example_cn: '下午两点有一个重要会议。',
    example_vi: '2 giờ chiều có một cuộc họp quan trọng.',
    hsk_level: 3,
  },
  {
    hanzi: '确认',
    traditional: '確認',
    pinyin: 'què rèn',
    meaning_vi: 'xác nhận',
    example_cn: '请帮我确认一下邮件附件。',
    example_vi: 'Xin giúp tôi xác nhận tệp đính kèm email.',
    hsk_level: 3,
  },
];

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function downloadSampleCsv(): void {
  const csv = Papa.unparse(SAMPLE_ROWS);
  const blob = new Blob([`\uFEFF${csv}`], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(blob, 'hanzipop_mau_tu_vung.csv');
}

export function downloadSampleXlsx(): void {
  const worksheet = XLSX.utils.json_to_sheet(SAMPLE_ROWS);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Vocab');
  const bytes = XLSX.write(workbook, {
    bookType: 'xlsx',
    type: 'array',
  }) as ArrayBuffer;
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, 'hanzipop_mau_tu_vung.xlsx');
}

export function exportDeckToXlsx(
  deckName: string,
  items: readonly VocabItem[],
): void {
  const rows = items.map((item) => ({
    hanzi: item.hanzi,
    traditional: item.traditional ?? '',
    pinyin: item.pinyin,
    meaning_vi: item.meaningVi,
    example_cn: item.exampleCn ?? '',
    example_vi: item.exampleVi ?? '',
    hsk_level: item.hskLevel ?? '',
    srs_status: item.srsStatus,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Vocab');

  const bytes = XLSX.write(workbook, {
    bookType: 'xlsx',
    type: 'array',
  }) as ArrayBuffer;
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const safeDeckName =
    deckName
      .normalize('NFC')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_') || 'bo_tu_vung';
  const dateSuffix = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `hanzipop_${safeDeckName}_${dateSuffix}.xlsx`);
}
