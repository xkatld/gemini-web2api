import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export type BadgeTone = 'success' | 'danger' | 'warning' | 'muted'

const TONES: Record<BadgeTone, string> = {
  success: 'border-transparent bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  danger: 'border-transparent bg-destructive/10 text-destructive',
  warning: 'border-transparent bg-amber-500/10 text-amber-600 dark:text-amber-400',
  muted: 'border-transparent bg-muted text-muted-foreground',
}

export function StatusBadge({
  tone,
  children,
  className,
}: {
  tone: BadgeTone
  children: React.ReactNode
  className?: string
}) {
  return (
    <Badge variant='outline' className={cn('px-2.5', TONES[tone], className)}>
      {children}
    </Badge>
  )
}