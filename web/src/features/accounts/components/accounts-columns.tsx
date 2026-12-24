import { type ColumnDef } from '@tanstack/react-table'
import { AlertCircle } from 'lucide-react'
import { StatusBadge, type BadgeTone } from '@/components/status-badge'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { DataTableColumnHeader } from '@/components/data-table'
import { type Account, format_time } from '@/lib/api'
import { cn } from '@/lib/utils'
import { AccountRowActions } from './account-row-actions'
import { AccountUsageCell } from './account-usage'

export type AccountActions = {
  on_toggle: (account: Account) => void
  on_reset: (account: Account) => void
  on_delete: (account: Account) => void
  on_usage: (account: Account) => void
}

const DAY_MS = 24 * 60 * 60 * 1000

export function state_of(account: Account): { label: string; tone: BadgeTone } {
  if (!account.enabled) return { label: '已禁用', tone: 'muted' }
  if (account.state === 'expired') return { label: '已过期', tone: 'danger' }
  if (account.cooldown_until > Date.now()) return { label: '冷却中', tone: 'warning' }
  if (account.full) return { label: '额度用尽', tone: 'warning' }
  return { label: '正常', tone: 'success' }
}

export function accounts_columns(actions: AccountActions): ColumnDef<Account>[] {
  return [
    {
      accessorKey: 'account_id',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title='账号' />
      ),
      cell: ({ row }) => {
        const account = row.original
        return (
          <div className='flex items-center gap-1.5'>
            <div className='flex flex-col gap-0.5'>
              <span className='max-w-56 truncate font-medium'>
                {account.account_id}
              </span>
              <span className='text-xs text-muted-foreground'>
                {[account.login_provider, account.region, account.plan]
                  .filter(Boolean)
                  .join(' · ') || account.id}
              </span>
            </div>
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
        )
      },
      enableHiding: false,
    },
    {
      id: 'state',
      header: '状态',
      cell: ({ row }) => {
        const state = state_of(row.original)
        return <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
      },
    },
    {
      id: 'usage',
      header: '用量',
      cell: ({ row }) => <AccountUsageCell account={row.original} />,
    },
    {
      id: 'requests',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title='请求' />
      ),
      cell: ({ row }) => {
        const stats = row.original.stats
        return (
          <div className='flex flex-col text-sm'>
            <span className='tabular-nums'>{stats.requests ?? 0}</span>
            <span
              className={cn(
                'text-xs tabular-nums',
                (stats.errors ?? 0) > 0
                  ? 'text-destructive'
                  : 'text-muted-foreground'
              )}
            >
              {stats.errors ?? 0} 个错误
            </span>
          </div>
        )
      },
    },
    {
      id: 'proxy',
      header: '出口',
      cell: ({ row }) => {
        const proxy = row.original.proxy
        if (!proxy)
          return <span className='text-xs text-muted-foreground'>直连</span>
        return (
          <code className='rounded bg-muted px-1.5 py-0.5 font-mono text-xs'>
            {proxy.url.replace(/^https?:\/\//, '')}
          </code>
        )
      },
    },
    {
      id: 'expires',
      header: '过期时间',
      cell: ({ row }) => {
        const expires = row.original.expires
        const soon = expires > 0 && expires - Date.now() < 3 * DAY_MS
        return (
          <span
            className={cn(
              'whitespace-nowrap text-xs',
              soon ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-muted-foreground'
            )}
          >
            {format_time(expires)}
          </span>
        )
      },
    },
    {
      id: 'actions',
      cell: ({ row }) => (
        <AccountRowActions account={row.original} {...actions} />
      ),
      enableSorting: false,
      enableHiding: false,
    },
  ]
}