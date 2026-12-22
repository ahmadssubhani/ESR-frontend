'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

export type WorkspaceAction = {
  label: string
  ariaLabel: string
  href?: string
  endpoint?: string
  method?: 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: Record<string, string | boolean>
  destructive?: boolean
  actionId?: string
  /** Asked with window.confirm before the request is sent. */
  confirm?: string
}

export type WorkspaceStackedCell = { primary: string; secondary?: string }
export type WorkspaceRow = { [key: string]: unknown; _actions?: WorkspaceAction[] }
export type WorkspaceColumn = { key: string; label: string; minWidth?: number; nowrap?: boolean; mobileNoWrap?: boolean; actions?: boolean }

export function WorkspaceHeading({
  eyebrow,
  title,
  action,
  description,
}: {
  eyebrow: string
  title: string
  action?: { label: string; href?: string; onClick?: () => void }
  description?: string
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="esr-eyebrow">{eyebrow}</p>
        <h1 className="mt-2 esr-serif text-3xl font-bold text-[var(--plum)] sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-base text-[var(--muted)]">{description}</p>}
      </div>
      {action && (action.href ? (
        <Link href={action.href} className="inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--crimson)] px-4 text-sm font-bold text-white hover:bg-[var(--crimson-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]">
          {action.label}
        </Link>
      ) : (
        <button type="button" onClick={action.onClick} className="inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--crimson)] px-4 text-sm font-bold text-white hover:bg-[var(--crimson-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]">
          {action.label}
        </button>
      ))}
    </header>
  )
}

export function StatusPill({ status }: { status: string }) {
  return <span className="inline-flex min-h-7 items-center whitespace-nowrap rounded-full bg-[#FBE9E5] px-3 text-sm font-semibold text-[var(--plum)]">{status}</span>
}

