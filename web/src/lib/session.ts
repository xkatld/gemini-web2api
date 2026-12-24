import { logout } from '@/lib/api'

export async function logout_and_redirect() {
  await logout().catch(() => undefined)
  window.location.href = '/sign-in'
}