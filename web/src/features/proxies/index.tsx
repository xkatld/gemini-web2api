import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Globe, Plus, RefreshCw, Trash2, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Header } from '@/components/layout/header'
import { HeaderActions } from '@/components/layout/header-actions'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { TableEmpty, TableSkeleton } from '@/components/data-table'
import { CardEmpty, CardListSkeleton } from '@/components/card-list'
import { StatusBadge } from '@/components/status-badge'
import {
  add_proxies,
  delete_proxy,
  fetch_proxies,
  format_time,
  test_proxies,
  test_proxy,
  type ProxyItem,
} from '@/lib/api'
import { cn } from '@/lib/utils'

function LatencyBadge({ item }: { item: ProxyItem }) {
  if (!item.tested_at)
    return <span className='text-xs text-muted-foreground'>未测试</span>
  if (!item.ok) return <span className='text-xs text-destructive'>不可用</span>
  return (
    <span
      className={cn(
        'text-xs font-medium tabular-nums',
        item.latency_ms < 500
          ? 'text-emerald-600 dark:text-emerald-400'
          : item.latency_ms < 1500
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-destructive'
      )}
    >
      {item.latency_ms} ms
    </span>
  )
}

function ProxyStatus({ item }: { item: ProxyItem }) {
  if (item.ok) return <StatusBadge tone='success'>可用</StatusBadge>
  if (!item.tested_at) return <StatusBadge tone='muted'>未测试</StatusBadge>
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <StatusBadge tone='danger'>不可用</StatusBadge>
      </TooltipTrigger>
      <TooltipContent className='max-w-80'>
        {item.error || '连接失败'}
      </TooltipContent>
    </Tooltip>
  )
}

