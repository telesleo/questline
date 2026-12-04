import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, GripVertical, Repeat2, Trash2 } from 'lucide-react'
import { routineColors } from '../config/planner'
import type { BlockInput, Planner } from '../application/planner'
import { addDays, getOccurrences, getRoutineLanes, parseDate, weekStart, type RoutineBlock } from '../domain/planner'
import { formatDate, formatHour as clock, isCalendarDate } from '../domain/dates'
import { AddButton, Modal, useAction } from './shared'
import { DayPicker, Switch, weekdayOptions } from './FormControls'
import { useToday } from './useToday'
import { getRoutineSeries, routineRepeatDates, shiftRoutineTime } from '../domain/routine'

const hours = Array.from({ length: 49 }, (_, slot) => slot / 2)
const startHours = hours.slice(0, -1)
const shortDay = (date: string) => parseDate(date).toLocaleDateString('en-US', { weekday: 'short' }).replace('.', '')

type Occurrence = { block: RoutineBlock; date: string }
type Editor = { date: string; hour?: number; block?: RoutineBlock }
type Placement = { date: string; start: number; end: number }
type Drag = Occurrence & { pointer: number; x: number; y: number; hourHeight: number; scrollY: number; resize: boolean; moved: boolean }

export function RoutinePage({ blocks, planner }: { blocks: RoutineBlock[]; planner: Planner }) {
  const today = useToday()
  const [selected, setSelected] = useState(today)
  const [editor, setEditor] = useState<Editor>()
  const [clearing, setClearing] = useState<{ date: string; hour: number }>()
  const [preview, setPreview] = useState<(Placement & { id: string; source: string })>()
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const action = useAction()
  const sunday = weekStart(selected)
  const dates = Array.from({ length: 7 }, (_, index) => addDays(sunday, index))

  function placement(event: ReactPointerEvent<HTMLElement>, current: Drag): Placement {
    const offset = window.scrollY - current.scrollY
    const time = shiftRoutineTime(current.block, (event.clientY - current.y + offset) / current.hourHeight, current.resize)
    const hovered = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-routine-date]')
    return { date: current.resize ? current.date : hovered?.dataset.routineDate ?? current.date, ...time }
  }

  function startDrag(event: ReactPointerEvent<HTMLElement>, occurrence: Occurrence, resize: boolean) {
    suppressClick.current = false
    if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary) return
    const track = event.currentTarget.closest<HTMLElement>('.timeline-track')
    if (!track) return
    event.stopPropagation()
    drag.current = { ...occurrence, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      hourHeight: track.clientHeight / 24, scrollY: window.scrollY, resize, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: ReactPointerEvent<HTMLElement>) {
    const current = drag.current
    if (!current || current.pointer !== event.pointerId) return
    if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 5) return
    current.moved = true
    setPreview({ ...placement(event, current), id: current.block.id, source: current.date })
  }

  function endDrag(event: ReactPointerEvent<HTMLElement>) {
    const current = drag.current
    if (!current || current.pointer !== event.pointerId) return
    drag.current = null
    setPreview(undefined)
    if (!current.moved) return
    suppressClick.current = true
    const next = placement(event, current)
    if (next.date === current.date && next.start === current.block.start && next.end === current.block.end) return
    const series = getRoutineSeries(blocks, current.block)
    const dates = firstDatesByWeekday(series)
    const source = series.find(block => block.id === current.block.id)
    if (source && next.date !== current.date) {
      const previousDay = parseDate(source.date).getDay()
      const nextDay = parseDate(next.date).getDay()
      const firstDate = dates.get(previousDay) ?? source.date
      dates.delete(previousDay)
      if (!dates.has(nextDay)) dates.set(nextDay, addDays(firstDate, nextDay - previousDay))
    }
    const [date = next.date, ...copies] = [...dates.values()].sort()
    void action.run(() => planner.saveBlock({
      ...next, date, title: current.block.title, color: current.block.color, weekly: series.length > 0,
    }, copies, current.block.id))
  }

  function cancelDrag() {
    drag.current = null
    setPreview(undefined)
  }

  return <>
    <header className="page-heading"><div><h1>Routine</h1><p>Plan your week in 30-minute intervals.</p></div>
      <AddButton onClick={() => setEditor({ date: selected })}>New block</AddButton></header>
    <section className="panel routine-panel">
      <div className="routine-toolbar">
        <h2><CalendarDays size={20} /> {formatDate(dates[0])} to {formatDate(dates[6])}</h2>
        <div className="routine-controls">
          <button className="icon-button" aria-label="Previous week" onClick={() => setSelected(addDays(selected, -7))}><ChevronLeft size={19} /></button>
          <button className="button secondary" onClick={() => setSelected(today)}>Today</button>
          <button className="icon-button" aria-label="Next week" onClick={() => setSelected(addDays(selected, 7))}><ChevronRight size={19} /></button>
        </div>
      </div>
      <div className="day-picker" aria-label="Select a day">{dates.map(date =>
        <button key={date} aria-pressed={selected === date} onClick={() => setSelected(date)}>{shortDay(date)}<strong>{parseDate(date).getDate()}</strong></button>)}</div>
      <div className="timeline-frame" role="region" aria-label="Schedule grid">
        <div className="timeline">
          <div className="timeline-column">
            <div className="timeline-heading">Time</div>
            <div className="timeline-hours">{startHours.filter(Number.isInteger).map(hour => <button type="button" key={hour}
              title={`Clear row ${clock(hour)}–${clock(hour + 1)}`} aria-label={`Clear row ${clock(hour)}–${clock(hour + 1)}`}
              onClick={() => setClearing({ date: selected, hour })}>{clock(hour)}</button>)}</div>
          </div>
          {dates.map(date => {
            const entries = getRoutineLanes(getOccurrences(blocks, date))
            return <div className={`timeline-column ${selected === date ? 'selected-day' : 'other-day'}`} key={date} data-routine-date={date}>
              <div className={`timeline-heading ${date === today ? 'is-today' : ''}`}><strong>{shortDay(date)}</strong><span>{parseDate(date).getDate()}</span></div>
              <div className="timeline-track" style={{ '--lanes': Math.max(1, ...entries.map(entry => entry.lane + 1)) } as CSSProperties}>
                <div className="timeline-slots">{startHours.map(hour => <button type="button" key={hour}
                  tabIndex={-1} aria-label={`New block on ${formatDate(date)} at ${clock(hour)}`} onClick={() => setEditor({ date, hour })} />)}</div>
                {entries.map(({ block, lane }) => {
                  const isSource = preview?.id === block.id && preview.source === date
                  return <div key={block.id} className={`routine-block tone-${block.color} ${isSource ? 'drag-source' : ''}`}
                    style={{ '--tone': routineColors[block.color].value, '--start': block.start, '--duration': block.end - block.start, '--lane': lane } as CSSProperties}>
                    <button className="block-label" aria-label={`Edit ${block.title}, ${clock(block.start)} to ${clock(block.end)}`}
                      title={`${block.title} · ${clock(block.start)}–${clock(block.end)}`}
                      onPointerDown={event => startDrag(event, { block, date }, false)}
                      onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={cancelDrag}
                      onClick={event => {
                        if (suppressClick.current && event.detail !== 0) { suppressClick.current = false; return }
                        setEditor({ date, block })
                      }}>
                      <strong>{block.weekly && <Repeat2 size={13} />}{block.title}</strong><small>{clock(block.start)}–{clock(block.end)}</small>
                    </button>
                    <span className="move-block" aria-hidden="true" onPointerDown={event => startDrag(event, { block, date }, false)}
                      onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={cancelDrag}><GripVertical size={14} /></span>
                    <span className="resize-block" aria-hidden="true" onPointerDown={event => startDrag(event, { block, date }, true)}
                      onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={cancelDrag} />
                  </div>
                })}
                {preview?.date === date && <div className="routine-block drag-preview tone-accent"
                  style={{ '--start': preview.start, '--duration': preview.end - preview.start, '--lane': 0 } as CSSProperties}>
                  {clock(preview.start)}–{clock(preview.end)}
                </div>}
              </div>
            </div>
          })}
        </div>
      </div>
      <p className="routine-hint">Select a time slot to create a block. Select a block to edit its days or time. Weekly changes apply to the entire series and replace overlaps on affected dates.</p>
      {action.error && <p className="error" role="alert">{action.error}</p>}
    </section>
    {editor && <BlockEditor key={`${editor.block?.id ?? 'new'}-${editor.date}`} editor={editor} planner={planner}
      series={editor.block ? getRoutineSeries(blocks, editor.block) : []}
      onClose={() => setEditor(undefined)} />}
    {clearing && <ClearRowDialog date={clearing.date} hour={clearing.hour} planner={planner} onClose={() => setClearing(undefined)} />}
  </>
}

