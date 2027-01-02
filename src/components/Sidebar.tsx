'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Home,
  Activity,
  GitBranch,
  Zap,
  Settings,
  Layers,
  BookOpen,
  Menu,
  X,
  Terminal,
  AlertTriangle
} from 'lucide-react'
import { cn, isErrorRun } from '@/lib/utils'
import { useState, useEffect } from 'react'
import { useWorkflows } from '@/hooks/useWorkflows'
import { version } from '../../package.json'

const navigation = [
  { name: 'Dashboard', href: '/', icon: Home },
  { name: 'Workflows', href: '/workflows', icon: Activity },
  { name: 'Repositories', href: '/repos', icon: GitBranch },
  { name: 'Triggers', href: '/triggers', icon: Zap },
  { name: 'Wiki', href: '/wiki', icon: BookOpen },
  { name: 'Errors', href: '/errors', icon: AlertTriangle },
  { name: 'Connect CLI', href: '/connect', icon: Terminal },
  { name: 'Settings', href: '/settings', icon: Settings },
]

export function Sidebar() {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const { data: workflowsData } = useWorkflows(100)
  const errorCount = workflowsData?.executions?.filter(
    (e) => isErrorRun(e.status)
  ).length ?? 0
  const runningCount = workflowsData?.executions?.filter(
    (e) => e.status === 'Running'
  ).length ?? 0

  // A next page means there may be older runs that are not counted: "3+", and the tooltip says why.
  const more = workflowsData?.nextPageToken ? '+' : ''
  const coverage = more && `Covers only the newest ${workflowsData?.executions?.length ?? 0} runs.`
  const counts: Record<string, number> = { Errors: errorCount, Workflows: runningCount }

  // Close sidebar on route change
  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  // Close on escape
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [])

  const sidebarContent = (
    <>
      <div className="flex h-16 items-center justify-between px-6 border-b border-border">
        <div className="flex items-center">
          <Layers className="h-8 w-8 text-primary" />
          <span className="ml-3 text-xl font-semibold">RepoSwarm</span>
        </div>
        <button
          className="lg:hidden p-1 hover:bg-accent rounded"
          onClick={() => setMobileOpen(false)}
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4">
        {navigation.map((item) => {
          const isActive = pathname === item.href ||
            (item.href !== '/' && pathname.startsWith(item.href))
          const count = counts[item.name]
          return (
            <Link
              key={item.name}
              href={item.href}
              title={(item.name in counts && coverage) || undefined}
              className={cn(
                'flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-colors',
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
            >
              <item.icon className="mr-3 h-5 w-5" />
              {count > 0 ? `${item.name} (${count}${more})` : item.name}
            </Link>
          )
        })}
      </nav>
      <div className="border-t border-border p-4">
        <div className="text-xs text-muted-foreground">
          <div>v{version}</div>
          <div className="mt-1">© 2026 RepoSwarm</div>
        </div>
      </div>
    </>
  )

  return (
    <>
      {/* Mobile hamburger button */}
      <button
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-card border border-border rounded-lg shadow-lg"
        onClick={() => setMobileOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/50"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile sidebar */}
      <div
        className={cn(
          'lg:hidden fixed inset-y-0 left-0 z-50 w-64 bg-card border-r border-border transform transition-transform duration-200 ease-in-out flex flex-col',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {sidebarContent}
      </div>

      {/* Desktop sidebar */}
      <div className="hidden lg:flex h-full w-64 flex-col bg-card border-r border-border">
        {sidebarContent}
      </div>
    </>
  )
}
