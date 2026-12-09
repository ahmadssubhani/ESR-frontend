'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Check, ChevronDown, Clock, Percent, Star, Ticket, TicketCheck, Utensils } from 'lucide-react'
import { InfoPanel } from '@/components/workspace/WorkspaceUI'
export type ActivityPoint = { date: string; claims: number; verified: number; savings: number }
export type RecentActivity = { id: string; diner: string; restaurant: string; status: string; date: string; amount: string; daysAgo: number }

const series = [
  { key: 'claims', label: 'Claims', legend: 'Discount claims' },
  { key: 'verified', label: 'Verified', legend: 'Verified discounts' },
  { key: 'savings', label: 'Savings', legend: 'Diner savings (PKR)' },
] as const

export type RestaurantPeriodStats = {
  claims: number
  verified: number
  savings: number
  reviews: number
  offers: number
  menuItems: number
}

export default function RestaurantOverview({
  restaurantName,
  statsByPeriod,
  activity,
  recent,
}: {
  restaurantName: string
  statsByPeriod: Record<7 | 30 | 90, RestaurantPeriodStats>
  activity: ActivityPoint[]
  recent: RecentActivity[]
}) {
  const [period, setPeriod] = useState<7 | 30 | 90>(30)
  const [seriesKey, setSeriesKey] = useState<(typeof series)[number]['key']>('claims')
  const [showTable, setShowTable] = useState(false)

  const stats = statsByPeriod[period]
  const chartData = useMemo(() => activity.slice(-period), [activity, period])
  const filteredRecent = useMemo(
    () => recent.filter((item) => item.daysAgo <= period).slice(0, 6),
    [recent, period]
  )
  const maxValue = Math.max(1, ...chartData.map((item) => item[seriesKey]))
  const activeSeries = series.find((item) => item.key === seriesKey) || series[0]

  const cards = [
    { label: 'Discounts availed', value: stats.claims.toLocaleString('en-PK'), href: '/restaurant/discounts', link: 'Explore all claims', Icon: Ticket },
    { label: 'Verified discounts', value: stats.verified.toLocaleString('en-PK'), href: '/restaurant/discounts?status=verified', link: 'View verified claims', Icon: Check },
    { label: 'Diner savings', value: `PKR ${stats.savings.toLocaleString('en-PK')}`, href: '/restaurant/discounts', link: 'See savings breakdown', Icon: null, badge: 'Rs' },
    { label: 'Reviews posted', value: stats.reviews.toLocaleString('en-PK'), href: '/restaurant/reviews', link: 'Read and respond', Icon: Star },
    { label: 'Live offers', value: stats.offers.toLocaleString('en-PK'), href: '/restaurant/offers', link: 'Manage offers', Icon: Percent },
    { label: 'Menu dishes', value: stats.menuItems.toLocaleString('en-PK'), href: '/restaurant/menu', link: 'Manage menu', Icon: Utensils },
  ]

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="esr-eyebrow">YOUR RESTAURANT, AT A GLANCE</p>
          <h1 className="mt-2 esr-serif text-3xl font-bold text-[var(--plum)] sm:text-4xl">Welcome, {restaurantName}.</h1>
          <p className="mt-2 text-base text-[var(--muted)]">
            A clear view of your restaurant&apos;s activity, with the details one click away.
          </p>
        </div>
        <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
          Reporting period
          <span className="relative inline-block">
            <select
              value={period}
              onChange={(event) => setPeriod(Number(event.target.value) as 7 | 30 | 90)}
              className="h-11 min-w-40 appearance-none rounded-xl border border-[var(--border)] bg-white py-2 pl-3.5 pr-10 text-sm font-medium text-[var(--plum)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
          </span>
        </label>
      </header>

      <section aria-label="Restaurant statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map(({ label, value, href, link, Icon, badge }) => (
          <article key={label} className="flex flex-col justify-between rounded-[20px] border border-[var(--border)] bg-white p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-semibold text-[var(--muted)]">{label}</p>
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FBE9E5] text-sm font-bold text-[var(--crimson)]">
                {Icon ? <Icon aria-hidden="true" size={18} /> : badge}
              </span>
            </div>
            <p className="mt-4 esr-serif text-3xl font-bold text-[var(--plum)] sm:text-[2rem]">{value}</p>
            <Link
              href={href}
              className="mt-4 inline-flex min-h-11 items-center justify-between text-sm font-semibold text-[var(--crimson)] underline-offset-4 hover:underline"
            >
              <span>{link}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </article>
        ))}
      </section>

      <section className="rounded-[20px] border border-[var(--border)] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="esr-eyebrow">YOUR ACTIVITY, OVER TIME</p>
            <h2 className="mt-2 esr-serif text-2xl font-bold text-[var(--plum)]">Discount activity</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Daily totals · Pakistan time · Last {period} days</p>
          </div>
          <div role="tablist" aria-label="Discount activity metric" className="inline-flex rounded-xl bg-[#FBE9E5] p-1">
            {series.map((item) => {
              const selected = seriesKey === item.key
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setSeriesKey(item.key)}
                  className={`min-h-10 rounded-lg px-3.5 text-sm font-semibold transition-colors ${
                    selected ? 'bg-white text-[var(--plum)] shadow-xs' : 'text-[var(--muted)] hover:text-[var(--plum)]'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="mt-6 flex h-52 items-end gap-1 border-b border-[var(--border)] px-1 pb-2 sm:gap-2">
          {chartData.map((item, index) => {
            const value = item[seriesKey]
            const step = Math.max(1, Math.ceil(chartData.length / 7))
            const showDate = index === 0 || index === chartData.length - 1 || index % step === 0
            return (
              <div
                key={`${item.date}-${index}`}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
                title={`${item.date}: ${seriesKey === 'savings' ? `PKR ${value.toLocaleString('en-PK')}` : value}`}
              >
                <span
                  className="w-full max-w-4 rounded-t-md bg-[var(--crimson)]"
                  style={{ height: `${value > 0 ? Math.max(8, (value / maxValue) * 82) : 3}%` }}
                  aria-label={`${item.date}: ${value}`}
                />
                <span aria-hidden="true" className="h-4 whitespace-nowrap text-xs text-[var(--muted)]">
                  {showDate ? item.date : ''}
                </span>
              </div>
            )
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-sm text-[var(--muted)]">
            <span className="inline-flex items-center gap-2 font-medium text-[var(--plum)]">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--crimson)]" aria-hidden="true" />
              {activeSeries.legend}
            </span>
            <button
              type="button"
              onClick={() => setShowTable((shown) => !shown)}
              className="min-h-11 rounded-lg px-2 text-sm font-semibold text-[var(--crimson)] underline underline-offset-4"
            >
              {showTable ? 'Hide data table' : 'View data table'}
            </button>
          </div>
          <Link href="/restaurant/discounts" className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--crimson)] underline-offset-4 hover:underline">
            View activity records →
          </Link>
        </div>

        {showTable && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Restaurant discount activity by day</caption>
              <thead>
                <tr>
                  {['Date', 'Claims', 'Verified', 'Savings (PKR)'].map((label) => (
                    <th key={label} scope="col" className="border-b border-[var(--border)] px-3 py-2 text-[var(--plum)]">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chartData.map((item, index) => (
                  <tr key={`${item.date}-${index}`} className="border-b border-[var(--border)]">
                    <td className="whitespace-nowrap px-3 py-2">{item.date}</td>
                    <td className="px-3 py-2">{item.claims}</td>
                    <td className="px-3 py-2">{item.verified}</td>
                    <td className="whitespace-nowrap px-3 py-2">{item.savings.toLocaleString('en-PK')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-[20px] border border-[var(--border)] bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="esr-serif text-2xl font-bold text-[var(--plum)]">Recent activity</h2>
            <Link href="/restaurant/discounts" className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--crimson)] hover:underline">
              View all →
            </Link>
          </div>
          {filteredRecent.length ? (
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {filteredRecent.map((item) => {
                const isVerified = item.status === 'Verified'
                return (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-3.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FBE9E5] text-[var(--crimson)]">
                        {isVerified ? <TicketCheck aria-hidden="true" size={18} /> : <Clock aria-hidden="true" size={18} />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[var(--plum)]">{item.diner}</p>
                        <p className="text-sm text-[var(--muted)]">
                          {item.status} · {item.date}
                        </p>
                      </div>
                    </div>
                    <p className="whitespace-nowrap text-sm font-semibold text-[var(--plum)]">{item.amount}</p>
                  </li>
                )
              })}
            </ul>
          ) : (
            <InfoPanel className="mt-4">No discount activity in this period.</InfoPanel>
          )}
        </section>

        <InfoPanel className="flex flex-col items-start justify-center p-6 sm:p-7">
          <p className="esr-eyebrow">VERIFY AT THE TABLE</p>
          <h2 className="mt-2 esr-serif text-2xl font-bold text-[var(--plum)]">Confirm a diner voucher.</h2>
          <p className="mt-2 text-base leading-6 text-[var(--muted)]">
            Enter a guest&apos;s ESR code and bill total before checkout to apply their discount.
          </p>
          <Link
            href="/restaurant/verify-code"
            className="mt-5 inline-flex min-h-11 items-center rounded-[10px] bg-[var(--crimson)] px-5 text-sm font-bold text-white hover:bg-[var(--crimson-hover)]"
          >
            Verify code →
          </Link>
        </InfoPanel>
      </div>
    </div>
  )
}
