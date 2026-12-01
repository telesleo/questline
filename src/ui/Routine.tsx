import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { CalendarDays, Check, ChevronLeft, ChevronRight, GripVertical, Repeat2, Trash2 } from 'lucide-react'
import { routineColors } from '../config/planner'
import type { BlockInput, Planner, SeriesScope } from '../application/planner'
import { addDays, getOccurrences, getRoutineLanes, localDate, parseDate, weekStart, type RoutineBlock } from '../domain/planner'
import { formatDate } from '../domain/dates'
import { AddButton, Modal, useAction } from './shared'
import { DayPicker, Switch, weekdayOptions } from './FormControls'

const hours = Array.from({ length: 25 }, (_, hour) => hour)
const startHours = hours.slice(0, -1)
const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`
const shortDay = (date: string) => parseDate(date).toLocaleDateString('en-US', { weekday: 'short' }).replace('.', '')

type Occurrence = { block: RoutineBlock; date: string }
type Editor = { date: string; hour?: number; block?: RoutineBlock }
type Placement = { date: string; start: number; end: number }
type Drag = Occurrence & { pointer: number; x: number; y: number; hourHeight: number; scrollY: number; resize: boolean; moved: boolean }

export function RoutinePage({ blocks, planner }: { blocks: RoutineBlock[]; planner: Planner }) {
  const today = localDate()
  const [selected, setSelected] = useState(today)
  const [editor, setEditor] = useState<Editor>()
  const [preview, setPreview] = useState<(Placement & { id: string; source: string })>()
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const action = useAction()
  const sunday = weekStart(selected)
  const dates = Array.from({ length: 7 }, (_, index) => addDays(sunday, index))

  function placement(event: ReactPointerEvent<HTMLElement>, current: Drag): Placement {
    const offset = window.scrollY - current.scrollY
    const shift = Math.round((event.clientY - current.y + offset) / current.hourHeight)
    if (current.resize) return { date: current.date, start: current.block.start, end: Math.min(24, Math.max(current.block.start + 1, current.block.end + shift)) }
    const duration = current.block.end - current.block.start
    const start = Math.min(24 - duration, Math.max(0, current.block.start + shift))
    const hovered = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-routine-date]')
    return { date: hovered?.dataset.routineDate ?? current.date, start, end: start + duration }
  }

  function startDrag(event: ReactPointerEvent<HTMLElement>, occurrence: Occurrence, resize: boolean) {
    if (event.button !== 0 || !event.isPrimary) return
    const track = event.currentTarget.closest<HTMLElement>('.timeline-track')
    if (!track) return
    event.stopPropagation()
    suppressClick.current = false
    drag.current = { ...occurrence, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      hourHeight: track.clientHeight / startHours.length, scrollY: window.scrollY, resize, moved: false }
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
    void action.run(() => planner.saveBlock({
      ...next, title: current.block.title, color: current.block.color, weekly: false,
    }, [], { id: current.block.id, date: current.date, scope: 'occurrence' }))
  }

  function cancelDrag() {
    drag.current = null
    setPreview(undefined)
  }

  return <>
    <header className="page-heading"><div><h1>Routine</h1><p>Plan your week in one-hour blocks.</p></div>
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
            <div className="timeline-hours">{startHours.map(hour => <span key={hour}>{clock(hour)}</span>)}</div>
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
                      onPointerDown={event => { if (event.pointerType !== 'touch') startDrag(event, { block, date }, false) }}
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
      <p className="routine-hint">Select a time slot to create a block. Use the side handle to move it and the bottom handle to resize it.</p>
      {action.error && <p className="error" role="alert">{action.error}</p>}
    </section>
    {editor && <BlockEditor editor={editor} planner={planner} onClose={() => setEditor(undefined)} />}
  </>
}

function BlockEditor({ editor, planner, onClose }: { editor: Editor; planner: Planner; onClose: () => void }) {
  const { block } = editor
  const [title, setTitle] = useState(block?.title ?? '')
  const [date, setDate] = useState(editor.date)
  const [start, setStart] = useState(block?.start ?? editor.hour ?? 9)
  const [end, setEnd] = useState(block?.end ?? (editor.hour ?? 9) + 1)
  const [weekly, setWeekly] = useState(block?.weekly ?? false)
  const [color, setColor] = useState<RoutineBlock['color']>(block?.color ?? 'violet')
  const [scope, setScope] = useState<SeriesScope>('occurrence')
  const [copies, setCopies] = useState<string[]>([])
  const action = useAction()
  const canSetRepeat = !block?.weekly || scope === 'series'
  const copyOptions = date ? weekdayOptions.map(option => {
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
    let effectiveDate = date
    if (block?.weekly && scope === 'series' && weekly) {
      const offset = Math.round((+parseDate(date) - +parseDate(editor.date)) / 86_400_000)
      effectiveDate = addDays(block.date, offset)
    }
    const input: BlockInput = { title: title.trim(), date: effectiveDate, start, end, weekly: canSetRepeat && weekly, color }
    return planner.saveBlock(input, copies.filter(item => item !== date), block && { id: block.id, date: editor.date, scope })
  }

  return <Modal title={block ? 'Edit block' : 'New block'} onClose={onClose}>
    <form onSubmit={event => action.submit(event, save, onClose)}>
      <label>Activity<input autoFocus required maxLength={80} value={title} onChange={event => setTitle(event.target.value)} placeholder="e.g. Practice piano" /></label>
      {block?.weekly && <label>Apply changes to<select value={scope} onChange={event => setScope(event.target.value as SeriesScope)}><option value="occurrence">This occurrence only</option><option value="series">Entire weekly series</option></select></label>}
      <label>Date<input type="date" required value={date} onChange={event => { setDate(event.target.value); setCopies([]) }} /></label>
      <div className="form-columns">
        <label>Start<select value={start} onChange={event => {
          const hour = Number(event.target.value)
          setStart(hour)
          if (hour >= end) setEnd(hour + 1)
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
      {canSetRepeat && <Switch label="Repeat every week" checked={weekly} onChange={setWeekly} />}
      <fieldset className="routine-copy-days"><legend>Copy to other days this week</legend>
        <DayPicker label="Copy activity to other days" options={copyOptions} selected={[date, ...copies]}
          onChange={dates => setCopies(dates.filter(item => item !== date))} />
        {canSetRepeat && weekly && <p className="recurrence-preview">Copies also repeat every week.</p>}
      </fieldset>
      {action.error && <p className="error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {block && <button type="button" className="button danger" disabled={action.pending}
          onClick={() => { if (window.confirm(scope === 'series' ? 'Delete the entire series?' : 'Delete this block?')) void action.run(() => planner.deleteBlock(block.id, editor.date, scope), onClose) }}><Trash2 size={16} /> Delete</button>}
        <button className="button primary" disabled={action.pending || !title.trim()}>{block ? 'Save changes' : 'Create block'}</button>
      </div>
    </form>
  </Modal>
}
