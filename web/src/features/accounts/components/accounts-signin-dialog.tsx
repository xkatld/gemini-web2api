import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { fetch_proxies, import_account_cookies } from '@/lib/api'

type SignInDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}

export function AccountsSignInDialog({
  open,
  onOpenChange,
  onDone,
}: SignInDialogProps) {
  const [cookie_json, set_cookie_json] = useState('')
  const [proxy_id, set_proxy_id] = useState('direct')
  const [error_text, set_error_text] = useState('')

  const proxies = useQuery({
    queryKey: ['proxies'],
    queryFn: fetch_proxies,
    enabled: open,
  })

  const submit = useMutation({
    mutationFn: () =>
      import_account_cookies({
        cookies: cookie_json,
        proxy_id: proxy_id === 'direct' ? '' : proxy_id,
      }),
    onSuccess: (result) => {
      const emails = result.items.map((a) => a.account_id).join('、')
      toast.success(`授权成功，共导入 ${result.items.length} 个账号：${emails}`)
      set_cookie_json('')
      set_error_text('')
      onDone()
      onOpenChange(false)
    },
    onError: (error: any) => {
      const message = error?.response?.data?.error || error?.message || '授权失败'
      set_error_text(message)
      toast.error(message)
    },
  })

  const close = (next: boolean) => {
    if (!next) set_error_text('')
    onOpenChange(next)
  }

  const usable_proxies = (proxies.data?.items ?? []).filter((p) => p.ok)

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className='flex max-h-[85vh] flex-col gap-3 overflow-hidden sm:max-w-xl'>
        <DialogHeader className='shrink-0 pr-6'>
          <DialogTitle>Cookie 授权 Google 账号</DialogTitle>
          <DialogDescription>
            使用 PC 已登录浏览器的 Cookie 直接授权，支持批量粘贴多份导出 JSON。
          </DialogDescription>
        </DialogHeader>

        <div className='min-h-0 flex-1 space-y-3 overflow-y-auto text-sm'>
          <ol className='list-decimal space-y-0.5 pl-5 text-xs text-muted-foreground'>
            <li>
              在 PC 浏览器登录 Google 账号并打开{' '}
              <span className='font-mono text-foreground'>gemini.google.com/app</span>
            </li>
            <li>用 Cookie-Editor 导出 JSON 并复制，多份导出可连续粘贴在一起</li>
            <li>提交后自动识别并导入 Cookie 内全部已登录账号</li>
          </ol>

          <div className='space-y-2'>
            <div className='flex items-center justify-between gap-2'>
              <Label htmlFor='cookie-json'>Cookie-Editor 导出 JSON</Label>
              <div className='flex items-center gap-2 text-xs text-muted-foreground'>
                <span>{cookie_json.length.toLocaleString()} 字符</span>
                {cookie_json && (
                  <button
                    type='button'
                    className='text-foreground underline-offset-2 hover:underline'
                    onClick={() => {
                      set_cookie_json('')
                      set_error_text('')
                    }}
                  >
                    清空
                  </button>
                )}
              </div>
            </div>
            <Textarea
              id='cookie-json'
              wrap='off'
              value={cookie_json}
              onChange={(e) => set_cookie_json(e.target.value)}
              placeholder='粘贴 Cookie-Editor 导出的 JSON 数组，多份数组可换行或连续粘贴'
              className='field-sizing-fixed h-36 resize-none overflow-auto font-mono text-xs'
            />
          </div>

          <div className='space-y-2'>
            <Label>出口代理</Label>
            <Select value={proxy_id} onValueChange={set_proxy_id}>
              <SelectTrigger className='w-full'>
                <SelectValue placeholder='默认直连' />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='direct'>默认直连</SelectItem>
                {usable_proxies.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.url}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className='text-xs text-muted-foreground'>
              若服务端访问 Google 需要代理，请选择与 PC 浏览器登录时相同出口的代理。
            </p>
          </div>

          {error_text && (
            <div className='max-h-24 overflow-y-auto rounded-md bg-destructive/10 p-2 text-xs break-words text-destructive'>
              {error_text}
            </div>
          )}
        </div>

        <DialogFooter className='shrink-0 border-t pt-3 sm:pt-4'>
          <Button variant='outline' onClick={() => close(false)}>
            关闭
          </Button>
          <Button
            onClick={() => submit.mutate()}
            disabled={!cookie_json.trim() || submit.isPending}
          >
            {submit.isPending && <Loader2 className='size-4 animate-spin' />}
            {submit.isPending ? '正在验证...' : '验证并添加'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
