import { ScrollText } from 'lucide-react'
import { CardEmpty, CardListSkeleton } from '@/components/card-list'
import { StatusBadge } from '@/components/status-badge'
import {
  format_duration,
  format_number,
  format_time,
  type LogEntry,
} from '@/lib/api'

type LogsCardsProps = {
  data: LogEntry[]
  first_loading: boolean
  on_error: (entry: LogEntry) => void
}

function short_time(ms: number) {
  return format_time(ms).slice(5)
}

export function LogsCards({ data, first_loading, on_error }: LogsCardsProps) {
  if (first_loading) return <CardListSkeleton rows={6} />
  if (!data.length) return <CardEmpty icon={ScrollText} text='暂无日志' />
  return (
    <div className='space-y-2'>
      {data.map((entry, index) => (
        <div key={`${entry.ts}-${index}`} className='rounded-lg border bg-card p-2.5'>
          <div className='flex items-center justify-between gap-2'>
            <div className='flex items-center gap-2'>
              <StatusBadge tone={entry.ok ? 'success' : 'danger'}>
                {entry.ok ? '成功' : `失败 ${entry.status}`}
              </StatusBadge>
              <span className='text-xs text-muted-foreground'>
                {short_time(entry.ts)}
              </span>
            </div>
            <span className='text-xs tabular-nums text-muted-foreground'>
              {format_duration(entry.duration_ms)}
            </span>
          </div>
          <div className='mt-2 flex items-center justify-between gap-2'>
            <span className='truncate text-sm font-medium'>
              {entry.model || '-'}
            </span>
            <span className='shrink-0 text-xs tabular-nums text-muted-foreground'>
              {format_number(
                (entry.input_tokens ?? 0) + (entry.output_tokens ?? 0)
              )}{' '}
              token
            </span>
          </div>
          <div className='mt-1 flex items-center gap-2 text-xs text-muted-foreground'>
            <span className='truncate'>{entry.key_name || '-'}</span>
            <span>·</span>
            <span className='truncate'>{entry.account_name || '-'}</span>
          </div>
          {entry.error && (
            <button
              type='button'
              className='mt-2 block w-full truncate text-start text-xs text-destructive underline-offset-2 hover:underline'
              onClick={() => on_error(entry)}
            >
              {entry.error}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}