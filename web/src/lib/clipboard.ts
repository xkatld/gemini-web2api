import { toast } from 'sonner'

export function copy_text(text: string, message = '已复制') {
  navigator.clipboard?.writeText(text)
  toast.success(message)
}