function firstDatesByWeekday(series: RoutineBlock[]) {
  const dates = new Map<number, string>()
  for (const block of series) {
    const day = parseDate(block.date).getDay()
    if (!dates.has(day)) dates.set(day, block.date)
  }
  return dates
}

function BlockEditor({ editor, series, planner, onClose }: {
  editor: Editor; series: RoutineBlock[]; planner: Planner; onClose: () => void
}) {
  const { block } = editor
  const seriesStart = series[0]?.date
  const seriesDates = firstDatesByWeekday(series)
  const [title, setTitle] = useState(block?.title ?? '')
  const [date, setDate] = useState(seriesStart ?? editor.date)
  const [start, setStart] = useState(block?.start ?? editor.hour ?? 9)
  const [end, setEnd] = useState(block?.end ?? Math.min(24, (editor.hour ?? 9) + 1))
  const [weekly, setWeekly] = useState(series.length > 0)
  const [weekdays, setWeekdays] = useState([...seriesDates.keys()])
  const [color, setColor] = useState<RoutineBlock['color']>(block?.color ?? 'violet')
  const [copies, setCopies] = useState<string[]>([])
  const action = useAction()
  const validDate = isCalendarDate(date)
  const copyOptions = validDate ? weekdayOptions.map(option => {
    const copyDate = addDays(weekStart(date), option.value)
    const label = `${option.accessibleLabel} ${formatDate(copyDate)}`
    return {
      value: copyDate, label: option.label,
      dateLabel: formatDate(copyDate),
      accessibleLabel: copyDate === date ? `${label} · Block date` : label,
      disabled: copyDate === date,
    }
  }) : []

  function save() {
    const sameStart = date === seriesStart
    const repeatDates = weekly ? routineRepeatDates(date, weekdays)
      .map(day => (sameStart && seriesDates.get(parseDate(day).getDay())) || day).sort() : []
    const [firstDate = date, ...otherDates] = repeatDates
    const input: BlockInput = { title: title.trim(), date: firstDate, start, end, weekly, color }
    return planner.saveBlock(input, weekly ? otherDates : copies.filter(item => item !== date),
      block?.id)
  }

  function changeRepeat(enabled: boolean) {
    setWeekly(enabled)
    setCopies([])
    if (enabled && !weekdays.length && validDate) setWeekdays([parseDate(date).getDay()])
    if (!enabled && date === seriesStart) setDate(editor.date)
    if (enabled && seriesStart && date === editor.date) setDate(seriesStart)
  }

  return <Modal title={block ? 'Edit block' : 'New block'} onClose={onClose}>
    <form onSubmit={event => action.submit(event, save, onClose)}>
      <label>Activity<input autoFocus required maxLength={80} value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. Practice piano" /></label>
      <label>{weekly ? 'Start date' : 'Date'}<input type="date" required value={date} onChange={event => {
        setDate(event.target.value)
        setCopies([])
        if (weekly && !weekdays.length && isCalendarDate(event.target.value)) setWeekdays([parseDate(event.target.value).getDay()])
      }} /></label>
      <div className="form-columns">
        <label>Start<select value={start} onChange={event => {
          const hour = Number(event.target.value)
          setStart(hour)
          if (hour >= end) setEnd(hour + 0.5)
        }}>{startHours.map(hour => <option key={hour} value={hour}>{clock(hour)}</option>)}</select></label>
        <label>End<select value={end} onChange={event => setEnd(Number(event.target.value))}>{hours.filter(hour => hour > start).map(hour => <option key={hour} value={hour}>{clock(hour)}</option>)}</select></label>
      </div>
      <fieldset className="routine-color-picker"><legend>Color</legend>
        <div className="routine-color-options" role="group" aria-label="Activity color">
          {Object.entries(routineColors).map(([key, option]) => <button type="button" key={key}
            className="routine-color-swatch" aria-label={option.label} aria-pressed={color === key}
            style={{ backgroundColor: option.value }} onClick={() => setColor(key as RoutineBlock['color'])}>
            {color === key && <Check size={18} strokeWidth={3} aria-hidden="true" />}
          </button>)}
        </div>
      </fieldset>
      <Switch label="Repeat every week" checked={weekly} onChange={changeRepeat} />
      {weekly && <fieldset className="routine-copy-days"><legend>Repeat on</legend>
        <DayPicker label="Repeat on" options={weekdayOptions} selected={weekdays} onChange={setWeekdays} />
        <p className="recurrence-preview">Repeats on the selected days from the start date onward. Changes apply to every occurrence.</p>
      </fieldset>}
      {!weekly && seriesStart && <p className="recurrence-preview">Saving keeps one block on the chosen date and removes the rest of the series.</p>}
      {!block && !weekly && validDate && <fieldset className="routine-copy-days"><legend>Copy to other days this week</legend>
        <DayPicker label="Copy activity to other days" options={copyOptions} selected={[date, ...copies]}
          onChange={dates => setCopies(dates.filter(item => item !== date))} />
      </fieldset>}
      {action.error && <p className="error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {block && <button type="button" className="button danger" disabled={action.pending}
          onClick={() => {
            const prompt = seriesStart ? 'Delete this entire series, including every occurrence?' : 'Delete this block?'
            if (window.confirm(prompt)) void action.run(() => planner.deleteBlock(block.id), onClose)
          }}><Trash2 size={16} /> {seriesStart ? 'Delete series' : 'Delete block'}</button>}
        <button className="button primary" disabled={action.pending || !title.trim() || !validDate || (weekly && !weekdays.length)}>{block ? 'Save changes' : 'Create block'}</button>
      </div>
    </form>
  </Modal>
}

