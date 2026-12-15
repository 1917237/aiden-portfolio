import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { formatSlotRange } from '../../tutoring/format'
import { supabase } from '../../lib/supabase'
import { UNCONFIRMED_CLASS_VISIBLE_MS } from '../../tutoring/config'
import { useAdminTimezone } from '../../tutoring/AdminTimezoneContext'

type IndividualRow = {
  kind: 'individual'
  id: string
  student_name: string
  start_time: string
  end_time: string
  meeting_url: string
}

type WeeklyRow = {
  kind: 'weekly'
  series_id: string
  student_name: string
  start_time: string
  end_time: string
  upcoming_count: number
  meeting_url: string
}

type LinkRow = IndividualRow | WeeklyRow

type Props = {
  refreshKey?: number
}

function unwrapSlot(raw: unknown) {
  const slot = (Array.isArray(raw) ? raw[0] : raw) as
    | { start_time: string; end_time: string }
    | null
  return slot
}

function rowKey(row: LinkRow) {
  return row.kind === 'individual' ? `individual:${row.id}` : `weekly:${row.series_id}`
}

function unwrapProfile(raw: unknown) {
  const profile = (Array.isArray(raw) ? raw[0] : raw) as { full_name: string } | null
  return profile?.full_name ?? 'Student'
}

export function AdminMeetingLinksPanel({ refreshKey = 0 }: Props) {
  const { timeZone } = useAdminTimezone()
  const [rows, setRows] = useState<LinkRow[]>([])
  const [editRows, setEditRows] = useState<LinkRow[]>([])
  const [draftByKey, setDraftByKey] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const hasLoadedRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [successKey, setSuccessKey] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!hasLoadedRef.current) setLoading(true)
    setError(null)

    const [bookingsResult, seriesResult] = await Promise.all([
      supabase
        .from('bookings')
        .select(
          'id, series_id, status, meeting_url, availability_slots(start_time, end_time), profiles!bookings_student_id_fkey(full_name)',
        )
        .eq('status', 'booked'),
      supabase
        .from('weekly_series')
        .select('id, meeting_url, active, profiles!weekly_series_student_id_fkey(full_name)')
        .eq('active', true),
    ])

    if (bookingsResult.error) {
      setError(
        bookingsResult.error.message.includes('meeting_url')
          ? 'Run supabase/48-late-cancel-and-meeting-links.sql in the SQL Editor first.'
          : bookingsResult.error.message,
      )
      hasLoadedRef.current = true
      setLoading(false)
      return
    }

    const seriesMeetingById = new Map<string, string | null>()
    const seriesNameById = new Map<string, string>()
    if (!seriesResult.error) {
      for (const series of seriesResult.data ?? []) {
        seriesMeetingById.set(
          series.id as string,
          ((series.meeting_url as string | null) ?? '').trim() || null,
        )
        seriesNameById.set(series.id as string, unwrapProfile(series.profiles))
      }
    }

    const now = Date.now()
    const nextRows: LinkRow[] = []
    const editRows: LinkRow[] = []
    const drafts: Record<string, string> = {}
    const weeklySeen = new Set<string>()

    type WeeklyAccum = {
      series_id: string
      student_name: string
      start_time: string
      end_time: string
      upcoming_count: number
      meeting_url: string
    }
    const weeklyById = new Map<string, WeeklyAccum>()

    for (const row of bookingsResult.data ?? []) {
      const slot = unwrapSlot(row.availability_slots)
      if (!slot?.start_time) continue
      const name = unwrapProfile(row.profiles)

      if (new Date(slot.start_time).getTime() < now - UNCONFIRMED_CLASS_VISIBLE_MS) continue

      const seriesId = (row.series_id as string | null) ?? null
      const bookingUrl = ((row.meeting_url as string | null) ?? '').trim()

      if (seriesId) {
        const seriesUrl = seriesMeetingById.get(seriesId) ?? ''
        if (!weeklySeen.has(seriesId)) {
          weeklySeen.add(seriesId)
          weeklyById.set(seriesId, {
            series_id: seriesId,
            student_name: seriesNameById.get(seriesId) ?? name,
            start_time: slot.start_time,
            end_time: slot.end_time,
            upcoming_count: 1,
            meeting_url: seriesUrl,
          })
          drafts[`weekly:${seriesId}`] = seriesUrl
        } else if (weeklyById.has(seriesId)) {
          const existing = weeklyById.get(seriesId)!
          existing.upcoming_count += 1
          if (slot.start_time < existing.start_time) {
            existing.start_time = slot.start_time
            existing.end_time = slot.end_time
          }
        }
      } else {
        const target = bookingUrl ? editRows : nextRows
        target.push({
          kind: 'individual',
          id: row.id as string,
          student_name: name,
          start_time: slot.start_time,
          end_time: slot.end_time,
          meeting_url: bookingUrl,
        })
        drafts[`individual:${row.id}`] = bookingUrl
      }
    }

    for (const weekly of weeklyById.values()) {
      const target = weekly.meeting_url ? editRows : nextRows
      target.push({
        kind: 'weekly',
        series_id: weekly.series_id,
        student_name: weekly.student_name,
        start_time: weekly.start_time,
        end_time: weekly.end_time,
        upcoming_count: weekly.upcoming_count,
        meeting_url: weekly.meeting_url,
      })
    }

    nextRows.sort((a, b) => a.start_time.localeCompare(b.start_time))
    editRows.sort((a, b) => a.start_time.localeCompare(b.start_time))

    setRows(nextRows)
    setEditRows(editRows)
    setDraftByKey(drafts)
    hasLoadedRef.current = true
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  async function saveLink(row: LinkRow) {
    const key = rowKey(row)
    if (busyKey === key || successKey === key) return

    const url = (draftByKey[key] ?? '').trim()
    if (!url) {
      setError('Paste a join link first.')
      return
    }

    setBusyKey(key)
    setError(null)
    setMessage(null)

    if (row.kind === 'weekly') {
      const { error: seriesError } = await supabase.rpc('admin_set_series_meeting_url', {
        p_series_id: row.series_id,
        p_url: url,
      })
      setBusyKey(null)
      if (seriesError) {
        setError(seriesError.message)
        return
      }
    } else {
      const { error: rpcError } = await supabase.rpc('admin_set_booking_meeting_url', {
        p_booking_id: row.id,
        p_url: url,
      })
      setBusyKey(null)
      if (rpcError) {
        setError(rpcError.message)
        return
      }
    }

    setSuccessKey(key)
    window.setTimeout(() => {
      setSuccessKey((current) => (current === key ? null : current))
      void load()
    }, 750)
  }

  if (loading && !hasLoadedRef.current) {
    return <p className="text-sm text-ink-muted">Loading join links…</p>
  }

  return (
    <div className="space-y-6">
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {message ? <p className="text-sm text-sage-deep">{message}</p> : null}

      <LinkList
        title="Classes missing a link"
        empty="Every upcoming class has a join link."
        rows={rows}
        draftByKey={draftByKey}
        setDraftByKey={setDraftByKey}
        busyKey={busyKey}
        successKey={successKey}
        timeZone={timeZone}
        onSave={saveLink}
        saveLabel={(row) => (row.kind === 'weekly' ? 'Save weekly link' : 'Save class link')}
      />

      <LinkList
        title="Edit a join link"
        empty="No upcoming classes with a link yet."
        rows={editRows}
        draftByKey={draftByKey}
        setDraftByKey={setDraftByKey}
        busyKey={busyKey}
        successKey={successKey}
        timeZone={timeZone}
        onSave={saveLink}
        saveLabel={() => 'Update link'}
      />
    </div>
  )
}

