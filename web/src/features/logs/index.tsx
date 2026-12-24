import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { type ColumnDef, flexRender } from '@tanstack/react-table'
import { RefreshCw, ScrollText, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Header } from '@/components/layout/header'
import { HeaderActions } from '@/components/layout/header-actions'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { SearchInput } from '@/components/search-input'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DataTablePagination,
  TableEmpty,
  TableSkeleton,
} from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { useServerPagination } from '@/hooks/use-server-pagination'
import {
  clear_logs,
  fetch_logs,
  format_duration,
  format_number,
  format_time,
  type LogEntry,
} from '@/lib/api'
import { cn } from '@/lib/utils'
import { LogsCards } from './components/logs-cards'

export function Logs() {
  const [page, set_page] = useState(1)
  const [page_size, set_page_size] = useState(20)
  const [status, set_status] = useState('all')
  const [search, set_search] = useState('')
  const [auto_refresh, set_auto_refresh] = useState(true)
  const [clear_open, set_clear_open] = useState(false)
  const [error_entry, set_error_entry] = useState<LogEntry | null>(null)
  const debounced_search = useDebouncedValue(search)

  const { data, refetch, isFetching, isPending } = useQuery({
    queryKey: ['logs', page, page_size, status, debounced_search],
    queryFn: () =>
      fetch_logs({
        page,
        page_size,
        status: status === 'all' ? '' : status,
        search: debounced_search,
      }),
    refetchInterval: auto_refresh ? 15_000 : false,
  })

  const clear = useMutation({
    mutationFn: clear_logs,
    onSuccess: () => {
      toast.success('日志已清空')
      set_clear_open(false)
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const total = data?.total ?? 0

  const columns = useMemo<ColumnDef<LogEntry>[]>(
    () => [
      {
        id: 'time',
        header: '时间',
        cell: ({ row }) => (
          <span className='whitespace-nowrap text-xs text-muted-foreground'>
            {format_time(row.original.ts)}
          </span>
        ),
      },
      {
        id: 'state',
        header: '状态',
        cell: ({ row }) => (
          <StatusBadge tone={row.original.ok ? 'success' : 'danger'}>
            {row.original.ok ? '成功' : `失败 ${row.original.status}`}
          </StatusBadge>
        ),
      },
      {
        id: 'key',
        header: '密钥',
        cell: ({ row }) => (
          <span className='block max-w-32 truncate text-xs'>
            {row.original.key_name || '-'}
          </span>
        ),
      },
      {
        id: 'account',
        header: '账号',
        cell: ({ row }) => (
          <span className='block max-w-40 truncate text-xs'>
            {row.original.account_name || '-'}
          </span>
        ),
      },
      {
        id: 'model',
        header: '模型',
        cell: ({ row }) => (
          <span className='block max-w-40 truncate text-xs'>
            {row.original.model || '-'}
          </span>
        ),
      },
      {
        id: 'tokens',
        header: () => <div className='text-end'>Token</div>,
        cell: ({ row }) => (
          <div className='text-end text-xs tabular-nums'>
            {format_number(
              (row.original.input_tokens ?? 0) +
                (row.original.output_tokens ?? 0)
            )}
          </div>
        ),
      },
      {
        id: 'duration',
        header: () => <div className='text-end'>耗时</div>,
        cell: ({ row }) => (
          <div className='text-end text-xs tabular-nums'>
            {format_duration(row.original.duration_ms)}
          </div>
        ),
      },
      {
        id: 'error',
        header: '错误',
        cell: ({ row }) => {
          const entry = row.original
          if (!entry.error)
            return <span className='text-xs text-muted-foreground'>-</span>
          return (
            <button
              type='button'
              className='block max-w-64 truncate text-start text-xs text-destructive underline-offset-2 hover:underline'
              onClick={() => set_error_entry(entry)}
            >
              {entry.error}
            </button>
          )
        },
      },
    ],
    []
  )

  const table = useServerPagination({
    data: data?.items ?? [],
    columns,
    page,
    page_size,
    total,
    on_page: set_page,
    on_page_size: (size) => {
      set_page_size(size)
      set_page(1)
    },
  })

  return (
    <>
      <Header fixed>
        <HeaderActions />
      </Header>

      <Main className='flex flex-1 flex-col gap-4 sm:gap-6'>
        <PageHeader
          title='日志'
          description='最近的请求记录，含账号、模型、Token 与耗时'
        >
          <div className='flex items-center gap-2'>
            <Switch
              id='logs-auto-refresh'
              checked={auto_refresh}
              onCheckedChange={set_auto_refresh}
            />
            <Label
              htmlFor='logs-auto-refresh'
              className='text-sm font-normal text-muted-foreground'
            >
              自动刷新
            </Label>
          </div>
          <Button
            variant='outline'
            size='sm'
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={isFetching ? 'animate-spin' : ''} />
            刷新
          </Button>
          <Button
            variant='outline'
            size='sm'
            onClick={() => set_clear_open(true)}
            disabled={!total}
          >
            <Trash2 />
            清空日志
          </Button>
        </PageHeader>

        <div className='flex flex-wrap items-center gap-2'>
          <SearchInput
            value={search}
            on_change={(value) => {
              set_search(value)
              set_page(1)
            }}
            placeholder='搜索模型、密钥、账号'
          />
          <Select
            value={status}
            onValueChange={(value) => {
              set_status(value)
              set_page(1)
            }}
          >
            <SelectTrigger className='w-36'>
              <SelectValue placeholder='状态' />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='all'>全部</SelectItem>
              <SelectItem value='ok'>成功</SelectItem>
              <SelectItem value='error'>失败</SelectItem>
            </SelectContent>
          </Select>
          <span className='text-sm text-muted-foreground'>{total} 条记录</span>
        </div>

        <div className='flex flex-1 flex-col gap-4'>
          <div
            className={cn(
              'md:hidden',
              isFetching && !isPending && 'opacity-60'
            )}
          >
            <LogsCards
              data={data?.items ?? []}
              first_loading={isPending}
              on_error={set_error_entry}
            />
          </div>
          <div
            className={cn(
              'hidden overflow-hidden rounded-md border md:block',
              isFetching && !isPending && 'opacity-60'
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
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              {isPending ? (
                <TableSkeleton rows={10} columns={columns.length} />
              ) : table.getRowModel().rows.length ? (
                <TableBody>
                  {table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              ) : (
                <TableEmpty
                  columns={columns.length}
                  icon={ScrollText}
                  text='暂无日志'
                />
              )}
            </Table>
          </div>
          <DataTablePagination table={table} className='mt-auto' />
        </div>
      </Main>

      <Dialog
        open={!!error_entry}
        onOpenChange={(open) => {
          if (!open) set_error_entry(null)
        }}
      >
        <DialogContent className='sm:max-w-xl'>
          <DialogHeader>
            <DialogTitle>错误详情</DialogTitle>
            <DialogDescription>
              {error_entry ? `${format_time(error_entry.ts)} · ${error_entry.model || '未知模型'} · HTTP ${error_entry.status}` : ''}
            </DialogDescription>
          </DialogHeader>
          <pre className='max-h-80 overflow-auto rounded-md bg-muted p-3 text-xs break-all whitespace-pre-wrap'>
            {error_entry?.error}
          </pre>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={clear_open}
        onOpenChange={set_clear_open}
        title='清空日志'
        desc='删除所有请求日志记录？此操作不可恢复。'
        destructive
        confirmText='清空'
        isLoading={clear.isPending}
        handleConfirm={() => clear.mutate()}
      />
    </>
  )
}