import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { occupiedMinutesForDuration } from '../../tutoring/bookingDurationConfig'
import { TUTOR_SCHEDULE_TIMEZONE } from '../../tutoring/config'
import { regenerateBookableSlots } from '../../tutoring/regenerateSlots'
import { cellKey, formatTimeLabel, parseCellKey, SLOT_INTERVAL_MINUTES } from '../../tutoring/scheduleConfig'
import { mapCivilBetweenZones, mapWeeklyCellKeys } from '../../tutoring/scheduleTimezoneMap'
import {
  addDaysToDateKey,
  dayOfWeekFromDateKey,
  getDateKeyInTimezone,
  isoToZonedParts,
  startOfWeekFromDateKey,
} from '../../tutoring/timezoneUtils'
import { useAdminTimezone } from '../../tutoring/AdminTimezoneContext'
import { CollapsibleSection } from './CollapsibleSection'
import { ScheduleHourGrid } from './ScheduleHourGrid'

type Props = {
  onSaved: () => void
  onError: (message: string) => void
  onMessage: (message: string) => void
}

type Tab = 'current' | 'future'

type AffectedLesson = {
  id: string
  name: string
  when: string
  note: string
}

function displayKeyToTutorKey(displayKey: string, displayTimeZone: string) {
  const { dayOfWeek, startMinutes } = parseCellKey(displayKey)
  const weekStart = startOfWeekFromDateKey(getDateKeyInTimezone(new Date(), displayTimeZone))
  const dateKey = addDaysToDateKey(weekStart, dayOfWeek)
  const tutor = mapCivilBetweenZones(
    dateKey,
    startMinutes,
    displayTimeZone,
    TUTOR_SCHEDULE_TIMEZONE,
  )
  return cellKey(tutor.dayOfWeek, tutor.startMinutes)
}

function keysFromRows(rows: { day_of_week: number; start_minutes: number }[] | null) {
  const next = new Set<string>()
  for (const row of rows ?? []) {
    next.add(cellKey(row.day_of_week, row.start_minutes))
  }
  return next
}

function hoursCoverLesson(keys: Set<string>, dayOfWeek: number, startMinutes: number, occupy: number) {
  for (let minutes = startMinutes; minutes < startMinutes + occupy; minutes += SLOT_INTERVAL_MINUTES) {
    if (minutes >= 24 * 60 || !keys.has(cellKey(dayOfWeek, minutes))) return false
  }
  return true
}

function weekdayTimeLabel(dayOfWeek: number, startMinutes: number) {
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dayOfWeek] ?? ''
  return `${weekday} ${formatTimeLabel(startMinutes)}`
}

