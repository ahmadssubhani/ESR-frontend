'use client'

import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'

export type AnalyticsPoint = {
  date: string
  claims: number
  verified: number
  savings: number
  reviews: number
  newDiners: number
}
export type AnalyticsClaimSample = {
  restaurant: string
  offer: string
  daysAgo: number
}

const metrics = [
  { key: 'claims', label: 'Claims' },
  { key: 'verified', label: 'Verified rate' },
  { key: 'savings', label: 'Diner savings' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'newDiners', label: 'New diners' },
] as const

export default function AdminAnalytics({
  data,
  claimSamples,
}: {
  data: AnalyticsPoint[]
  claimSamples: AnalyticsClaimSample[]
}) {
  const [period, setPeriod] = useState<7 | 30 | 90>(30)
  const [metric, setMetric] = useState<(typeof metrics)[number]['key']>('claims')
  const [showTable, setShowTable] = useState(false)
  const rows = useMemo(() => data.slice(-period), [data, period])

  const { topRestaurants, topOffers } = useMemo(() => {
    const windowClaims = claimSamples.filter((c) => c.daysAgo <= period)
    const restaurantCounts = new Map<string, number>()
    const offerCounts = new Map<string, { restaurant: string; count: number }>()
    for (const claim of windowClaims) {
      restaurantCounts.set(claim.restaurant, (restaurantCounts.get(claim.restaurant) || 0) + 1)
      const current = offerCounts.get(claim.offer) || { restaurant: claim.restaurant, count: 0 }
      current.count += 1
      offerCounts.set(claim.offer, current)
    }
    return {
      topRestaurants: [...restaurantCounts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([name, count]) => ({ name, value: `${count} ${count === 1 ? 'claim' : 'claims'}` })),
      topOffers: [...offerCounts]
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 10)
        .map(([name, val]) => ({
          name,
          restaurant: val.restaurant,
          value: `${val.count} ${val.count === 1 ? 'claim' : 'claims'}`,
        })),
    }
  }, [claimSamples, period])

  const valueFor = (row: AnalyticsPoint) =>
    metric === 'verified' ? (row.claims ? (row.verified / row.claims) * 100 : 0) : row[metric]
  const max = Math.max(1, ...rows.map(valueFor))

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="esr-eyebrow">MEASURE WHAT MATTERS</p>
          <h1 className="mt-2 esr-serif text-3xl font-bold text-[var(--plum)] sm:text-4xl">Analytics</h1>
        </div>
        <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
          Reporting period
          <span className="relative">
            <select
              value={period}
              onChange={(event) => setPeriod(Number(event.target.value) as 7 | 30 | 90)}
              className="h-11 min-w-40 appearance-none rounded-xl border border-[var(--border)] bg-white px-3.5 pr-10 text-sm font-medium text-[var(--plum)]"
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
              <option value={90}>Last 90 days</option>
            </select>
            <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
          </span>
        </label>
      </header>

      <section className="rounded-[20px] border border-[var(--border)] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="esr-serif text-2xl font-bold text-[var(--plum)]">Platform trends</h2>
          <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
            Trend
            <span className="relative">
              <select
                value={metric}
                onChange={(event) => setMetric(event.target.value as typeof metric)}
                className="h-11 min-w-40 appearance-none rounded-xl border border-[var(--border)] bg-white px-3.5 pr-10 text-sm font-medium text-[var(--plum)]"
              >
                {metrics.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--plum)]" />
            </span>
          </label>
        </div>

        <div
          role="img"
          aria-label={`${metrics.find((item) => item.key === metric)?.label} by day for the last ${period} days`}
          className="mt-6 flex h-56 items-end gap-1 border-b border-[var(--border)] px-1 pb-2 sm:gap-2"
        >
          {rows.map((row, index) => {
            const value = valueFor(row)
            const step = Math.max(1, Math.ceil(rows.length / 7))
            const tick = index === 0 || index === rows.length - 1 || index % step === 0
            return (
              <div
                key={`${row.date}-${index}`}
                title={`${row.date}: ${metric === 'verified' ? `${value.toFixed(1)}%` : value}`}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2"
              >
                <span
                  className="w-full max-w-4 rounded-t-md bg-[var(--crimson)]"
                  style={{ height: `${value > 0 ? Math.max(8, (value / max) * 82) : 3}%` }}
                />
                <span className="h-4 whitespace-nowrap text-xs text-[var(--muted)]">{tick ? row.date : ''}</span>
              </div>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowTable(!showTable)}
          className="mt-4 min-h-11 rounded-lg px-2 text-sm font-semibold text-[var(--crimson)] underline underline-offset-4"
        >
          {showTable ? 'Hide trend table' : 'View trend as table'}
        </button>

        {showTable && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Analytics daily data</caption>
              <thead>
                <tr>
                  {['Date', 'Claims', 'Verified', 'Savings (PKR)', 'Reviews', 'New diners'].map((value) => (
                    <th key={value} scope="col" className="border-b border-[var(--border)] px-3 py-2 text-[var(--plum)]">
                      {value}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={`${row.date}-${index}`} className="border-b border-[var(--border)]">
                    <td className="whitespace-nowrap px-3 py-2">{row.date}</td>
                    <td className="px-3 py-2">{row.claims}</td>
                    <td className="px-3 py-2">{row.verified}</td>
                    <td className="whitespace-nowrap px-3 py-2">{row.savings.toLocaleString('en-PK')}</td>
                    <td className="px-3 py-2">{row.reviews}</td>
                    <td className="px-3 py-2">{row.newDiners}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {(
          [
            ['Top restaurants', topRestaurants],
            ['Top offers', topOffers],
          ] as const
        ).map(([heading, list]) => (
          <section key={heading} className="rounded-[20px] border border-[var(--border)] bg-white p-5 sm:p-6">
            <h2 className="esr-serif text-2xl font-bold text-[var(--plum)]">{heading}</h2>
            {list.length ? (
              <ol className="mt-3 divide-y divide-[var(--border)]">
                {list.map((item, index) => (
                  <li key={`${heading}-${item.name}`} className="flex items-center justify-between gap-3 py-3">
                    <span className="min-w-0">
                      <span className="mr-3 font-semibold text-[var(--muted)]">{index + 1}.</span>
                      <span className="font-semibold text-[var(--plum)]">{item.name}</span>
                      {'restaurant' in item && item.restaurant && (
                        <span className="block pl-7 text-sm text-[var(--muted)]">{item.restaurant}</span>
                      )}
                    </span>
                    <span className="whitespace-nowrap text-sm font-semibold text-[var(--plum)]">{item.value}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 rounded-[20px] bg-[#FBE9E5] p-5 text-base text-[var(--plum)]">
                More activity will populate this ranking.
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}
