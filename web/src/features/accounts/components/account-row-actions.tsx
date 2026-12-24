import {
  Copy,
  Gauge,
  MoreHorizontal,
  RotateCcw,
  Trash2,
  Power,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { type Account } from '@/lib/api'
import { copy_text } from '@/lib/clipboard'

type RowActionsProps = {
  account: Account
  on_toggle: (account: Account) => void
  on_reset: (account: Account) => void
  on_delete: (account: Account) => void
  on_usage: (account: Account) => void
}

export function AccountRowActions({
  account,
  on_toggle,
  on_reset,
  on_delete,
  on_usage,
}: RowActionsProps) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant='ghost' className='h-8 w-8 p-0'>
          <span className='sr-only'>打开菜单</span>
          <MoreHorizontal className='h-4 w-4' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-44'>
        <DropdownMenuLabel className='truncate'>
          {account.account_id}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => on_toggle(account)}>
          <Power />
          {account.enabled ? '禁用' : '启用'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => on_reset(account)}>
          <RotateCcw />
          重置状态
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => on_usage(account)}>
          <Gauge />
          获取用量
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => copy_text(account.id, '已复制账号 ID')}>
          <Copy />
          复制账号 ID
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant='destructive' onClick={() => on_delete(account)}>
          <Trash2 />
          删除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
