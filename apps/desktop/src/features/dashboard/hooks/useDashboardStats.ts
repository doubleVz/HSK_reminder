import { useQuery } from '@tanstack/react-query';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { getDashboardStats } from '../services/dashboardRepository';
import type { DashboardStats } from '../types/dashboard.types';

function createEmptyStats(): DashboardStats {
  const today = new Date();
  const heatmap90Days = Array.from({ length: 90 }, (_, idx) => {
    const d = new Date(today);
    d.setDate(today.getDate() - (89 - idx));
    return {
      date: d.toISOString().slice(0, 10),
      count: 0,
    };
  });

  return {
    currentStreak: 0,
    reviewedTodayCount: 0,
    dueCount: 0,
    masteredCount: 0,
    totalVocabCount: 0,
    retentionRate7Days: null,
    srsBreakdown: {
      newCount: 0,
      learningCount: 0,
      reviewCount: 0,
      masteredCount: 0,
    },
    heatmap90Days,
    leeches: [],
  };
}

export function useDashboardStats() {
  return useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: async () => {
      if (!isTauriRuntime()) {
        return createEmptyStats();
      }
      return getDashboardStats();
    },
  });
}