function ClearRowDialog({ date: initialDate, hour: initialHour, planner, onClose }: {
  date: string; hour: number; planner: Planner; onClose: () => void
}) {
  const [date, setDate] = useState(initialDate)
  const [hour, setHour] = useState(initialHour)
  const action = useAction()
  const close = () => { if (!action.pending) onClose() }
  return <Modal title="Clear row" onClose={close}>
    <form onSubmit={event => action.submit(event, () => planner.clearRoutineRow(date, hour), onClose)}>
      <label>Hour<select value={hour} onChange={event => setHour(Number(event.target.value))}>
        {startHours.filter(Number.isInteger).map(hour => <option key={hour} value={hour}>{clock(hour)}–{clock(hour + 1)}</option>)}
      </select></label>
      <label>From date<input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>
      <p>Remove every block overlapping {clock(hour)}–{clock(hour + 1)} from {isCalendarDate(date) ? formatDate(date) : 'the selected date'} onward, across all days, including future repeats. Earlier dates are kept.</p>
      {action.error && <p className="error" role="alert">{action.error}</p>}
      <div className="form-actions">
        <button type="button" className="button secondary" disabled={action.pending} onClick={close}>Cancel</button>
        <button className="button danger" disabled={action.pending || !isCalendarDate(date)}>{action.pending ? 'Clearing…' : 'Clear row'}</button>
      </div>
    </form>
  </Modal>
}
