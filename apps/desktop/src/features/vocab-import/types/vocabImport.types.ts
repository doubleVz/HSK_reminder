import type { ImportVocabEntry, VocabSrsStatus } from '@hanzipop/core';

export type { ImportVocabEntry, VocabSrsStatus };

export type DuplicateStrategy = 'skip' | 'overwrite';

export interface DeckItem {
  id: string;
  name: string;
  description: string;
  source: 'user' | 'preset_hsk' | string;
  isActive: boolean;
  vocabCount: number;
  dueCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface VocabItem {
  id: string;
  deckId: string;
  deckName: string;
  hanzi: string;
  traditional: string | null;
  pinyin: string;
  meaningVi: string;
  exampleCn: string | null;
  exampleVi: string | null;
  hskLevel: number | null;
  imageData: string | null;
  srsStatus: VocabSrsStatus;
  lapses: number;
  updatedAt: string;
}

export interface VocabListResponse {
  items: VocabItem[];
  total: number;
}

export interface BulkImportPayload {
  deckId?: string | null;
  newDeckName?: string | null;
  newDeckDescription?: string | null;
  source?: 'user' | 'preset_hsk';
  duplicateStrategy: DuplicateStrategy;
  items: ImportVocabEntry[];
}

export interface BulkImportResult {
  deckId: string;
  deckName: string;
  insertedCount: number;
  updatedCount: number;
  skippedCount: number;
}

export interface CreateOrUpdateVocabPayload {
  id?: string | null;
  deckId: string;
  hanzi: string;
  traditional?: string | null;
  pinyin: string;
  meaningVi: string;
  exampleCn?: string | null;
  exampleVi?: string | null;
  hskLevel?: number | null;
  imageData?: string | null;
}

export interface SuggestedDeck {
  id: string;
  name: string;
  description: string;
  level: string;
  words: ImportVocabEntry[];
}

export interface RawParsedTable {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
}

export interface ColumnMapping {
  hanzi: string;
  traditional: string;
  pinyin: string;
  meaningVi: string;
  exampleCn: string;
  exampleVi: string;
  hskLevel: string;
  imageData: string;
}
