import {
  Copy,
  MoreHorizontal,
  Power,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { type ApiKey } from '@/lib/api'
import { copy_text } from '@/lib/clipboard'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

type KeysRowActionsProps = {
  api_key: ApiKey
  on_toggle: (key: ApiKey) => void
  on_rotate: (key: ApiKey) => void
  on_delete: (key: ApiKey) => void
}

export function KeysRowActions({
  api_key,
  on_toggle,
  on_rotate,
  on_delete,
}: KeysRowActionsProps) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant='ghost' className='h-8 w-8 p-0'>
          <span className='sr-only'>打开菜单</span>
          <MoreHorizontal className='h-4 w-4' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-44'>
        <DropdownMenuLabel className='truncate'>{api_key.name}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => on_toggle(api_key)}>
          <Power />
          {api_key.enabled ? '禁用' : '启用'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => on_rotate(api_key)}>
          <RefreshCw />
          轮换密钥
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => copy_text(api_key.key, '已复制密钥')}>
          <Copy />
          复制密钥
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant='destructive' onClick={() => on_delete(api_key)}>
          <Trash2 />
          删除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}