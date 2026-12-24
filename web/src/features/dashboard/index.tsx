import { useQuery } from '@tanstack/react-query'
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Header } from '@/components/layout/header'
import { HeaderActions } from '@/components/layout/header-actions'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { fetch_overview, format_number } from '@/lib/api'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'
import { RequestsChart } from './components/requests-chart'

const stat_cards = [
  { key: 'accounts', title: '账号', icon: Users, tone: 'text-sky-600 dark:text-sky-400' },
  { key: 'ok', title: '可用', icon: CheckCircle2, tone: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'requests', title: '请求', icon: Activity, tone: 'text-violet-600 dark:text-violet-400' },
  { key: 'errors', title: '错误', icon: AlertTriangle, tone: 'text-amber-600 dark:text-amber-400' },
] as const

export function Dashboard() {
  const is_mobile = useIsMobile()
  const { data, refetch, isFetching, isPending } = useQuery({
    queryKey: ['overview'],
    queryFn: fetch_overview,
    refetchInterval: 30_000,
  })
  const accounts = data?.accounts
  const stats = data?.stats

  const values = {
    accounts: {
      value: accounts?.total ?? 0,
      hint: `${accounts?.enabled ?? 0} 个已启用`,
    },
    ok: {
      value: accounts?.ok ?? 0,
      hint: `${accounts?.expired ?? 0} 个已过期 · ${accounts?.cooling ?? 0} 个冷却中`,
    },
    requests: {
      value: format_number(stats?.total ?? 0),
      hint: `输入 ${format_number(stats?.input_tokens ?? 0)} / 输出 ${format_number(stats?.output_tokens ?? 0)}`,
    },
    errors: {
      value: format_number(stats?.errors ?? 0),
      hint: `${accounts?.full ?? 0} 个额度用尽`,
    },
  }

  const models = (stats?.models ?? []).slice(0, 8)
  const max_total = Math.max(1, ...models.map((m) => m.total))

  return (
    <>
      <Header fixed>
        <HeaderActions />
      </Header>

      <Main className='flex flex-1 flex-col gap-4 sm:gap-6'>
        <PageHeader title='概览' description='账号、请求与用量概览'>
          <Button
            variant='outline'
            size='sm'
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={isFetching ? 'animate-spin' : ''} />
            刷新
          </Button>
        </PageHeader>

        <div className='grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4'>
          {stat_cards.map(({ key, title, icon: Icon, tone }) => (
            <Card key={key} className='gap-2 py-4 sm:gap-3 sm:py-5'>
              <CardHeader className='flex flex-row items-center justify-between space-y-0 px-4 sm:px-5'>
                <CardTitle className='text-sm font-medium text-muted-foreground'>
                  {title}
                </CardTitle>
                <Icon className={cn('size-4', tone)} />
              </CardHeader>
              <CardContent className='px-4 sm:px-5'>
                {isPending ? (
                  <>
                    <Skeleton className='h-8 w-16' />
                    <Skeleton className='mt-2 h-3 w-28' />
                  </>
                ) : (
                  <>
                    <div className='text-xl font-bold tabular-nums sm:text-2xl'>
                      {values[key].value}
                    </div>
                    <p className='mt-1 line-clamp-2 text-xs text-muted-foreground'>
                      {values[key].hint}
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className='gap-0 py-3'>
          <CardContent className='grid grid-cols-1 gap-3 px-4 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-border sm:px-5 [&>div:first-child]:sm:pr-5 [&>div:last-child]:sm:pl-5'>
            <div>
              <div className='text-xs text-muted-foreground'>模型列表缓存命中率</div>
              <div className='mt-1 text-lg font-semibold tabular-nums'>
                {data?.cache?.models?.hit_rate != null
                  ? `${data.cache.models.hit_rate}%`
                  : '-'}
                <span className='ml-2 text-xs font-normal text-muted-foreground'>
                  {data?.cache?.models
                    ? `${data.cache.models.hits} 命中 / ${data.cache.models.misses} 未命中`
                    : ''}
                </span>
              </div>
            </div>
            <div>
              <div className='text-xs text-muted-foreground'>页面令牌缓存命中率</div>
              <div className='mt-1 text-lg font-semibold tabular-nums'>
                {data?.cache?.tokens?.hit_rate != null
                  ? `${data.cache.tokens.hit_rate}%`
                  : '-'}
                <span className='ml-2 text-xs font-normal text-muted-foreground'>
                  {data?.cache?.tokens
                    ? `${data.cache.tokens.hits} 命中 / ${data.cache.tokens.misses} 未命中`
                    : ''}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className='grid gap-4 lg:grid-cols-7'>
          <Card className='lg:col-span-4'>
            <CardHeader>
              <CardTitle>请求趋势</CardTitle>
              <CardDescription>最近 14 天成功与失败</CardDescription>
            </CardHeader>
            <CardContent className='ps-2'>
              {isPending ? (
                <Skeleton className='mx-4 h-60 sm:h-80' />
              ) : (
                <RequestsChart days={stats?.days ?? []} height={is_mobile ? 240 : 320} />
              )}
            </CardContent>
          </Card>

          <Card className='lg:col-span-3'>
            <CardHeader>
              <CardTitle>模型排行</CardTitle>
              <CardDescription>按请求数排序</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow className='hover:bg-transparent'>
                    <TableHead>模型</TableHead>
                    <TableHead className='text-end'>请求</TableHead>
                    <TableHead className='text-end'>Token</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isPending ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell><Skeleton className='h-4 w-28' /></TableCell>
                        <TableCell><Skeleton className='ms-auto h-4 w-10' /></TableCell>
                        <TableCell><Skeleton className='ms-auto h-4 w-12' /></TableCell>
                      </TableRow>
                    ))
                  ) : models.length ? (
                    models.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell className='max-w-28 font-medium sm:max-w-40'>
                          <div className='truncate'>{m.id}</div>
                          <div className='mt-1 h-1 w-full overflow-hidden rounded-full bg-muted'>
                            <div
                              className='h-full rounded-full bg-primary'
                              style={{ width: `${(m.total / max_total) * 100}%` }}
                            />
                          </div>
                        </TableCell>
                        <TableCell className='text-end tabular-nums'>
                          {format_number(m.total)}
                        </TableCell>
                        <TableCell className='text-end tabular-nums'>
                          {format_number(m.input_tokens + m.output_tokens)}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow className='hover:bg-transparent'>
                      <TableCell
                        colSpan={3}
                        className='h-24 text-center text-muted-foreground'
                      >
                        暂无请求
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </Main>
    </>
  )
}