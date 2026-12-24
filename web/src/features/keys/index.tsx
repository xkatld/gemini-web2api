import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Header } from '@/components/layout/header'
import { HeaderActions } from '@/components/layout/header-actions'
import { Main } from '@/components/layout/main'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { SearchInput } from '@/components/search-input'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import {
  delete_key,
  fetch_keys,
  patch_key,
  rotate_key,
  type ApiKey,
} from '@/lib/api'
import { KeysCreateDialog } from './components/keys-create-dialog'
import { KeysTable } from './components/keys-table'

export function Keys() {
  const [page, set_page] = useState(1)
  const [page_size, set_page_size] = useState(10)
  const [search, set_search] = useState('')
  const [create_open, set_create_open] = useState(false)
  const [deleting, set_deleting] = useState<ApiKey | null>(null)
  const [rotating, set_rotating] = useState<ApiKey | null>(null)
  const debounced_search = useDebouncedValue(search)

  const { data, refetch, isFetching, isPending } = useQuery({
    queryKey: ['keys', page, page_size, debounced_search],
    queryFn: () => fetch_keys({ page, page_size, search: debounced_search }),
  })

  const patch = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      patch_key(id, { enabled }),
    onSuccess: () => refetch(),
    onError: (error: Error) => toast.error(error.message),
  })

  const rotate = useMutation({
    mutationFn: (id: string) => rotate_key(id),
    onSuccess: () => {
      toast.success('密钥已轮换')
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => delete_key(id),
    onSuccess: () => {
      toast.success('密钥已删除')
      set_deleting(null)
      refetch()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  return (
    <>
      <Header fixed>
        <HeaderActions />
      </Header>

      <Main className='flex flex-1 flex-col gap-4 sm:gap-6'>
        <PageHeader
          title='API 密钥'
          description='OpenAI 兼容客户端使用的密钥，限制按密钥生效'
        >
          <Button size='sm' onClick={() => set_create_open(true)}>
            <Plus />
            创建密钥
          </Button>
        </PageHeader>

        <div className='flex flex-wrap items-center gap-2'>
          <SearchInput
            value={search}
            on_change={(value) => {
              set_search(value)
              set_page(1)
            }}
            placeholder='搜索密钥'
          />
          <span className='text-sm text-muted-foreground'>
            {data?.total ?? 0} 个密钥
          </span>
        </div>

        <KeysTable
          data={data?.items ?? []}
          total={data?.total ?? 0}
          page={page}
          page_size={page_size}
          loading={isFetching}
          first_loading={isPending}
          on_page={set_page}
          on_page_size={(size) => {
            set_page_size(size)
            set_page(1)
          }}
          on_toggle={(key) => patch.mutate({ id: key.id, enabled: !key.enabled })}
          on_rotate={(key) => set_rotating(key)}
          on_delete={(key) => set_deleting(key)}
        />
      </Main>

      <KeysCreateDialog
        open={create_open}
        onOpenChange={set_create_open}
        onDone={() => refetch()}
      />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) set_deleting(null)
        }}
        title='删除 API 密钥'
        desc={`删除密钥 ${deleting?.name ?? ''}？使用它的客户端将无法继续请求。`}
        destructive
        confirmText='删除'
        isLoading={remove.isPending}
        handleConfirm={() => {
          if (deleting) remove.mutate(deleting.id)
        }}
      />

      <ConfirmDialog
        open={!!rotating}
        onOpenChange={(open) => {
          if (!open) set_rotating(null)
        }}
        title='轮换 API 密钥'
        desc={`轮换密钥 ${rotating?.name ?? ''}？旧密钥将立即失效，使用旧密钥的客户端需要更新配置。`}
        confirmText='确认轮换'
        isLoading={rotate.isPending}
        handleConfirm={() => {
          if (rotating) rotate.mutate(rotating.id)
          set_rotating(null)
        }}
      />
    </>
  )
}
