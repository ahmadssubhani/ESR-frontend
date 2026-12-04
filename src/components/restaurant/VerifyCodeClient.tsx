'use client'

import { useState } from 'react'
import { WorkspaceHeading } from '@/components/workspace/WorkspaceUI'

export default function VerifyCodeClient({ previewMode = false }: { previewMode?: boolean }) {
  const [code, setCode] = useState('')
  const [bill, setBill] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState('')
  const [error, setError] = useState('')

  async function verify(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setResult('')

    const normalized = code.trim().toUpperCase()
    const billValue = Number(bill)

    if (previewMode) {
      if (normalized === 'ESR-48392014' || normalized === 'ESR-48392011') {
        setError('This voucher code has already been used.')
        return
      }
      if (normalized === 'ESR-48392016') {
        setError('This voucher code has expired.')
        return
      }
      if (normalized !== 'ESR-READY123' && !/^ESR-\d{5,8}$/.test(normalized)) {
        setError('Unknown voucher code.')
        return
      }
      if (!Number.isFinite(billValue) || billValue < 1000) {
        setError('The minimum bill is PKR 1,000.')
        return
      }
      const saving = Math.min(billValue * 0.25, 2500)
      setResult(`Verified (${normalized}). Diner saving: PKR ${saving.toLocaleString('en-PK')}.`)
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/restaurant/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: normalized, bill_amount: billValue }),
      })
      const data = await response.json()
      if (!response.ok) setError(data.error || 'Unable to verify this code.')
      else setResult(`Verified (${normalized}). Saving: PKR ${Number(data.saving_amount).toLocaleString('en-PK')}.`)
    } catch {
      setError('Could not verify this code. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      <WorkspaceHeading
        eyebrow="VERIFY DISCOUNT"
        title="Verify code"
        description="Enter the diner's voucher code and total bill before checkout to apply their discount."
      />
      <form onSubmit={verify} className="max-w-xl rounded-[20px] border border-[var(--border)] bg-white p-5 sm:p-7">
        {error && (
          <p role="alert" className="mb-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--crimson)]">
            {error}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="voucher-code" className="mb-2 block text-sm font-semibold text-[var(--plum)]">
              Voucher code
            </label>
            <input
              id="voucher-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
              placeholder="ESR-48392011"
              className="h-12 w-full rounded-xl border border-[var(--input-border)] px-4 text-base text-[var(--plum)]"
            />
          </div>
          <div>
            <label htmlFor="bill" className="mb-2 block text-sm font-semibold text-[var(--plum)]">
              Bill amount (PKR)
            </label>
            <input
              id="bill"
              type="number"
              min="0"
              step="0.01"
              value={bill}
              onChange={(event) => setBill(event.target.value)}
              required
              className="h-12 w-full rounded-xl border border-[var(--input-border)] px-4 text-base text-[var(--plum)]"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="mt-5 h-12 rounded-[10px] bg-[var(--crimson)] px-6 text-base font-bold text-white hover:bg-[var(--crimson-hover)] disabled:opacity-60"
        >
          {loading ? 'Verifying…' : 'Verify'}
        </button>
        {result && (
          <p role="status" aria-live="polite" className="mt-4 rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--plum)]">
            {result}
          </p>
        )}
        {!result && <p role="status" aria-live="polite" className="sr-only">{result}</p>}
      </form>
    </div>
  )
}
