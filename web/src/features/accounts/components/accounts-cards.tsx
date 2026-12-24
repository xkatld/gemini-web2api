import { AlertCircle, Users } from 'lucide-react'
import { CardEmpty, CardListSkeleton } from '@/components/card-list'
import { StatusBadge } from '@/components/status-badge'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { type Account } from '@/lib/api'
import { cn } from '@/lib/utils'
import { AccountRowActions } from './account-row-actions'
import { AccountUsageCell } from './account-usage'
import { state_of, type AccountActions } from './accounts-columns'

type AccountsCardsProps = AccountActions & {
  data: Account[]
  first_loading: boolean
}

export function AccountsCards({
  data,
  first_loading,
  on_toggle,
  on_reset,
  on_delete,
  on_usage,
}: AccountsCardsProps) {
  if (first_loading) return <CardListSkeleton rows={5} />
  if (!data.length)
    return <CardEmpty icon={Users} text='暂无账号，先登录一个账号' />
  return (
    <div className='space-y-3'>
      {data.map((account) => {
        const state = state_of(account)
        const stats = account.stats
        return (
          <div key={account.id} className='rounded-lg border bg-card p-3'>
            <div className='flex items-start justify-between gap-2'>
              <div className='min-w-0 flex-1'>
                <div className='flex items-center gap-1.5'>
                  <span className='truncate text-sm font-medium'>
                    {account.account_id}
                  </span>
                  {account.error && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <AlertCircle className='size-4 shrink-0 text-destructive' />
                      </TooltipTrigger>
                      <TooltipContent className='max-w-80'>
                        {account.error}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
                <div className='mt-0.5 truncate text-xs text-muted-foreground'>
                  {[account.login_provider, account.region, account.plan]
                    .filter(Boolean)
                    .join(' · ') || account.id}
                </div>
              </div>
              <div className='flex shrink-0 items-center gap-1'>
                <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
                <AccountRowActions
                  account={account}
                  on_toggle={on_toggle}
                  on_reset={on_reset}
                  on_delete={on_delete}
                  on_usage={on_usage}
                />
              </div>
            </div>
            <div className='mt-2'>
              <AccountUsageCell account={account} />
            </div>
            <div className='mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground'>
              <span className='tabular-nums'>
                {stats.requests ?? 0} 请求 ·{' '}
                <span
                  className={cn(
                    (stats.errors ?? 0) > 0 && 'text-destructive'
                  )}
                >
                  {stats.errors ?? 0} 错误
                </span>
              </span>
              <span className='truncate'>
                {account.proxy
                  ? account.proxy.url.replace(/^https?:\/\//, '')
                  : '直连'}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}