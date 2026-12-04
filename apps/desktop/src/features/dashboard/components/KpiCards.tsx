import type { ReactElement } from 'react';
import { Award, CheckCircle2, Flame, Target } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import type { DashboardStats } from '../types/dashboard.types';

interface KpiCardsProps {
  stats: DashboardStats;
}

export function KpiCards({ stats }: KpiCardsProps): ReactElement {
  const retentionLabel =
    stats.retentionRate7Days !== null ? `${stats.retentionRate7Days}%` : '—';

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Chuỗi ngày học</CardDescription>
          <CardTitle className="flex items-center gap-2 text-2xl">
            <Flame className="h-5 w-5 text-orange-500" />
            {stats.currentStreak} ngày
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Tổng hợp trên tất cả thiết bị
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Hôm nay đã ôn</CardDescription>
          <CardTitle className="flex items-center gap-2 text-2xl">
            <CheckCircle2 className="h-5 w-5 text-primary" />
            {stats.reviewedTodayCount} / {stats.dueCount}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Đã ôn hôm nay / Còn đến hạn
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Tổng từ đã thuộc</CardDescription>
          <CardTitle className="flex items-center gap-2 text-2xl">
            <Award className="h-5 w-5 text-emerald-600" />
            {stats.masteredCount} / {stats.totalVocabCount}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Từ đạt ngưỡng ghi nhớ sâu (≥ 21 ngày)
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardDescription>Tỷ lệ chính xác (7 ngày)</CardDescription>
          <CardTitle className="flex items-center gap-2 text-2xl">
            <Target className="h-5 w-5 text-sky-600" />
            {retentionLabel}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            Trả lời đúng không xem đáp án
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
