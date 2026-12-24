import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { CircleAlert, Loader2 } from 'lucide-react'
import { login } from '@/lib/api'
import { Logo } from '@/assets/logo'
import { PasswordInput } from '@/components/password-input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function SignIn() {
  const navigate = useNavigate()
  const [username, set_username] = useState('')
  const [password, set_password] = useState('')
  const [error, set_error] = useState('')
  const [loading, set_loading] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    set_loading(true)
    set_error('')
    try {
      await login(username, password)
      navigate({ to: '/' })
    } catch {
      set_error('用户名或密码错误')
    } finally {
      set_loading(false)
    }
  }

  return (
    <div className='flex min-h-svh items-center justify-center bg-muted/40 p-4'>
      <Card className='w-full max-w-sm'>
        <CardHeader className='items-center text-center'>
          <div className='mx-auto flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground'>
            <Logo className='size-6' />
          </div>
          <CardTitle className='text-2xl'>gemini-web2api</CardTitle>
          <CardDescription>登录管理面板</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className='space-y-4'>
            <div className='space-y-2'>
              <Label htmlFor='username'>用户名</Label>
              <Input
                id='username'
                value={username}
                onChange={(e) => set_username(e.target.value)}
                autoComplete='username'
                autoFocus
                required
              />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='password'>密码</Label>
              <PasswordInput
                id='password'
                value={password}
                onChange={(e) => set_password(e.target.value)}
                autoComplete='current-password'
                required
              />
            </div>
            {error && (
              <Alert variant='destructive'>
                <CircleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type='submit' className='w-full' disabled={loading}>
              {loading && <Loader2 className='animate-spin' />}
              {loading ? '登录中...' : '登录'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}