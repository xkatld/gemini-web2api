import { useMemo } from 'react'
import { flexRender } from '@tanstack/react-table'
import { Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useServerPagination } from '@/hooks/use-server-pagination'
import { type Account } from '@/lib/api'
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
import { accounts_columns, type AccountActions } from './accounts-columns'
import { AccountsCards } from './accounts-cards'

type AccountsTableProps = AccountActions & {
  data: Account[]
  total: number
  page: number
  page_size: number
  loading: boolean
  first_loading: boolean
  on_page: (page: number) => void
  on_page_size: (size: number) => void
}

export function AccountsTable({
  data,
  total,
  page,
  page_size,
  loading,
  first_loading,
  on_page,
  on_page_size,
  on_toggle,
  on_reset,
  on_delete,
  on_usage,
}: AccountsTableProps) {
  const columns = useMemo(
    () => accounts_columns({ on_toggle, on_reset, on_delete, on_usage }),
    [on_toggle, on_reset, on_delete, on_usage]
  )

  const table = useServerPagination({
    data,
    columns,
    page,
    page_size,
    total,
    sortable: true,
    on_page,
    on_page_size,
  })

  return (
    <div className='flex flex-1 flex-col gap-4'>
      <div className={cn('md:hidden', loading && !first_loading && 'opacity-60')}>
        <AccountsCards
          data={data}
          first_loading={first_loading}
          on_toggle={on_toggle}
          on_reset={on_reset}
          on_delete={on_delete}
          on_usage={on_usage}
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
                  <TableHead
                    key={header.id}
                    colSpan={header.colSpan}
                    className='bg-muted/50'
                  >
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
          {first_loading ? (
            <TableSkeleton rows={page_size > 10 ? 10 : page_size} columns={columns.length} />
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
              icon={Users}
              text='暂无账号，导入 JSON 添加'
            />
          )}
        </Table>
      </div>
      <DataTablePagination table={table} className='mt-auto' />
    </div>
  )
}