import { useEffect, useState } from 'react'

export function useDebouncedValue<T>(value: T, delay = 300) {
  const [debounced, set_debounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => set_debounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])

  return debounced
}