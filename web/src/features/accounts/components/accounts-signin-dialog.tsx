import { useEffect, useState } from 'react'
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
import { signin_cancel, signin_start, signin_status } from '@/lib/api'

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
  const [started, set_started] = useState(false)

  const start = useMutation({
    mutationFn: () => signin_start(),
    onSuccess: () => set_started(true),
    onError: (error: Error) => toast.error(error.message),
  })

  const status = useQuery({
    queryKey: ['signin-status'],
    queryFn: signin_status,
    enabled: open && started,
    refetchInterval: (query) =>
      query.state.data?.state === 'pending' ? 2000 : false,
  })

  useEffect(() => {
    if (!open) {
      set_started(false)
      return
    }
    start.mutate()
  }, [open])

  useEffect(() => {
    if (status.data?.state === 'success') {
      toast.success(`登录成功：${status.data.account_id}`)
      onDone()
    }
    if (status.data?.state === 'failed') {
      toast.error(status.data.error || '登录失败')
    }
  }, [status.data?.state])

  const state = status.data?.state ?? (start.isPending ? 'pending' : 'idle')
  const instructions =
    status.data?.instructions ||
    '请在浏览器中完成 Google 账号登录，登录完成后会自动保存账号。'

  const close = (next: boolean) => {
    if (!next && state === 'pending') {
      signin_cancel().catch(() => {})
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>登录 Google 账号</DialogTitle>
          <DialogDescription>{instructions}</DialogDescription>
        </DialogHeader>

        <div className='space-y-3 text-sm'>
          {state === 'pending' && (
            <div className='flex items-center gap-2 text-muted-foreground'>
              <Loader2 className='size-4 animate-spin' />
              等待登录完成...
            </div>
          )}
          {state === 'success' && (
            <div className='text-emerald-600 dark:text-emerald-400'>
              登录成功：{status.data?.account_id}
            </div>
          )}
          {state === 'failed' && (
            <div className='break-all text-destructive'>
              {status.data?.error || '登录失败'}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant='outline' onClick={() => close(false)}>
            关闭
          </Button>
          {state === 'failed' && (
            <Button onClick={() => start.mutate()} disabled={start.isPending}>
              重试
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