export function WeeklyScheduler({ onSaved, onError, onMessage }: Props) {
  const { timeZone } = useAdminTimezone()
  const [tab, setTab] = useState<Tab>('current')
  /** Canonical weekly cells in the tutor schedule timezone. */
  const [tutorKeys, setTutorKeys] = useState<Set<string>>(new Set())
  const [futureKeys, setFutureKeys] = useState<Set<string>>(new Set())
  const [effectiveOn, setEffectiveOn] = useState('')
  const [savedEffectiveOn, setSavedEffectiveOn] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [affected, setAffected] = useState<AffectedLesson[]>([])
  const [talked, setTalked] = useState(false)
  const paintRef = useRef<boolean | null>(null)
  const draggingRef = useRef(false)
  const futureCopiedRef = useRef(false)

  const selected = useMemo(
    () => mapWeeklyCellKeys(tab === 'current' ? tutorKeys : futureKeys, TUTOR_SCHEDULE_TIMEZONE, timeZone),
    [futureKeys, tab, timeZone, tutorKeys],
  )

  const tomorrowKey = useMemo(() => {
    const today = getDateKeyInTimezone(new Date(), TUTOR_SCHEDULE_TIMEZONE)
    return addDaysToDateKey(today, 1)
  }, [])

  const loadWeekly = useCallback(async () => {
    if (!hasLoaded) setLoading(true)

    const { data: applied, error: applyError } = await supabase.rpc(
      'apply_due_weekly_availability_plan',
    )
    if (!applyError && applied) {
      await regenerateBookableSlots().catch(() => {})
    }

    const [weeklyResult, planResult, cellsResult] = await Promise.all([
      supabase.from('weekly_availability').select('day_of_week, start_minutes'),
      supabase.from('weekly_availability_plan').select('effective_on').eq('id', true).maybeSingle(),
      supabase.from('weekly_availability_plan_cells').select('day_of_week, start_minutes'),
    ])

    if (weeklyResult.error) {
      onError(weeklyResult.error.message)
      setLoading(false)
      return
    }

    const current = keysFromRows(weeklyResult.data)
    setTutorKeys(current)

    const planError = planResult.error ?? cellsResult.error
    const planMissing =
      planError?.code === 'PGRST205' ||
      /does not exist|schema cache|Could not find the table/i.test(planError?.message ?? '')

    if (planError && !planMissing) {
      onError(planError.message)
    } else if (planMissing) {
      onError('Run supabase/migrations/60-future-weekly-availability.sql in the Supabase SQL Editor first.')
      if (!futureCopiedRef.current) {
        setFutureKeys(new Set(current))
        futureCopiedRef.current = true
      }
    } else if (!planResult.error && planResult.data?.effective_on) {
      const dateKey = String(planResult.data.effective_on).slice(0, 10)
      setSavedEffectiveOn(dateKey)
      setEffectiveOn(dateKey)
      setFutureKeys(keysFromRows(cellsResult.data))
      futureCopiedRef.current = true
    } else if (!futureCopiedRef.current) {
      setFutureKeys(new Set(current))
      futureCopiedRef.current = true
    }

    setHasLoaded(true)
    setLoading(false)
  }, [hasLoaded, onError])

  useEffect(() => {
    void loadWeekly()
  }, [loadWeekly])

  function setKeys(displayKey: string, forceOn?: boolean) {
    const tutorKey = displayKeyToTutorKey(displayKey, timeZone)
    const update = (prev: Set<string>) => {
      const next = new Set(prev)
      const on = forceOn ?? !next.has(tutorKey)
      if (on) next.add(tutorKey)
      else next.delete(tutorKey)
      return next
    }
    if (tab === 'current') setTutorKeys(update)
    else setFutureKeys(update)
  }

  function handlePointerDown(key: string) {
    draggingRef.current = true
    const tutorKey = displayKeyToTutorKey(key, timeZone)
    const source = tab === 'current' ? tutorKeys : futureKeys
    const willSelect = !source.has(tutorKey)
    paintRef.current = willSelect
    setKeys(key, willSelect)
  }

  function handlePointerEnter(key: string) {
    if (!draggingRef.current || paintRef.current === null) return
    setKeys(key, paintRef.current)
  }

  function handlePointerUp() {
    draggingRef.current = false
    paintRef.current = null
  }

  async function handleSaveCurrent() {
    setSaving(true)
    onError('')
    onMessage('')

    const weeklyRows = [...tutorKeys].map((key) => {
      const { dayOfWeek, startMinutes } = parseCellKey(key)
      return { day_of_week: dayOfWeek, start_minutes: startMinutes }
    })

    const { error: deleteWeeklyError } = await supabase
      .from('weekly_availability')
      .delete()
      .gte('day_of_week', 0)

    if (deleteWeeklyError) {
      onError(deleteWeeklyError.message)
      setSaving(false)
      return
    }

    if (weeklyRows.length > 0) {
      const { error: insertWeeklyError } = await supabase.from('weekly_availability').insert(weeklyRows)
      if (insertWeeklyError) {
        onError(insertWeeklyError.message)
        setSaving(false)
        return
      }
    }

    try {
      const count = await regenerateBookableSlots()
      onMessage(`Weekly schedule saved. ${count} open slots generated.`)
      onSaved()
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to generate slots')
    }

    setSaving(false)
  }

  async function handleReview() {
    if (!effectiveOn || effectiveOn < tomorrowKey) {
      onError('Pick a start date after today.')
      return
    }

    setSaving(true)
    onError('')
    setTalked(false)

    const { data, error } = await supabase
      .from('bookings')
      .select(
        'id, series_id, duration_minutes, profiles!bookings_student_id_fkey(full_name), availability_slots!inner(start_time)',
      )
      .eq('status', 'booked')

    setSaving(false)
    if (error) {
      onError(error.message)
      return
    }

    const seenSeries = new Set<string>()
    const nextAffected: AffectedLesson[] = []

    for (const row of data ?? []) {
      const slotRaw = row.availability_slots as { start_time: string } | { start_time: string }[] | null
      const slot = Array.isArray(slotRaw) ? slotRaw[0] : slotRaw
      if (!slot?.start_time) continue
      const parts = isoToZonedParts(slot.start_time, TUTOR_SCHEDULE_TIMEZONE)
      if (parts.dateKey < effectiveOn) continue

      const occupy = occupiedMinutesForDuration(row.duration_minutes ?? 50)
      const dow = dayOfWeekFromDateKey(parts.dateKey)
      if (hoursCoverLesson(futureKeys, dow, parts.startMinutes, occupy)) continue

      const profileRaw = row.profiles as { full_name: string } | { full_name: string }[] | null
      const profile = Array.isArray(profileRaw) ? profileRaw[0] : profileRaw
      const name = profile?.full_name ?? 'Student'
      const seriesId = row.series_id as string | null

      if (seriesId) {
        if (seenSeries.has(seriesId)) continue
        seenSeries.add(seriesId)
        nextAffected.push({
          id: seriesId,
          name,
          when: `${weekdayTimeLabel(dow, parts.startMinutes)} weekly`,
          note: 'Already booked lessons stay. Later weeks still book at this time unless you move the series.',
        })
      } else {
        nextAffected.push({
          id: row.id as string,
          name,
          when: `${parts.dateKey} ${formatTimeLabel(parts.startMinutes)}`,
          note: 'This lesson stays booked. That time will not be open for new bookings after the switch.',
        })
      }
    }

    nextAffected.sort((a, b) => a.when.localeCompare(b.when))
    setAffected(nextAffected)
    setReviewing(true)
  }

  async function handleSetFuture() {
    if (affected.length > 0 && !talked) return
    setSaving(true)
    onError('')
    onMessage('')

    const cells = [...futureKeys].map((key) => {
      const { dayOfWeek, startMinutes } = parseCellKey(key)
      return { day_of_week: dayOfWeek, start_minutes: startMinutes }
    })

    const { error: clearPlanError } = await supabase
      .from('weekly_availability_plan')
      .delete()
      .eq('id', true)
    if (clearPlanError) {
      onError(clearPlanError.message)
      setSaving(false)
      return
    }

    const { error: clearCellsError } = await supabase
      .from('weekly_availability_plan_cells')
      .delete()
      .gte('day_of_week', 0)
    if (clearCellsError) {
      onError(clearCellsError.message)
      setSaving(false)
      return
    }

    const { error: planError } = await supabase
      .from('weekly_availability_plan')
      .insert({ id: true, effective_on: effectiveOn })
    if (planError) {
      onError(planError.message)
      setSaving(false)
      return
    }

    if (cells.length > 0) {
      const { error: cellError } = await supabase.from('weekly_availability_plan_cells').insert(cells)
      if (cellError) {
        onError(cellError.message)
        setSaving(false)
        return
      }
    }

    setSavedEffectiveOn(effectiveOn)
    setReviewing(false)
    setSaving(false)
    onMessage(
      `Future hours saved. They replace your current hours on ${effectiveOn}. Nothing changes before that.`,
    )
    onSaved()
  }

  return (
    <CollapsibleSection title="Weekly availability" fullHeight>
      {loading && !hasLoaded ? (
        <p className="text-ink-muted">Loading weekly schedule…</p>
      ) : reviewing ? (
        <div className="space-y-4">
          <h3 className="font-semibold">Starts {effectiveOn}</h3>
          <p className="text-sm text-ink-muted">
            Already booked lessons stay on the calendar. A weekly series keeps its current day and
            time, including after this switch, until you move that series.
          </p>
          {affected.length === 0 ? (
            <p className="text-sm">No booked lessons fall outside these hours.</p>
          ) : (
            <>
              <p className="text-sm font-semibold">Talk to these students before you set this.</p>
              <ul className="space-y-2">
                {affected.map((item) => (
                  <li key={item.id} className="border border-line px-3 py-2 text-sm">
                    <p className="font-semibold">
                      {item.name} · {item.when}
                    </p>
                    <p className="text-ink-muted">{item.note}</p>
                  </li>
                ))}
              </ul>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={talked}
                  onChange={(event) => setTalked(event.target.checked)}
                />
                I talked to them, or I am leaving their weekly time as it is.
              </label>
            </>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={saving || (affected.length > 0 && !talked)}
              onClick={() => void handleSetFuture()}
              className="bg-sage-deep px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Set this schedule'}
            </button>
            <button
              type="button"
              onClick={() => setReviewing(false)}
              className="border border-line px-4 py-2 text-sm font-semibold"
            >
              Back
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-3 flex gap-2">
            {(
              [
                ['current', 'Current'],
                ['future', 'Future'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`border px-3 py-1.5 text-sm font-semibold ${
                  tab === id ? 'border-sage-deep bg-sage/15' : 'border-line'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'future' ? (
            <label className="mb-3 block text-sm">
              <span className="font-semibold">These hours start on</span>
              <input
                type="date"
                min={tomorrowKey}
                value={effectiveOn}
                onChange={(event) => setEffectiveOn(event.target.value)}
                className="mt-1 block border border-line bg-white px-3 py-2"
              />
              {savedEffectiveOn ? (
                <span className="mt-1 block text-ink-muted">
                  A plan is already set for {savedEffectiveOn}. Saving replaces it.
                </span>
              ) : null}
            </label>
          ) : savedEffectiveOn ? (
            <p className="mb-3 text-sm text-ink-muted">
              Future hours take over on {savedEffectiveOn}. Edit them in the Future tab.
            </p>
          ) : null}

          <ScheduleHourGrid
            mode="weekly"
            selected={selected}
            startHour={8}
            endHour={24}
            onPointerDown={handlePointerDown}
            onPointerEnter={handlePointerEnter}
            onPointerUp={handlePointerUp}
          />

          <div className="mt-3 flex flex-wrap gap-3">
            {tab === 'current' ? (
              <button
                type="button"
                onClick={() => void handleSaveCurrent()}
                disabled={saving}
                className="bg-sage-deep px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save weekly schedule'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleReview()}
                disabled={saving}
                className="bg-sage-deep px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? 'Checking…' : 'Review and set'}
              </button>
            )}
            <button
              type="button"
              onClick={() => (tab === 'current' ? setTutorKeys(new Set()) : setFutureKeys(new Set()))}
              className="border border-line px-4 py-2 text-sm font-semibold"
            >
              Clear all
            </button>
          </div>
        </>
      )}
    </CollapsibleSection>
  )
}
