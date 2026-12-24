import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { LogIn, RefreshCw, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Header } from '@/components/layout/header'
import { HeaderActions } from '@/components/layout/header-actions'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { SearchInput } from '@/components/search-input'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import {
  delete_account,
  fetch_account_usage,
  fetch_accounts,
  fetch_accounts_usage,
  guest_login,
  patch_account,
  type Account,
} from '@/lib/api'
import { AccountsSignInDialog } from './components/accounts-signin-dialog'
import { AccountsTable } from './components/accounts-table'

function match_status(account: Account, status: string) {
  if (status === 'disabled') return !account.enabled
  if (status === 'cooling') return account.enabled && account.cooldown_until > Date.now()
  if (status === 'full') return account.enabled && account.full
  return true
}

export function Accounts() {
  const [page, set_page] = useState(1)
  const [page_size, set_page_size] = useState(10)
  const [search, set_search] = useState('')
  const [status, set_status] = useState('all')
  const [signin_open, set_signin_open] = useState(false)
  const [deleting, set_deleting] = useState<Account | null>(null)
  const debounced_search = useDebouncedValue(search)
  const client_filter = ['disabled', 'cooling', 'full'].includes(status)

  const { data, refetch, isFetching, isPending } = useQuery({
    queryKey: [
      'accounts',
      client_filter ? 1 : page,
      client_filter ? 200 : page_size,
      debounced_search,
      client_filter ? 'all' : status,
    ],
    queryFn: () =>
      fetch_accounts({
        page: client_filter ? 1 : page,
        page_size: client_filter ? 200 : page_size,
        search: debounced_search,
        status: status === 'all' || client_filter ? '' : status,
      }),
  })

  const filtered = client_filter
    ? (data?.items ?? []).filter((a) => match_status(a, status))
    : (data?.items ?? [])
  const items = client_filter
    ? filtered.slice((page - 1) * page_size, page * page_size)
    : filtered

  const guest = useMutation({
    mutationFn: guest_login,
    onSuccess: (result) => {
      toast.success(`已添加访客账号：${result.account.account_id}`)
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { enabled?: boolean; reset?: boolean } }) =>
      patch_account(id, body),
    onSuccess: () => refetch(),
    onError: (error: Error) => toast.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => delete_account(id),
    onSuccess: () => {
      toast.success('账号已删除')
      set_deleting(null)
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const usage_all = useMutation({
    mutationFn: fetch_accounts_usage,
    onSuccess: (result) => {
      if (result.failed > 0) {
        toast.warning(`用量获取完成：成功 ${result.ok} 个，失败 ${result.failed} 个`)
      } else {
        toast.success(`已更新 ${result.ok} 个账号的用量`)
      }
      refetch()
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.error || error?.message || '获取用量失败'),
  })

  const usage_one = useMutation({
    mutationFn: (account: Account) => fetch_account_usage(account.id),
    onSuccess: (result) => {
      toast.success(`已更新用量：${result.account.account_id}`)
      refetch()
    },
    onError: (error: any) =>
      toast.error(error?.response?.data?.error || error?.message || '获取用量失败'),
  })

  return (
    <>
      <Header fixed>
        <HeaderActions />
      </Header>

      <Main className='flex flex-1 flex-col gap-4 sm:gap-6'>
        <PageHeader
          title='账号'
          description='登录 Gemini 网页版账号并管理状态'
        >
          <Button
            variant='outline'
            size='sm'
            onClick={() => usage_all.mutate()}
            disabled={usage_all.isPending}
          >
            <RefreshCw className={usage_all.isPending ? 'animate-spin' : ''} />
            获取用量
          </Button>
          <Button
            variant='outline'
            size='sm'
            onClick={() => guest.mutate()}
            disabled={guest.isPending}
          >
            <UserRound />
            访客模式
          </Button>
          <Button size='sm' onClick={() => set_signin_open(true)}>
            <LogIn />
            Cookie 授权账号
          </Button>
        </PageHeader>

        <div className='flex flex-wrap items-center gap-2'>
          <SearchInput
            value={search}
            on_change={(value) => {
              set_search(value)
              set_page(1)
            }}
            placeholder='搜索账号'
          />
          <Select
            value={status}
            onValueChange={(value) => {
              set_status(value)
              set_page(1)
            }}
          >
            <SelectTrigger className='w-40'>
              <SelectValue placeholder='状态' />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='all'>全部状态</SelectItem>
              <SelectItem value='ok'>正常</SelectItem>
              <SelectItem value='expired'>已过期</SelectItem>
              <SelectItem value='cooling'>冷却中</SelectItem>
              <SelectItem value='full'>额度用尽</SelectItem>
              <SelectItem value='disabled'>已禁用</SelectItem>
            </SelectContent>
          </Select>
          <span className='text-sm text-muted-foreground'>
            {client_filter ? `${filtered.length} 个匹配` : `${data?.total ?? 0} 个账号`}
          </span>
        </div>

        <AccountsTable
          data={items}
          total={client_filter ? filtered.length : (data?.total ?? 0)}
          page={page}
          page_size={page_size}
          loading={isFetching}
          first_loading={isPending}
          on_page={set_page}
          on_page_size={(size) => {
            set_page_size(size)
            set_page(1)
          }}
          on_toggle={(account) =>
            patch.mutate({ id: account.id, body: { enabled: !account.enabled } })
          }
          on_reset={(account) =>
            patch.mutate({ id: account.id, body: { reset: true } })
          }
          on_delete={(account) => set_deleting(account)}
          on_usage={(account) => usage_one.mutate(account)}
        />
      </Main>

      <AccountsSignInDialog
        open={signin_open}
        onOpenChange={set_signin_open}
        onDone={() => refetch()}
      />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) set_deleting(null)
        }}
        title='删除账号'
        desc={`从面板删除 ${deleting?.account_id ?? ''}？不会影响 Google 账号。`}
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