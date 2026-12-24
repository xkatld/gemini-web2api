import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type ColumnDef, flexRender, getCoreRowModel, getPaginationRowModel, useReactTable } from '@tanstack/react-table'
import { Boxes, RefreshCw } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { Header } from '@/components/layout/header'
import { HeaderActions } from '@/components/layout/header-actions'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { SearchInput } from '@/components/search-input'
import { fetch_models, format_number, type ModelItem } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ModelsCards } from './components/models-cards'

export function Models() {
  const [page_size, set_page_size] = useState(10)
  const [search, set_search] = useState('')
  const query_client = useQueryClient()
  const { data, isFetching, isPending } = useQuery({
    queryKey: ['models'],
    queryFn: () => fetch_models(),
  })
  const refresh_models = useMutation({
    mutationFn: () => fetch_models(true),
    onSuccess: () => {
      query_client.invalidateQueries({ queryKey: ['models'] })
    },
  })

  const items = useMemo(() => {
    const all = data?.items ?? []
    const q = search.trim().toLowerCase()
    if (!q) return all
    return all.filter(
      (m) =>
        m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
    )
  }, [data, search])

  const columns = useMemo<ColumnDef<ModelItem>[]>(
    () => [
      {
        accessorKey: 'id',
        header: '模型',
        cell: ({ row }) => (
          <div className='flex flex-col'>
            <span className='font-medium'>{row.original.name}</span>
            <span className='text-xs text-muted-foreground'>
              {row.original.id}
            </span>
          </div>
        ),
      },
      {
        id: 'context',
        header: () => <div className='text-end'>上下文</div>,
        cell: ({ row }) => (
          <div className='text-end tabular-nums'>
            {format_number(row.original.context)}
          </div>
        ),
      },
      {
        id: 'output',
        header: () => <div className='pr-8 text-end'>输出</div>,
        cell: ({ row }) => (
          <div className='pr-8 text-end tabular-nums'>
            {format_number(row.original.output)}
          </div>
        ),
      },
      {
        id: 'features',
        header: () => <div className='pl-2'>特性</div>,
        cell: ({ row }) => (
          <div className='flex flex-wrap gap-1 pl-2'>
            {row.original.reasoning && <Badge variant='secondary'>推理</Badge>}
            {row.original.attachment && <Badge variant='secondary'>图片</Badge>}
            {row.original.variants.map((v) => (
              <Badge key={v} variant='outline'>
                {v}
              </Badge>
            ))}
          </div>
        ),
      },
      {
        id: 'rate',
        header: () => <div className='text-end'>倍率</div>,
        cell: ({ row }) => (
          <div className='text-end tabular-nums'>
            {row.original.rate != null ? `${row.original.rate}x` : '-'}
          </div>
        ),
      },
    ],
    []
  )

  const visible_columns = useMemo(() => {
    const has_rate = (data?.items ?? []).some((m) => m.rate != null)
    return has_rate ? columns : columns.filter((c) => c.id !== 'rate')
  }, [columns, data])

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: items,
    columns: visible_columns,
    state: { pagination: { pageIndex: 0, pageSize: page_size } },
    onPaginationChange: (updater) => {
      const next =
        typeof updater === 'function'
          ? updater({ pageIndex: 0, pageSize: page_size })
          : updater
      set_page_size(next.pageSize)
    },
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  })

  return (
    <>
      <Header fixed>
        <HeaderActions />
      </Header>

      <Main className='flex flex-1 flex-col gap-4 sm:gap-6'>
        <PageHeader title='模型' description='已连接账号可用的模型'>
          <Button
            variant='outline'
            size='sm'
            onClick={() => refresh_models.mutate()}
            disabled={isFetching || refresh_models.isPending}
          >
            <RefreshCw
              className={isFetching || refresh_models.isPending ? 'animate-spin' : ''}
            />
            刷新
          </Button>
        </PageHeader>

        <div className='flex flex-wrap items-center gap-2'>
          <SearchInput
            value={search}
            on_change={set_search}
            placeholder='搜索模型'
          />
          <span className='text-sm text-muted-foreground'>
            {items.length} 个模型
          </span>
        </div>

        <div
          className={cn(
            'md:hidden',
            isFetching && !isPending && 'opacity-60'
          )}
        >
          <ModelsCards
            data={table.getRowModel().rows.map((row) => row.original)}
            first_loading={isPending}
            empty_text={search ? '没有匹配的模型' : '暂无模型，先导入账号'}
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
              <TableSkeleton rows={6} columns={columns.length} />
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
                icon={Boxes}
                text={search ? '没有匹配的模型' : '暂无模型，先导入账号'}
              />
            )}
          </Table>
        </div>
        <DataTablePagination table={table} className='mt-auto' />
      </Main>
    </>
  )
}