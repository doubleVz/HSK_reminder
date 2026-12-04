export interface SrsBreakdown {
  newCount: number;
  learningCount: number;
  reviewCount: number;
  masteredCount: number;
}

export interface HeatmapDay {
  date: string;
  count: number;
}

export interface LeechVocab {
  vocabId: string;
  hanzi: string;
  pinyin: string;
  meaningVi: string;
  deckName: string;
  lapses: number;
  status: string;
}

export interface DashboardStats {
  currentStreak: number;
  reviewedTodayCount: number;
  dueCount: number;
  masteredCount: number;
  totalVocabCount: number;
  retentionRate7Days: number | null;
  srsBreakdown: SrsBreakdown;
  heatmap90Days: HeatmapDay[];
  leeches: LeechVocab[];
}