export function ProxiesPage() {
  const [add_open, set_add_open] = useState(false)
  const [text, set_text] = useState('')
  const [deleting, set_deleting] = useState<ProxyItem | null>(null)

  const { data, refetch, isFetching, isPending } = useQuery({
    queryKey: ['proxies'],
    queryFn: fetch_proxies,
  })

  const add = useMutation({
    mutationFn: () => add_proxies(text),
    onSuccess: (result) => {
      if (result.added.length) toast.success(`已添加 ${result.added.length} 个代理`)
      if (result.invalid.length)
        toast.error(`${result.invalid.length} 行无效：${result.invalid.slice(0, 3).join('、')}`)
      if (result.added.length) {
        set_text('')
        set_add_open(false)
      }
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const test_all = useMutation({
    mutationFn: test_proxies,
    onSuccess: (result) => {
      const ok = result.items.filter((p) => p.ok).length
      toast.success(`测活完成：可用 ${ok} / ${result.items.length}，已重新轮询绑定`)
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const test_one = useMutation({
    mutationFn: (id: string) => test_proxy(id),
    onSuccess: (result) => {
      if (result.proxy.ok) toast.success(`可用，延迟 ${result.proxy.latency_ms} ms`)
      else toast.error(result.proxy.error || '代理不可用')
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => delete_proxy(id),
    onSuccess: () => {
      toast.success('代理已删除，已重新轮询绑定')
      set_deleting(null)
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const items = data?.items ?? []

  return (
    <>
      <Header fixed>
        <HeaderActions />
      </Header>

      <Main className='flex flex-1 flex-col gap-4 sm:gap-6'>
        <PageHeader
          title='代理'
          description='批量添加 http/https 代理，测活后按轮询绑定到可用账号'
        >
          <Button
            variant='outline'
            size='sm'
            onClick={() => test_all.mutate()}
            disabled={test_all.isPending || !items.length}
          >
            <Zap className={test_all.isPending ? 'animate-pulse' : ''} />
            {test_all.isPending ? '测活中...' : '全部测活'}
          </Button>
          <Button size='sm' onClick={() => set_add_open(true)}>
            <Plus />
            批量添加
          </Button>
        </PageHeader>

        <div className='flex flex-wrap items-center gap-2'>
          <span className='text-sm text-muted-foreground'>
            {items.length} 个代理 · {items.filter((p) => p.ok).length} 个可用
          </span>
          {isFetching && !isPending && (
            <RefreshCw className='size-3.5 animate-spin text-muted-foreground' />
          )}
        </div>

        <div className='space-y-3 md:hidden'>
          {isPending ? (
            <CardListSkeleton rows={3} />
          ) : items.length ? (
            items.map((item) => (
              <div key={item.id} className='rounded-lg border bg-card p-3'>
                <div className='flex items-start justify-between gap-2'>
                  <code className='truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs'>
                    {item.url}
                  </code>
                  <div className='flex shrink-0 items-center gap-1'>
                    <ProxyStatus item={item} />
                  </div>
                </div>
                <div className='mt-2 flex items-center justify-between text-xs text-muted-foreground'>
                  <span className='flex items-center gap-3'>
                    <LatencyBadge item={item} />
                    <span>绑定 {item.bindings} 个账号</span>
                  </span>
                  <span>{format_time(item.tested_at)}</span>
                </div>
                <div className='mt-2 flex items-center justify-end gap-2'>
                  <Button
                    variant='outline'
                    size='sm'
                    onClick={() => test_one.mutate(item.id)}
                    disabled={test_one.isPending}
                  >
                    <Zap className='size-3.5' />
                    测活
                  </Button>
                  <Button
                    variant='outline'
                    size='sm'
                    className='text-destructive'
                    onClick={() => set_deleting(item)}
                  >
                    <Trash2 className='size-3.5' />
                    删除
                  </Button>
                </div>
              </div>
            ))
          ) : (
            <CardEmpty
              icon={Globe}
              text='暂无代理，批量添加后测活即可自动轮询绑定'
            />
          )}
        </div>

        <div className='hidden overflow-hidden rounded-md border md:block'>
          <Table>
            <TableHeader>
              <TableRow className='hover:bg-transparent'>
                <TableHead className='bg-muted/50'>地址</TableHead>
                <TableHead className='bg-muted/50'>状态</TableHead>
                <TableHead className='bg-muted/50'>延迟</TableHead>
                <TableHead className='bg-muted/50'>绑定账号</TableHead>
                <TableHead className='bg-muted/50'>最近测试</TableHead>
                <TableHead className='bg-muted/50'></TableHead>
              </TableRow>
            </TableHeader>
            {isPending ? (
              <TableSkeleton rows={4} columns={6} />
            ) : items.length ? (
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <code className='rounded bg-muted px-1.5 py-0.5 font-mono text-xs'>
                        {item.url}
                      </code>
                    </TableCell>
                    <TableCell>
                      <ProxyStatus item={item} />
                    </TableCell>
                    <TableCell>
                      <LatencyBadge item={item} />
                    </TableCell>
                    <TableCell className='tabular-nums'>
                      {item.bindings}
                    </TableCell>
                    <TableCell className='whitespace-nowrap text-xs text-muted-foreground'>
                      {format_time(item.tested_at)}
                    </TableCell>
                    <TableCell>
                      <div className='flex items-center justify-end gap-1'>
                        <Button
                          variant='ghost'
                          size='icon'
                          className='h-8 w-8'
                          onClick={() => test_one.mutate(item.id)}
                          disabled={test_one.isPending}
                        >
                          <span className='sr-only'>测活</span>
                          <Zap className='h-4 w-4' />
                        </Button>
                        <Button
                          variant='ghost'
                          size='icon'
                          className='h-8 w-8 text-destructive'
                          onClick={() => set_deleting(item)}
                        >
                          <span className='sr-only'>删除</span>
                          <Trash2 className='h-4 w-4' />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            ) : (
              <TableEmpty
                columns={6}
                icon={Globe}
                text='暂无代理，批量添加后测活即可自动轮询绑定'
              />
            )}
          </Table>
        </div>
      </Main>

      <Dialog open={add_open} onOpenChange={set_add_open}>
        <DialogContent className='sm:max-w-lg'>
          <DialogHeader>
            <DialogTitle>批量添加代理</DialogTitle>
            <DialogDescription>
              每行一个，支持 http/https，无协议默认 http，自动去重
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={text}
            onChange={(e) => set_text(e.target.value)}
            placeholder={
              'http://user:pass@1.2.3.4:8080\nhttps://5.6.7.8:3128\n9.10.11.12:8888'
            }
            className='field-sizing-fixed h-48 resize-none overflow-y-auto font-mono text-xs'
          />
          <DialogFooter>
            <Button variant='outline' onClick={() => set_add_open(false)}>
              取消
            </Button>
            <Button
              onClick={() => add.mutate()}
              disabled={!text.trim() || add.isPending}
            >
              {add.isPending ? '添加中...' : '添加'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) set_deleting(null)
        }}
        title='删除代理'
        desc={`删除 ${deleting?.url ?? ''}？其绑定账号将重新轮询分配。`}
        destructive
        confirmText='删除'
        isLoading={remove.isPending}
        handleConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
        }}
      />
    </>
  )
}