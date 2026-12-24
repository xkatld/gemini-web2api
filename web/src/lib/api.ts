import axios from 'axios'

const api = axios.create({ baseURL: '/', timeout: 120000 })

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error?.response?.status === 401 &&
      typeof window !== 'undefined' &&
      window.location.pathname !== '/sign-in'
    ) {
      window.location.href = '/sign-in'
    }
    return Promise.reject(error)
  }
)

export type UsageWindow = {
  name: string
  used: number
  display: string
  amount?: number
  limit?: number
  unit?: string
  resetsAt?: string
  runsOutAt?: string
  aside?: boolean
  credits?: boolean
}

export type AccountUsage = {
  plan?: string
  user?: string
  windows?: UsageWindow[]
}

export type AccountStats = {
  requests: number
  errors: number
  last_used: number
  last_error: string
}

export type Account = {
  id: string
  account_id: string
  uid: string
  enabled: boolean
  state: string
  error: string
  plan: string
  region: string
  login_provider: string
  method: string
  expires: number
  usage: AccountUsage | null
  usage_at: number
  created_at: number
  updated_at: number
  cooldown_until: number
  full: boolean
  stats: AccountStats
  proxy: { proxy_id: string; url: string } | null
}

type AccountsPage = {
  items: Account[]
  total: number
  page: number
  page_size: number
}

export type ApiKey = {
  id: string
  name: string
  key: string
  enabled: boolean
  created_at: number
  last_used_at: number
  rpm: number
  daily_limit: number
  concurrency: number
  models: string[]
  requests: number
  errors: number
}

type KeysPage = {
  items: ApiKey[]
  total: number
  page: number
  page_size: number
}

export type LogEntry = {
  ts: number
  key_id: string
  key_name: string
  account_id: string
  account_name: string
  model: string
  requested_model: string
  status: number
  ok: boolean
  input_tokens?: number
  output_tokens?: number
  duration_ms: number
  error: string
}

type LogsPage = {
  items: LogEntry[]
  total: number
  page: number
  page_size: number
}

export type DayStats = {
  date: string
  total: number
  ok: number
  errors: number
  input_tokens: number
  output_tokens: number
}

type Overview = {
  accounts: {
    total: number
    enabled: number
    ok: number
    expired: number
    cooling: number
    full: number
  }
  keys: {
    total: number
    enabled: number
  }
  stats: {
    total: number
    ok: number
    errors: number
    input_tokens: number
    output_tokens: number
    days: DayStats[]
    models: { id: string; total: number; ok: number; errors: number; input_tokens: number; output_tokens: number }[]
  }
  plugin_version: string
  listen: string
  api_keys: number
  started_at: number
  cache: {
    models: {
      hits: number
      misses: number
      total: number
      hit_rate: number | null
      last_refresh_ms: number
    }
    tokens: {
      hits: number
      misses: number
      total: number
      hit_rate: number | null
    }
  }
}

export type ModelItem = {
  id: string
  name: string
  context: number
  output: number
  reasoning: boolean
  attachment: boolean
  rate: number | null
  variants: string[]
}

export type ImportResult = {
  ok: boolean
  id: string
  account_id: string
  error?: string
}

export async function login(username: string, password: string) {
  const { data } = await api.post<{ username: string }>('/api/login', {
    username,
    password,
  })
  return data
}

export async function logout() {
  const { data } = await api.post<{ ok: boolean }>('/api/logout')
  return data
}

export async function fetch_me() {
  const { data } = await api.get<{ username: string }>('/api/me')
  return data
}

export async function fetch_overview() {
  const { data } = await api.get<Overview>('/api/overview')
  return data
}

export async function fetch_accounts(params: {
  page: number
  page_size: number
  search?: string
  status?: string
}) {
  const { data } = await api.get<AccountsPage>('/api/accounts', { params })
  return data
}

export type SignInState = {
  state: 'idle' | 'pending' | 'success' | 'failed'
  error: string
  account_id: string
  instructions: string
  url: string
}

export async function signin_start(browser?: string) {
  const { data } = await api.post<SignInState>(
    '/api/accounts/signin/start',
    { browser },
    { timeout: 60000 }
  )
  return data
}

export async function signin_status() {
  const { data } = await api.get<SignInState>('/api/accounts/signin/status')
  return data
}

export async function signin_cancel() {
  const { data } = await api.post<{ ok: boolean }>('/api/accounts/signin/cancel')
  return data
}

