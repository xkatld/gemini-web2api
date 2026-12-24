import { type LucideIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import {
  TableBody,
  TableCell,
  TableRow,
} from '@/components/ui/table'

export function TableSkeleton({
  rows = 5,
  columns = 5,
}: {
  rows?: number
  columns?: number
}) {
  return (
    <TableBody>
      {Array.from({ length: rows }).map((_, r) => (
        <TableRow key={r}>
          {Array.from({ length: columns }).map((_, c) => (
            <TableCell key={c}>
              <Skeleton className='h-4 w-full max-w-28' />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  )
}

export function TableEmpty({
  columns,
  icon: Icon,
  text,
}: {
  columns: number
  icon?: LucideIcon
  text: string
}) {
  return (
    <TableBody>
      <TableRow className='hover:bg-transparent'>
        <TableCell colSpan={columns} className='h-40 text-center'>
          <div className='flex flex-col items-center gap-2 text-muted-foreground'>
            {Icon && <Icon className='size-8 opacity-40' />}
            <span className='text-sm'>{text}</span>
          </div>
        </TableCell>
      </TableRow>
    </TableBody>
  )
}