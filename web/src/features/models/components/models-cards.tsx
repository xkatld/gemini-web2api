import { Boxes } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { CardEmpty, CardListSkeleton } from '@/components/card-list'
import { format_number, type ModelItem } from '@/lib/api'

type ModelsCardsProps = {
  data: ModelItem[]
  first_loading: boolean
  empty_text: string
}

export function ModelsCards({
  data,
  first_loading,
  empty_text,
}: ModelsCardsProps) {
  if (first_loading) return <CardListSkeleton rows={4} />
  if (!data.length) return <CardEmpty icon={Boxes} text={empty_text} />
  return (
    <div className='space-y-3'>
      {data.map((m) => (
        <div key={m.id} className='rounded-lg border bg-card p-3'>
          <div className='flex items-start justify-between gap-2'>
            <div className='min-w-0'>
              <div className='truncate text-sm font-medium'>{m.name}</div>
              <div className='truncate text-xs text-muted-foreground'>
                {m.id}
              </div>
            </div>
            <span className='shrink-0 text-xs tabular-nums text-muted-foreground'>
              {m.rate != null ? `${m.rate}x` : '-'}
            </span>
          </div>
          <div className='mt-2 flex flex-wrap gap-1'>
            {m.reasoning && <Badge variant='secondary'>推理</Badge>}
            {m.attachment && <Badge variant='secondary'>图片</Badge>}
            {m.variants.map((v) => (
              <Badge key={v} variant='outline'>
                {v}
              </Badge>
            ))}
          </div>
          <div className='mt-2 flex items-center gap-3 text-xs text-muted-foreground'>
            <span>上下文 {format_number(m.context)}</span>
            <span>输出 {format_number(m.output)}</span>
          </div>
        </div>
      ))}
    </div>
  )
}