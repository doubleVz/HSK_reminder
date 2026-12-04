import type { ReactElement } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card';
import type { SrsBreakdown } from '../types/dashboard.types';

interface SrsBreakdownChartProps {
  breakdown: SrsBreakdown;
}

interface ChartSlice {
  name: string;
  value: number;
  color: string;
}

export function SrsBreakdownChart({
  breakdown,
}: SrsBreakdownChartProps): ReactElement {
  const data: ChartSlice[] = [
    { name: 'Chưa học (New)', value: breakdown.newCount, color: '#94a3b8' },
    {
      name: 'Đang học (Learning)',
      value: breakdown.learningCount,
      color: '#f97316',
    },
    {
      name: 'Đang ôn tập (Review)',
      value: breakdown.reviewCount,
      color: '#3b82f6',
    },
    {
      name: 'Đã thuộc sâu (Mastered)',
      value: breakdown.masteredCount,
      color: '#10b981',
    },
  ];

  const total = data.reduce((sum, item) => sum + item.value, 0);

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle className="text-base">Phân bổ mức độ ghi nhớ (SRS)</CardTitle>
        <CardDescription>
          Tỷ lệ từ vựng theo 4 giai đoạn ghi nhớ ngắt quãng.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col items-center justify-center gap-4 sm:flex-row">
        {total === 0 ? (
          <p className="py-10 text-sm text-muted-foreground">
            Chưa có dữ liệu từ vựng để hiển thị biểu đồ.
          </p>
        ) : (
          <>
            <div className="h-52 w-52 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.filter((d) => d.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {data
                      .filter((d) => d.value > 0)
                      .map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => [`${String(value ?? 0)} từ`, 'Số lượng']}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="w-full flex-1 space-y-2.5 text-sm">
              {data.map((slice) => {
                const percent =
                  total > 0 ? Math.round((slice.value / total) * 100) : 0;
                return (
                  <div
                    key={slice.name}
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 rounded-sm"
                        style={{ backgroundColor: slice.color }}
                      />
                      <span className="text-muted-foreground">{slice.name}</span>
                    </div>
                    <span className="font-semibold">
                      {slice.value} ({percent}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