function LinkList({
  title,
  empty,
  rows,
  draftByKey,
  setDraftByKey,
  busyKey,
  successKey,
  timeZone,
  onSave,
  saveLabel,
}: {
  title: string
  empty: string
  rows: LinkRow[]
  draftByKey: Record<string, string>
  setDraftByKey: Dispatch<SetStateAction<Record<string, string>>>
  busyKey: string | null
  successKey: string | null
  timeZone: string
  onSave: (row: LinkRow) => void
  saveLabel: (row: LinkRow) => string
}) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">{empty}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {rows.map((row) => {
            const key = rowKey(row)
            const isBusy = busyKey === key
            const isSuccess = successKey === key
            return (
              <li key={key} className="border border-line bg-white px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{row.student_name}</p>
                  <span className="border border-line px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    {row.kind === 'weekly' ? 'Weekly' : 'One-off'}
                  </span>
                </div>
                <p className="text-sm text-ink-muted">
                  {row.kind === 'weekly'
                    ? `Next: ${formatSlotRange(row.start_time, row.end_time, timeZone)} · ${row.upcoming_count} upcoming`
                    : formatSlotRange(row.start_time, row.end_time, timeZone)}
                </p>
                <input
                  type="url"
                  value={draftByKey[key] ?? ''}
                  onChange={(event) =>
                    setDraftByKey((prev) => ({ ...prev, [key]: event.target.value }))
                  }
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      onSave(row)
                    }
                  }}
                  disabled={isBusy || isSuccess}
                  placeholder={
                    row.kind === 'weekly'
                      ? 'Weekly series join link (https://…)'
                      : 'Class join link (https://…)'
                  }
                  className="mt-2 w-full border border-line bg-white px-3 py-2 text-sm disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={isBusy || isSuccess}
                  onClick={() => onSave(row)}
                  className={`mt-2 inline-flex min-w-[9.5rem] items-center justify-center gap-1.5 px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-100 ${
                    isSuccess
                      ? 'confirm-btn-success bg-sage text-white'
                      : 'border border-line hover:bg-bg-elevated'
                  }`}
                >
                  {isBusy ? (
                    <span className="text-xs tracking-wide">Saving…</span>
                  ) : isSuccess ? (
                    <>
                      <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden>
                        <path
                          d="M4 10.5 8 14.5 16 6.5"
                          stroke="currentColor"
                          strokeWidth="2.25"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>Saved</span>
                    </>
                  ) : (
                    <span>{saveLabel(row)}</span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
