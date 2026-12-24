import { useMemo } from 'react'
import { type ColumnDef, flexRender } from '@tanstack/react-table'
import { Copy, KeyRound } from 'lucide-react'
import { cn } from '@/lib/utils'
import { type ApiKey, format_time, mask_key } from '@/lib/api'
import { copy_text } from '@/lib/clipboard'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  DataTablePagination,
  TableEmpty,
  TableSkeleton,
} from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { useServerPagination } from '@/hooks/use-server-pagination'
import { KeysCards } from './keys-cards'
import { KeysRowActions } from './keys-row-actions'

type KeysTableProps = {
  data: ApiKey[]
  total: number
  page: number
  page_size: number
  loading: boolean
  first_loading: boolean
  on_page: (page: number) => void
  on_page_size: (size: number) => void
  on_toggle: (key: ApiKey) => void
  on_rotate: (key: ApiKey) => void
  on_delete: (key: ApiKey) => void
}

export function KeysTable({
  data,
  total,
  page,
  page_size,
  loading,
  first_loading,
  on_page,
  on_page_size,
  on_toggle,
  on_rotate,
  on_delete,
}: KeysTableProps) {
  const columns = useMemo<ColumnDef<ApiKey>[]>(
    () => [
      {
        accessorKey: 'name',
        header: '名称',
        cell: ({ row }) => (
          <span className='font-medium'>{row.original.name}</span>
        ),
      },
      {
        id: 'key',
        header: '密钥',
        cell: ({ row }) => (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type='button'
                className='flex items-center gap-1.5 rounded text-muted-foreground hover:text-foreground'
                onClick={() => copy_text(row.original.key, '已复制密钥')}
              >
                <code className='rounded bg-muted px-1.5 py-0.5 font-mono text-xs'>
                  {mask_key(row.original.key)}
                </code>
                <Copy className='size-3.5' />
              </button>
            </TooltipTrigger>
            <TooltipContent>点击复制完整密钥</TooltipContent>
          </Tooltip>
        ),
      },
      {
        id: 'state',
        header: '状态',
        cell: ({ row }) => (
          <StatusBadge tone={row.original.enabled ? 'success' : 'muted'}>
            {row.original.enabled ? '正常' : '已禁用'}
          </StatusBadge>
        ),
      },
      {
        id: 'limits',
        header: '限制',
        cell: ({ row }) => {
          const k = row.original
          const parts = [
            k.rpm ? `${k.rpm} 次/分` : '',
            k.daily_limit ? `${k.daily_limit} 次/日` : '',
            k.concurrency ? `并发 ${k.concurrency}` : '',
          ].filter(Boolean)
          return (
            <span className='text-xs text-muted-foreground'>
              {parts.length ? parts.join(' · ') : '默认'}
            </span>
          )
        },
      },
      {
        id: 'models',
        header: '模型',
        cell: ({ row }) => {
          const models = row.original.models
          if (!models.length)
            return <span className='text-xs text-muted-foreground'>全部</span>
          const text = models.join(', ')
          return (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className='block max-w-44 truncate text-xs text-muted-foreground'>
                  {text}
                </span>
              </TooltipTrigger>
              <TooltipContent className='max-w-80'>{text}</TooltipContent>
            </Tooltip>
          )
        },
      },
      {
        id: 'requests',
        header: '请求',
        cell: ({ row }) => (
          <div className='flex flex-col text-sm'>
            <span className='tabular-nums'>{row.original.requests}</span>
            <span
              className={cn(
                'text-xs tabular-nums',
                row.original.errors > 0
                  ? 'text-destructive'
                  : 'text-muted-foreground'
              )}
            >
              {row.original.errors} 个错误
            </span>
          </div>
        ),
      },
      {
        id: 'last_used',
        header: '最近使用',
        cell: ({ row }) => (
          <span className='whitespace-nowrap text-xs text-muted-foreground'>
            {format_time(row.original.last_used_at)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <KeysRowActions
            api_key={row.original}
            on_toggle={on_toggle}
            on_rotate={on_rotate}
            on_delete={on_delete}
          />
        ),
      },
    ],
    [on_toggle, on_rotate, on_delete]
  )

  const table = useServerPagination({
    data,
    columns,
    page,
    page_size,
    total,
    on_page,
    on_page_size,
  })

  return (
    <div className='flex flex-1 flex-col gap-4'>
      <div className={cn('md:hidden', loading && !first_loading && 'opacity-60')}>
        <KeysCards
          data={data}
          first_loading={first_loading}
          on_toggle={on_toggle}
          on_rotate={on_rotate}
          on_delete={on_delete}
        />
      </div>
      <div
        className={cn(
          'hidden overflow-hidden rounded-md border md:block',
          loading && !first_loading && 'opacity-60'
        )}
      >
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((header_group) => (
              <TableRow key={header_group.id} className='hover:bg-transparent'>
                {header_group.headers.map((header) => (
                  <TableHead key={header.id} className='bg-muted/50'>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          {first_loading ? (
            <TableSkeleton rows={page_size > 10 ? 10 : page_size} columns={columns.length} />
          ) : table.getRowModel().rows.length ? (
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          ) : (
            <TableEmpty
              columns={columns.length}
              icon={KeyRound}
              text='暂无密钥，先创建一个'
            />
          )}
        </Table>
      </div>
      <DataTablePagination table={table} className='mt-auto' />
    </div>
  )
}