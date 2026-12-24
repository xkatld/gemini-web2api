import {
  LayoutDashboard,
  Users,
  Boxes,
  KeyRound,
  ScrollText,
  Globe,
  UserCog,
} from 'lucide-react'
import { type SidebarData } from '../types'

export const sidebarData: SidebarData = {
  user: {
    name: 'gemini-web2api',
    email: '本地面板',
    avatar: '',
  },
  teams: [
    {
      name: 'gemini-web2api',
      logo: Boxes,
      plan: 'Gemini 网页版 转 OpenAI API',
    },
  ],
  navGroups: [
    {
      title: '导航',
      items: [
        {
          title: '概览',
          url: '/',
          icon: LayoutDashboard,
        },
        {
          title: '账号',
          url: '/accounts',
          icon: Users,
        },
        {
          title: 'API 密钥',
          url: '/keys',
          icon: KeyRound,
        },
        {
          title: '日志',
          url: '/logs',
          icon: ScrollText,
        },
        {
          title: '代理',
          url: '/proxies',
          icon: Globe,
        },
        {
          title: '模型',
          url: '/models',
          icon: Boxes,
        },
      ],
    },
    {
      title: '设置',
      items: [
        {
          title: '管理员',
          url: '/settings/admin',
          icon: UserCog,
        },
      ],
    },
  ],
}
