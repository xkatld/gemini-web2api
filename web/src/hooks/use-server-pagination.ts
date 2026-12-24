import {
  type ColumnDef,
  type PaginationState,
  type Updater,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table'

type Options<T> = {
  data: T[]
  columns: ColumnDef<T>[]
  page: number
  page_size: number
  total: number
  sortable?: boolean
  on_page: (page: number) => void
  on_page_size: (size: number) => void
}

export function useServerPagination<T>({
  data,
  columns,
  page,
  page_size,
  total,
  sortable = false,
  on_page,
  on_page_size,
}: Options<T>) {
  const pagination: PaginationState = {
    pageIndex: Math.max(0, page - 1),
    pageSize: page_size,
  }

  const on_pagination_change = (updater: Updater<PaginationState>) => {
    const next = typeof updater === 'function' ? updater(pagination) : updater
    if (next.pageSize !== page_size) on_page_size(next.pageSize)
    if (next.pageIndex + 1 !== page) on_page(next.pageIndex + 1)
  }

  // eslint-disable-next-line react-hooks/incompatible-library
  return useReactTable({
    data,
    columns,
    state: { pagination },
    manualPagination: true,
    pageCount: Math.max(1, Math.ceil(total / page_size)),
    rowCount: total,
    onPaginationChange: on_pagination_change,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: sortable ? getSortedRowModel() : undefined,
  })
}