export async function guest_login() {
  const { data } = await api.post<{ account: Account }>('/api/accounts/guest')
  return data
}

export async function import_account_cookies(payload: {
  cookies: string
  proxy_id?: string
}) {
  const { data } = await api.post<{
    items: Account[]
    count: number
    account: Account
  }>('/api/accounts/import-cookie', payload, { timeout: 120000 })
  return data
}

export async function patch_account(id: string, body: { enabled?: boolean; reset?: boolean }) {
  const { data } = await api.patch<{ account: Account }>(`/api/accounts/${id}`, body)
  return data
}

export async function delete_account(id: string) {
  const { data } = await api.delete<{ ok: boolean }>(`/api/accounts/${id}`)
  return data
}

export async function fetch_keys(params: { page: number; page_size: number; search?: string }) {
  const { data } = await api.get<KeysPage>('/api/keys', { params })
  return data
}

export async function create_key(body: {
  name: string
  rpm?: number
  daily_limit?: number
  concurrency?: number
  models?: string[]
}) {
  const { data } = await api.post<{ key: ApiKey }>('/api/keys', body)
  return data
}

export async function patch_key(
  id: string,
  body: { name?: string; enabled?: boolean; rpm?: number; daily_limit?: number; concurrency?: number; models?: string[] }
) {
  const { data } = await api.patch<{ key: ApiKey }>(`/api/keys/${id}`, body)
  return data
}

export async function rotate_key(id: string) {
  const { data } = await api.post<{ key: ApiKey }>(`/api/keys/${id}/rotate`)
  return data
}

export async function delete_key(id: string) {
  const { data } = await api.delete<{ ok: boolean }>(`/api/keys/${id}`)
  return data
}

export async function fetch_logs(params: {
  page: number
  page_size: number
  status?: string
  model?: string
  key_id?: string
  search?: string
}) {
  const { data } = await api.get<LogsPage>('/api/logs', { params })
  return data
}

export async function clear_logs() {
  const { data } = await api.delete<{ ok: boolean }>('/api/logs')
  return data
}

export async function fetch_models(force = false) {
  const { data } = await api.get<{ items: ModelItem[] }>('/api/models', {
    params: force ? { refresh: 1 } : {},
    timeout: 120000,
  })
  return data
}

export async function fetch_accounts_usage() {
  const { data } = await api.post<{
    total: number
    ok: number
    failed: number
    errors: Array<{ account_id: string; error: string }>
  }>('/api/accounts/usage', null, { timeout: 180000 })
  return data
}

export async function fetch_account_usage(id: string) {
  const { data } = await api.post<{ account: Account }>(
    `/api/accounts/${id}/usage`,
    null,
    { timeout: 60000 }
  )
  return data
}

export function format_time(ms: number) {
  if (!ms) return '-'
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function format_duration(ms: number) {
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

export function format_number(n: number) {
  if (!n) return '0'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`
  return String(n)
}

export function mask_key(key: string) {
  if (!key) return ''
  if (key.length <= 16) return key
  return `${key.slice(0, 12)}...${key.slice(-4)}`
}

export type ProxyItem = {
  id: string
  url: string
  ok: boolean
  latency_ms: number
  error: string
  tested_at: number
  created_at: number
  bindings: number
}

export async function fetch_proxies() {
  const { data } = await api.get<{ items: ProxyItem[] }>('/api/proxies')
  return data
}

export async function add_proxies(text: string) {
  const { data } = await api.post<{ added: ProxyItem[]; invalid: string[] }>('/api/proxies', { text })
  return data
}

export async function delete_proxy(id: string) {
  const { data } = await api.delete<{ ok: boolean }>(`/api/proxies/${id}`)
  return data
}

export async function test_proxies() {
  const { data } = await api.post<{ items: ProxyItem[] }>('/api/proxies/test', null, { timeout: 60000 })
  return data
}

export async function test_proxy(id: string) {
  const { data } = await api.post<{ proxy: ProxyItem }>(`/api/proxies/${id}/test`, null, { timeout: 30000 })
  return data
}

export type AdminSettings = {
  username: string
  session_hours: number
}

export async function fetch_admin() {
  const { data } = await api.get<AdminSettings>('/api/admin')
  return data
}

export async function update_admin(body: {
  username: string
  password?: string
  session_hours: number
}) {
  const { data } = await api.put<{ ok: boolean; relogin: boolean }>('/api/admin', body)
  return data
}
