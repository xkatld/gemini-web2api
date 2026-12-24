import { Search as SearchIcon } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type SearchInputProps = {
  value: string
  on_change: (value: string) => void
  placeholder: string
  className?: string
}

export function SearchInput({
  value,
  on_change,
  placeholder,
  className,
}: SearchInputProps) {
  return (
    <div className={cn('relative w-full max-w-xs', className)}>
      <SearchIcon className='absolute inset-s-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' />
      <Input
        value={value}
        onChange={(e) => on_change(e.target.value)}
        placeholder={placeholder}
        className='ps-8'
      />
    </div>
  )
}