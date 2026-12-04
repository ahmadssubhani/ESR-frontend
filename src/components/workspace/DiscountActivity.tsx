'use client'

import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { WorkspaceHeading, WorkspaceTable, type WorkspaceRow } from '@/components/workspace/WorkspaceUI'

export type DiscountRecord = {
  id: string
  diner: string
  code: string
  restaurant: string
  status: string
  bill: number | null
  saving: number | null
  issued: string
}

function formatIssued(value: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(new Date(value))
  const get = (type: string) => parts.find((p) => p.type === type)?.value || ''
  const dayPeriod = get('dayPeriod').toLowerCase()
  return `${get('day')} ${get('month')} ${get('year')}, ${get('hour')}:${get('minute')} ${dayPeriod}`
}

export default function DiscountActivity({
  records,
  admin,
  restaurants = [],
}: {
  records: DiscountRecord[]
  admin: boolean
  restaurants?: { id: string; name: string }[]
}) {
  const [statusFilter, setStatusFilter] = useState('all')
  const [restaurantFilter, setRestaurantFilter] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const filtered = useMemo(
    () =>
      records.filter((row) => {
        const issuedDay = new Date(row.issued).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' })
        return (
          (statusFilter === 'all' || row.status.toLowerCase().includes(statusFilter)) &&
          (restaurantFilter === 'all' || row.restaurant === restaurants.find((item) => item.id === restaurantFilter)?.name) &&
          (!from || issuedDay >= from) &&
          (!to || issuedDay <= to)
        )
      }),
    [records, statusFilter, restaurantFilter, restaurants, from, to]
  )

  const rows: WorkspaceRow[] = filtered.map((row) => ({
    id: row.id,
    diner_code: { primary: row.diner, secondary: row.code },
    restaurant: row.restaurant,
    status: row.status,
    bill: row.bill == null ? '—' : `PKR ${Number(row.bill).toLocaleString('en-PK')}`,
    saving: row.saving == null ? '—' : `PKR ${Number(row.saving).toLocaleString('en-PK')}`,
    issued: formatIssued(row.issued),
  }))

  function exportCsv() {
    const header = admin
      ? ['Diner', 'Code', 'Restaurant', 'Status', 'Bill (PKR)', 'Saving (PKR)', 'Issued (PKT)']
      : ['Diner', 'Code', 'Status', 'Bill (PKR)', 'Saving (PKR)', 'Issued (PKT)']
    const body = filtered.map((row) =>
      admin
        ? [row.diner, row.code, row.restaurant, row.status, row.bill ?? '', row.saving ?? '', formatIssued(row.issued)]
        : [row.diner, row.code, row.status, row.bill ?? '', row.saving ?? '', formatIssued(row.issued)]
    )
    const csv = [header, ...body]
      .map((line) => line.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'esr-discount-activity.csv'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <WorkspaceHeading eyebrow="EVERY CLAIM, IN ONE PLACE" title="Discount activity" />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
          Status
          <span className="relative">
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-11 min-w-44 appearance-none rounded-xl border border-[var(--border)] bg-white px-3.5 pr-10 text-sm font-medium text-[var(--plum)]">
              <option value="all">All statuses</option>
              <option value="verified">Verified</option>
              <option value="awaiting">Awaiting verification</option>
              <option value="expired">Expired</option>
            </select>
            <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
          </span>
        </label>
        {admin && (
          <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
            Restaurant
            <span className="relative">
              <select value={restaurantFilter} onChange={(event) => setRestaurantFilter(event.target.value)} className="h-11 min-w-48 appearance-none rounded-xl border border-[var(--border)] bg-white px-3.5 pr-10 text-sm font-medium text-[var(--plum)]">
                <option value="all">All restaurants</option>
                {restaurants.map((restaurant) => (
                  <option key={restaurant.id} value={restaurant.id}>
                    {restaurant.name}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
            </span>
          </label>
        )}
        <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
          From
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-11 rounded-xl border border-[var(--border)] bg-white px-3.5 text-sm text-[var(--plum)]" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
          To
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-11 rounded-xl border border-[var(--border)] bg-white px-3.5 text-sm text-[var(--plum)]" />
        </label>
        <button
          type="button"
          onClick={exportCsv}
          className="min-h-11 rounded-[10px] border border-[var(--border)] bg-white px-4 text-sm font-semibold text-[var(--plum)] hover:bg-[var(--surface-soft)]"
        >
          Export CSV
        </button>
      </div>
      <WorkspaceTable
        rows={rows}
        label="Discount activity"
        columns={[
          { key: 'diner_code', label: 'Diner / Code', minWidth: 190 },
          ...(admin ? [{ key: 'restaurant', label: 'Restaurant', minWidth: 160 }] : []),
          { key: 'status', label: 'Status', minWidth: 155, nowrap: true },
          { key: 'bill', label: 'Bill', nowrap: true, mobileNoWrap: true },
          { key: 'saving', label: 'Saving', nowrap: true, mobileNoWrap: true },
          { key: 'issued', label: 'Issued (PKT)', minWidth: 195, nowrap: true, mobileNoWrap: true },
        ]}
      />
    </div>
  )
}
