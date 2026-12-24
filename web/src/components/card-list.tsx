import { type LucideIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'

export function CardListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className='space-y-3'>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className='rounded-lg border p-3'>
          <Skeleton className='h-4 w-40' />
          <Skeleton className='mt-2 h-3 w-28' />
        </div>
      ))}
    </div>
  )
}

export function CardEmpty({
  icon: Icon,
  text,
}: {
  icon?: LucideIcon
  text: string
}) {
  return (
    <div className='flex flex-col items-center gap-2 rounded-lg border py-12 text-center text-sm text-muted-foreground'>
      {Icon && <Icon className='size-8 opacity-40' />}
      {text}
    </div>
  )
}