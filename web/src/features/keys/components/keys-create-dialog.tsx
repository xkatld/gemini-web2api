import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Copy, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { create_key, fetch_models, type ApiKey } from '@/lib/api'
import { copy_text } from '@/lib/clipboard'

type CreateDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}

export function KeysCreateDialog({ open, onOpenChange, onDone }: CreateDialogProps) {
  const [name, set_name] = useState('')
  const [rpm, set_rpm] = useState('0')
  const [daily, set_daily] = useState('0')
  const [concurrency, set_concurrency] = useState('0')
  const [models, set_models] = useState('')
  const [created, set_created] = useState<ApiKey | null>(null)
  const models_query = useQuery({
    queryKey: ['models'],
    queryFn: () => fetch_models(),
    enabled: open && !created,
  })
  const selected_models = models.split(',').map((x) => x.trim()).filter(Boolean)

  const toggle_model = (id: string) => {
    const next = selected_models.includes(id)
      ? selected_models.filter((x) => x !== id)
      : [...selected_models, id]
    set_models(next.join(', '))
  }

  const mutation = useMutation({
    mutationFn: () =>
      create_key({
        name: name.trim(),
        rpm: Number(rpm) || 0,
        daily_limit: Number(daily) || 0,
        concurrency: Number(concurrency) || 0,
        models: models
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      }),
    onSuccess: (data) => {
      set_created(data.key)
      toast.success('密钥已创建')
      onDone()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const close = (next: boolean) => {
    if (!next) {
      set_created(null)
      set_name('')
      set_rpm('0')
      set_daily('0')
      set_concurrency('0')
      set_models('')
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>创建 API 密钥</DialogTitle>
          <DialogDescription>
            限制填 0 时使用 config.yaml 默认值
          </DialogDescription>
        </DialogHeader>

        {created ? (
          <div className='space-y-3'>
            <Alert>
              <TriangleAlert />
              <AlertTitle>密钥已创建</AlertTitle>
              <AlertDescription>
                可直接复制到客户端配置中使用，关闭后也能在列表中点击复制。
              </AlertDescription>
            </Alert>
            <div className='flex items-center gap-2'>
              <code className='flex-1 break-all rounded bg-muted px-2 py-1.5 font-mono text-xs'>
                {created.key}
              </code>
              <Button
                variant='outline'
                size='icon'
                onClick={() => copy_text(created.key, '已复制密钥')}
              >
                <Copy className='h-4 w-4' />
              </Button>
            </div>
          </div>
        ) : (
          <div className='space-y-3'>
            <div className='space-y-2'>
              <Label htmlFor='key-name'>名称</Label>
              <Input
                id='key-name'
                value={name}
                onChange={(e) => set_name(e.target.value)}
                placeholder='my-client'
              />
            </div>
            <div className='grid grid-cols-3 gap-2'>
              <div className='space-y-2'>
                <Label htmlFor='key-rpm'>每分钟请求</Label>
                <Input
                  id='key-rpm'
                  type='number'
                  min={0}
                  value={rpm}
                  onChange={(e) => set_rpm(e.target.value)}
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='key-daily'>每日次数</Label>
                <Input
                  id='key-daily'
                  type='number'
                  min={0}
                  value={daily}
                  onChange={(e) => set_daily(e.target.value)}
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='key-conc'>并发</Label>
                <Input
                  id='key-conc'
                  type='number'
                  min={0}
                  value={concurrency}
                  onChange={(e) => set_concurrency(e.target.value)}
                />
              </div>
            </div>
            <div className='space-y-2'>
              <div className='flex items-center justify-between gap-2'>
                <Label htmlFor='key-models'>模型限制</Label>
                <span className='text-xs text-muted-foreground'>
                  {selected_models.length ? `已选 ${selected_models.length} 个` : '全部模型可用'}
                </span>
              </div>
              {(models_query.data?.items ?? []).length > 0 && (
                <div className='flex max-h-24 flex-wrap gap-1.5 overflow-y-auto'>
                  {(models_query.data?.items ?? []).map((m) => {
                    const active = selected_models.includes(m.id)
                    return (
                      <button
                        key={m.id}
                        type='button'
                        onClick={() => toggle_model(m.id)}
                        className={
                          active
                            ? 'rounded-full bg-primary px-2.5 py-1 text-xs text-primary-foreground'
                            : 'rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground'
                        }
                      >
                        {m.id}
                      </button>
                    )
                  })}
                </div>
              )}
              <Input
                id='key-models'
                value={models}
                onChange={(e) => set_models(e.target.value)}
                placeholder='点击上方标签快速选择，也可手输模型别名逗号分隔'
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant='outline' onClick={() => close(false)}>
            关闭
          </Button>
          {!created && (
            <Button
              onClick={() => mutation.mutate()}
              disabled={!name.trim() || mutation.isPending}
            >
              {mutation.isPending ? '创建中...' : '创建'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}