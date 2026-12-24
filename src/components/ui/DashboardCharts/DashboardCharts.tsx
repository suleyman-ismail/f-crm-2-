import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card/Card';

export interface StageChartPoint {
  id: string;
  label: string;
  count: number;
  color: string;
}

export interface CountryChartPoint {
  country: string;
  count: number;
}

interface DashboardChartsProps {
  stageData: StageChartPoint[];
  countryData: CountryChartPoint[];
  onSelectStage?: (stageId: string) => void;
  onSelectCountry?: (country: string) => void;
}

const TOOLTIP_CONTENT_STYLE = {
  backgroundColor: 'var(--brand-surface)',
  borderColor: 'var(--brand-border)',
  borderRadius: '0.75rem',
  borderWidth: '1px',
  borderStyle: 'solid' as const,
  color: 'var(--brand-ink)',
  fontSize: '12px',
  fontWeight: 600,
  boxShadow: 'var(--shadow-elevated)',
};

const TOOLTIP_LABEL_STYLE = {
  color: 'var(--brand-ink)',
  fontWeight: 700,
  marginBottom: '2px',
};

const TOOLTIP_ITEM_STYLE = {
  color: 'var(--brand-ink)',
  fontWeight: 600,
};

export function DashboardCharts({
  stageData,
  countryData,
  onSelectStage,
  onSelectCountry,
}: DashboardChartsProps) {
  const hasStages = stageData.some((s) => s.count > 0);
  const hasCountries = countryData.some((c) => c.count > 0);

  return (
    <div data-tour="dashboard-charts" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Разпределение по етапи</CardTitle>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Брой активни клиенти по етап (натиснете за преход към списъка)
          </p>
        </CardHeader>
        <CardContent>
          {!hasStages ? (
            <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              Все още няма клиенти в активен етап.
            </div>
          ) : (
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stageData}
                  margin={{ top: 8, right: 8, left: -18, bottom: 20 }}
                >
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: 'var(--brand-muted)' }}
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                    height={44}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: 'var(--brand-muted)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(243, 115, 33, 0.1)' }}
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    labelStyle={TOOLTIP_LABEL_STYLE}
                    itemStyle={TOOLTIP_ITEM_STYLE}
                    formatter={(value) => [`${value ?? 0} фирми`, 'Брой']}
                  />
                  <Bar
                    dataKey="count"
                    radius={[8, 8, 2, 2]}
                    maxBarSize={38}
                    className={onSelectStage ? 'cursor-pointer' : undefined}
                    onClick={(entry) => {
                      const payload = (entry as unknown as { payload?: StageChartPoint })?.payload;
                      if (onSelectStage && payload && typeof payload.id === 'string') {
                        onSelectStage(payload.id);
                      }
                    }}
                  >
                    {stageData.map((entry) => (
                      <Cell key={entry.id} fill={entry.color || '#F37321'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Най-активни държави</CardTitle>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Разпределение на регистрираните фирми по държави
          </p>
        </CardHeader>
        <CardContent>
          {!hasCountries ? (
            <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-zinc-200 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              Все още няма данни по държави.
            </div>
          ) : (
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={countryData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                >
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: 'var(--brand-muted)' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="country"
                    width={96}
                    tick={{ fontSize: 11, fill: 'var(--brand-muted)', fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(243, 115, 33, 0.1)' }}
                    contentStyle={TOOLTIP_CONTENT_STYLE}
                    labelStyle={TOOLTIP_LABEL_STYLE}
                    itemStyle={TOOLTIP_ITEM_STYLE}
                    formatter={(value) => [`${value ?? 0} фирми`, 'Брой']}
                  />
                  <Bar
                    dataKey="count"
                    fill="#F37321"
                    radius={[2, 8, 8, 2]}
                    maxBarSize={24}
                    className={onSelectCountry ? 'cursor-pointer' : undefined}
                    onClick={(entry) => {
                      const payload = (entry as unknown as { payload?: CountryChartPoint })?.payload;
                      if (onSelectCountry && payload && typeof payload.country === 'string') {
                        onSelectCountry(payload.country);
                      }
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
