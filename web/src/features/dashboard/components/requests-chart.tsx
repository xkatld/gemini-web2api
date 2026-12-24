import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { type DayStats } from '@/lib/api'

export function RequestsChart({ days, height = 320 }: { days: DayStats[]; height?: number }) {
  const data = days.map((d) => ({
    name: d.date.slice(5),
    ok: d.ok,
    errors: d.errors,
  }))
  return (
    <ResponsiveContainer width='100%' height={height}>
      <BarChart data={data} barCategoryGap='30%'>
        <CartesianGrid vertical={false} stroke='var(--border)' strokeDasharray='3 3' />
        <XAxis
          dataKey='name'
          stroke='var(--muted-foreground)'
          fontSize={12}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={16}
        />
        <YAxis
          stroke='var(--muted-foreground)'
          fontSize={12}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          width={40}
        />
        <Tooltip
          cursor={{ fill: 'var(--muted)', opacity: 0.4 }}
          contentStyle={{
            background: 'var(--popover)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            color: 'var(--popover-foreground)',
            fontSize: 12,
          }}
        />
        <Legend
          formatter={(value) => (
            <span className='text-xs text-muted-foreground'>
              {value === 'ok' ? '成功' : '失败'}
            </span>
          )}
        />
        <Bar dataKey='ok' stackId='a' fill='var(--chart-2)' radius={[0, 0, 0, 0]} isAnimationActive={false} />
        <Bar
          dataKey='errors'
          stackId='a'
          fill='var(--destructive)'
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        />
      </BarChart>
    </ResponsiveContainer>
  )
}