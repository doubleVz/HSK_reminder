import { useState, type ReactElement } from 'react';
import { BookOpen, BookPlus, Play } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DeckPracticePickerDialog } from '@/features/review';
import { Button } from '@/shared/components/ui/button';
import { buildDeckReviewRoute, ROUTES } from '@/shared/constants/routes';
import { isTauriRuntime } from '@/shared/lib/tauri';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { KpiCards } from '../components/KpiCards';
import { LeechesList } from '../components/LeechesList';
import { SrsBreakdownChart } from '../components/SrsBreakdownChart';
import { useDashboardStats } from '../hooks/useDashboardStats';
import { triggerReviewNow } from '../services/dashboardRepository';

export function DashboardPage(): ReactElement {
  const navigate = useNavigate();
  const { data: stats, isLoading } = useDashboardStats();
  const [deckPickerOpen, setDeckPickerOpen] = useState(false);

  const handleStartReviewNow = async (): Promise<void> => {
    if (isTauriRuntime()) {
      await triggerReviewNow();
    } else {
      navigate(ROUTES.REVIEW);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Tổng quan học tập
          </h1>
          <p className="text-sm text-muted-foreground">
            Theo dõi chuỗi ngày học, mức độ ghi nhớ SRS và các từ hay quên.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {stats && stats.totalVocabCount === 0 && (
            <Button variant="outline" onClick={() => navigate(ROUTES.IMPORT)}>
              <BookPlus className="h-4 w-4" />
              Thêm bộ từ HSK
            </Button>
          )}
          {stats && stats.totalVocabCount > 0 && (
            <Button
              size="lg"
              variant="outline"
              onClick={() => setDeckPickerOpen(true)}
            >
              <BookOpen className="h-4 w-4" />
              Ôn tập theo bộ
            </Button>
          )}
          <Button
            size="lg"
            onClick={() => void handleStartReviewNow()}
            disabled={isLoading || (stats ? stats.dueCount === 0 && isTauriRuntime() : false)}
          >
            <Play className="h-4 w-4" />
            {stats && stats.dueCount > 0
              ? `Ôn tập ngay (${stats.dueCount} từ)`
              : 'Ôn tập ngay'}
          </Button>
        </div>
      </div>

      <DeckPracticePickerDialog
        open={deckPickerOpen}
        onClose={() => setDeckPickerOpen(false)}
        onSelectDeck={(deckId, limit) =>
          navigate(buildDeckReviewRoute(deckId, ROUTES.DASHBOARD, limit))
        }
      />

      {stats && (
        <>
          <KpiCards stats={stats} />

          <div className="grid gap-5 lg:grid-cols-2">
            <SrsBreakdownChart breakdown={stats.srsBreakdown} />
            <LeechesList leeches={stats.leeches} />
          </div>

          <ActivityHeatmap days={stats.heatmap90Days} />
        </>
      )}
    </div>
  );
}
