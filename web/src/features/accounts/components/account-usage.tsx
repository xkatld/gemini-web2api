import { cn } from '@/lib/utils'
import { type Account } from '@/lib/api'

export function AccountUsageCell({ account }: { account: Account }) {
  const windows = (account.usage?.windows ?? []).filter((w) => !w.aside).slice(0, 2)
  if (!windows.length) {
    return (
      <span className='text-xs text-muted-foreground'>
        {account.usage_at ? '暂无数据' : '-'}
      </span>
    )
  }
  const tips = windows
    .map((w) => {
      const raw = w.resetsAt
      const at = raw ? Date.parse(raw) : NaN
      return Number.isFinite(at) ? `${w.name}重置：${new Date(at).toLocaleString()}` : ''
    })
    .filter(Boolean)
    .join('\n')
  return (
    <div className='flex w-44 min-w-40 flex-col gap-2' title={tips || undefined}>
      {windows.map((w) => (
        <div key={w.name} className='space-y-1'>
          <div className='flex items-center justify-between gap-2 text-xs leading-4'>
            <span className='truncate whitespace-nowrap text-muted-foreground'>{w.name}</span>
            <span className='whitespace-nowrap tabular-nums'>{w.display}</span>
          </div>
          <div className='h-1.5 w-full overflow-hidden rounded-full bg-muted-foreground/15'>
            <div
              className={cn(
                'h-full rounded-full transition-[width]',
                w.used >= 100
                  ? 'bg-destructive'
                  : w.used >= 80
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
              )}
              style={{ width: `${Math.min(100, Math.max(0, w.used))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}
