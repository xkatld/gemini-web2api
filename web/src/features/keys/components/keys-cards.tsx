import { Copy, KeyRound } from 'lucide-react'
import { type ApiKey, format_time, mask_key } from '@/lib/api'
import { copy_text } from '@/lib/clipboard'
import { cn } from '@/lib/utils'
import { CardEmpty, CardListSkeleton } from '@/components/card-list'
import { StatusBadge } from '@/components/status-badge'
import { KeysRowActions } from './keys-row-actions'

type KeysCardsProps = {
  data: ApiKey[]
  first_loading: boolean
  on_toggle: (key: ApiKey) => void
  on_rotate: (key: ApiKey) => void
  on_delete: (key: ApiKey) => void
}

function limits_text(k: ApiKey) {
  const parts = [
    k.rpm ? `${k.rpm} 次/分` : '',
    k.daily_limit ? `${k.daily_limit} 次/日` : '',
    k.concurrency ? `并发 ${k.concurrency}` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : '默认'
}

export function KeysCards({
  data,
  first_loading,
  on_toggle,
  on_rotate,
  on_delete,
}: KeysCardsProps) {
  if (first_loading) return <CardListSkeleton rows={3} />
  if (!data.length)
    return <CardEmpty icon={KeyRound} text='暂无密钥，先创建一个' />
  return (
    <div className='space-y-3'>
      {data.map((k) => (
        <div key={k.id} className='rounded-lg border bg-card p-3'>
          <div className='flex items-start justify-between gap-2'>
            <div className='min-w-0 flex-1'>
              <div className='truncate text-sm font-medium'>{k.name}</div>
              <button
                type='button'
                className='mt-1 flex items-center gap-1.5 text-muted-foreground hover:text-foreground'
                onClick={() => copy_text(k.key, '已复制密钥')}
              >
                <code className='rounded bg-muted px-1.5 py-0.5 font-mono text-xs'>
                  {mask_key(k.key)}
                </code>
                <Copy className='size-3.5' />
              </button>
            </div>
            <div className='flex shrink-0 items-center gap-1'>
              <StatusBadge tone={k.enabled ? 'success' : 'muted'}>
                {k.enabled ? '正常' : '已禁用'}
              </StatusBadge>
              <KeysRowActions
                api_key={k}
                on_toggle={on_toggle}
                on_rotate={on_rotate}
                on_delete={on_delete}
              />
            </div>
          </div>
          <div className='mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground'>
            <span>{limits_text(k)}</span>
            <span className='max-w-44 truncate'>
              {k.models.length ? k.models.join(', ') : '全部模型'}
            </span>
          </div>
          <div className='mt-2 flex items-center justify-between text-xs text-muted-foreground'>
            <span className='tabular-nums'>
              {k.requests} 请求 ·{' '}
              <span className={cn(k.errors > 0 && 'text-destructive')}>
                {k.errors} 错误
              </span>
            </span>
            <span>最近 {format_time(k.last_used_at)}</span>
          </div>
        </div>
      ))}
    </div>
  )
}