export function InfoPanel({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-[20px] bg-[#FBE9E5] p-6 text-[var(--plum)] ${className}`}>{children}</div>
}

export function WorkspaceTable({
  rows,
  columns,
  label,
  pageSize = 10,
  onAction,
  fitColumns = false,
  responsiveActions = false,
}: {
  rows: WorkspaceRow[]
  columns: WorkspaceColumn[]
  label: string
  pageSize?: number
  onAction?: (action: WorkspaceAction, row: WorkspaceRow) => void
  fitColumns?: boolean
  responsiveActions?: boolean
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [actionMessage, setActionMessage] = useState('')
  const router = useRouter()
  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    if (!normalized) return rows
    return rows.filter((row) => columns.some((column) => {
      if (column.actions) return false
      const value = row[column.key]
      if (value && typeof value === 'object' && 'primary' in value) {
        const stacked = value as WorkspaceStackedCell
        return `${stacked.primary} ${stacked.secondary || ''}`.toLocaleLowerCase().includes(normalized)
      }
      return String(value ?? '').toLocaleLowerCase().includes(normalized)
    }))
  }, [columns, query, rows])
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visibleRows = filtered.slice(page * pageSize, (page + 1) * pageSize)

  async function runAction(action: WorkspaceAction) {
    if (!action.endpoint) return
    if (action.confirm && !window.confirm(action.confirm)) return
    try {
      const response = await fetch(action.endpoint, {
        method: action.method || 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: action.body ? JSON.stringify(action.body) : undefined,
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        setActionMessage(result?.error || `Could not ${action.label.toLocaleLowerCase()}.`)
        return
      }
      const result = await response.json().catch(() => null)
      setActionMessage(typeof result?.message === 'string' ? result.message : `${action.label} complete.`)
      router.refresh()
    } catch {
      setActionMessage(`Could not ${action.label.toLocaleLowerCase()}. Check your connection and try again.`)
    }
  }

  function actionsFor(row: WorkspaceRow): React.ReactNode {
    const actions = row._actions
    if (!Array.isArray(actions)) return null
    return (
      <div className={responsiveActions ? 'flex flex-col items-start gap-1 lg:flex-row lg:items-center lg:gap-2' : 'flex flex-nowrap items-center gap-2'}>
        {actions.map((action) => action.href ? (
          <Link
            key={`${action.label}-${action.href}`}
            href={action.href}
            aria-label={action.ariaLabel}
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--input-border)] bg-white px-3.5 text-sm font-semibold text-[var(--plum)] transition-colors hover:bg-[var(--surface-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
          >
            {action.label}
          </Link>
        ) : (
          <button
            key={`${action.label}-${action.ariaLabel}`}
            type="button"
            aria-label={action.ariaLabel}
            onClick={() => {
              if (action.endpoint) void runAction(action)
              else onAction?.(action, row)
            }}
            className={`inline-flex min-h-10 shrink-0 items-center justify-center rounded-[10px] border px-3.5 text-sm font-semibold transition-colors hover:bg-[var(--surface-soft)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] ${action.label === 'Pause' ? 'border-[var(--input-border)] bg-[var(--surface-soft)]' : 'border-[var(--input-border)] bg-white'} ${action.destructive ? 'text-[var(--focus)]' : 'text-[var(--plum)]'}`}
          >
            {action.label}
          </button>
        ))}
      </div>
    )
  }

  function cellContent(row: WorkspaceRow, column: WorkspaceColumn): React.ReactNode {
    if (column.actions) return actionsFor(row)
    const value = row[column.key]
    if (column.key === 'status') return <StatusPill status={String(value ?? '—')} />
    if (value && typeof value === 'object' && 'primary' in value) {
      const stacked = value as WorkspaceStackedCell
      return (
        <div>
          <p className="font-semibold text-[var(--plum)]">{stacked.primary}</p>
          {stacked.secondary && <p className="mt-0.5 whitespace-nowrap text-sm text-[var(--muted)]">{stacked.secondary}</p>}
        </div>
      )
    }
    return typeof value === 'string' || typeof value === 'number' ? value : '—'
  }

  return (
    <section className="overflow-hidden rounded-[20px] border border-[var(--border)] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4">
        <label className="sr-only" htmlFor={`search-${label.replace(/\W+/g, '-')}`}>Search {label}</label>
        <input
          id={`search-${label.replace(/\W+/g, '-')}`}
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setPage(0) }}
          placeholder={`Search ${label.toLocaleLowerCase()}`}
          className="h-11 min-w-0 flex-1 rounded-xl border border-[var(--input-border)] px-4 text-sm text-[var(--plum)] placeholder:text-[var(--muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] sm:max-w-sm"
        />
        <p aria-live="polite" className="text-sm text-[var(--muted)]">{filtered.length} {filtered.length === 1 ? 'result' : 'results'}</p>
      </div>
      {actionMessage && <p role="status" aria-live="polite" className="px-4 pt-3 text-sm font-semibold text-[var(--plum)]">{actionMessage}</p>}
      <div
        role="region"
        aria-label={fitColumns ? `${label} table` : `${label} table, horizontally scrollable`}
        tabIndex={0}
        className="hidden overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus)] sm:block"
      >
        <table className={`w-full border-collapse text-left ${fitColumns ? 'table-fixed lg:table-auto' : ''}`}>
          <caption className="sr-only">{label}</caption>
          <thead className="bg-[var(--surface-soft)]">
            <tr>{columns.map((column) => (
              <th key={column.key} scope="col" style={column.minWidth ? { minWidth: `${column.minWidth}px` } : undefined} className={`px-4 py-3.5 text-sm font-semibold text-[var(--plum)] ${column.nowrap ? 'whitespace-nowrap' : ''}`}>{column.label}</th>
            ))}</tr>
          </thead>
          <tbody>
            {visibleRows.map((row, index) => (
              <tr key={String(row.id || index)} className="border-t border-[var(--border)]">
                {columns.map((column) => (
                  <td key={column.key} style={column.minWidth ? { minWidth: `${column.minWidth}px` } : undefined} className={`px-4 py-4 text-[15px] leading-5 text-[var(--foreground)] ${column.nowrap || column.actions ? 'whitespace-nowrap' : ''} ${fitColumns && !column.nowrap && !column.actions ? 'break-words' : ''}`}>
                    {cellContent(row, column)}
                  </td>
                ))}
              </tr>
            ))}
            {visibleRows.length === 0 && <tr><td colSpan={columns.length} className="p-4 text-center text-base text-[var(--muted)]"><div className="rounded-[20px] bg-[#FBE9E5] p-8 text-[var(--plum)]">No {label.toLocaleLowerCase()} found.</div></td></tr>}
          </tbody>
        </table>
      </div>
      <div className="space-y-3 p-3 sm:hidden">
        {visibleRows.map((row, index) => (
          <article key={String(row.id || index)} className="rounded-2xl border border-[var(--border)] p-4">
            <dl className="space-y-3">
              {columns.filter((column) => !column.actions).map((column) => (
                <div key={column.key} className="grid grid-cols-[minmax(5rem,35%)_1fr] gap-3">
                  <dt className="text-sm font-semibold text-[var(--muted)]">{column.label}</dt>
                  <dd className={`min-w-0 text-[15px] text-[var(--foreground)] ${column.mobileNoWrap ? 'whitespace-nowrap' : 'break-words'}`}>{cellContent(row, column)}</dd>
                </div>
              ))}
            </dl>
            {actionsFor(row) && <div className="mt-4 border-t border-[var(--border)] pt-3">{actionsFor(row)}</div>}
          </article>
        ))}
        {visibleRows.length === 0 && <p className="rounded-[20px] bg-[#FBE9E5] px-4 py-8 text-center text-base text-[var(--plum)]">No {label.toLocaleLowerCase()} found.</p>}
      </div>
      {filtered.length > pageSize && (
        <nav aria-label={`${label} pagination`} className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3">
          <button type="button" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))} className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--plum)] disabled:opacity-50">Previous</button>
          <span className="text-sm text-[var(--muted)]">Page {page + 1} of {pageCount}</span>
          <button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))} className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--plum)] disabled:opacity-50">Next</button>
        </nav>
      )}
    </section>
  )
}

export function LoadingCards() {
  return <div aria-label="Loading content" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((item) => <div key={item} className="h-28 animate-pulse rounded-2xl bg-[var(--surface-muted)] motion-reduce:animate-none" />)}</div>
}

/** Shown instead of a portal page when its data could not be loaded. */
export function WorkspaceError({ title, message, eyebrow = 'MY RESTAURANT' }: { title: string; message: string; eyebrow?: string }) {
  const router = useRouter()
  return (
    <>
      <WorkspaceHeading eyebrow={eyebrow} title={title} />
      <div role="alert" className="rounded-[20px] bg-[#FBE9E5] px-6 py-12 text-center">
        <p className="text-base font-semibold text-[var(--plum)]">{message}</p>
        <button
          type="button"
          onClick={() => router.refresh()}
          className="mt-4 min-h-11 rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white hover:bg-[var(--crimson-hover)]"
        >
          Try again
        </button>
      </div>
    </>
  )
}
