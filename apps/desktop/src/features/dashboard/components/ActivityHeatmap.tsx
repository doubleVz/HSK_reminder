import type { ReactElement } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import { cn } from '@/shared/lib/cn';
import type { HeatmapDay } from '../types/dashboard.types';

interface ActivityHeatmapProps {
  days: HeatmapDay[];
}

function getIntensityClass(count: number): string {
  if (count <= 0) return 'bg-muted';
  if (count <= 5) return 'bg-emerald-200 dark:bg-emerald-900/70';
  if (count <= 15) return 'bg-emerald-400 dark:bg-emerald-700';
  if (count <= 30) return 'bg-emerald-500 dark:bg-emerald-600';
  return 'bg-emerald-600 dark:bg-emerald-500';
}

export function ActivityHeatmap({ days }: ActivityHeatmapProps): ReactElement {
  const totalReviews = days.reduce((sum, d) => sum + d.count, 0);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">
            Bản đồ nhiệt chuyên cần (90 ngày gần nhất)
          </CardTitle>
          <CardDescription>
            Tổng cộng {totalReviews} lượt ôn tập trong 90 ngày qua.
          </CardDescription>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span>Ít</span>
          <span className="h-3 w-3 rounded-xs bg-muted" />
          <span className="h-3 w-3 rounded-xs bg-emerald-200 dark:bg-emerald-900/70" />
          <span className="h-3 w-3 rounded-xs bg-emerald-400 dark:bg-emerald-700" />
          <span className="h-3 w-3 rounded-xs bg-emerald-600 dark:bg-emerald-500" />
          <span>Nhiều</span>
        </div>
      </CardHeader>

      <CardContent>
        <div className="grid grid-cols-15 gap-1.5 sm:grid-cols-18">
          {days.map((day) => (
            <div
              key={day.date}
              title={`${day.date}: ${day.count} lượt ôn`}
              className={cn(
                'aspect-square w-full rounded-[3px] transition-transform hover:scale-110',
                getIntensityClass(day.count),
              )}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
