export type DayOption<Value extends string | number> = {
  value: Value
  label: string
  dateLabel?: string
  accessibleLabel?: string
  disabled?: boolean
}

export const weekdayOptions: DayOption<number>[] = [
  { value: 0, label: 'Sun', accessibleLabel: 'Sunday' },
  { value: 1, label: 'Mon', accessibleLabel: 'Monday' },
  { value: 2, label: 'Tue', accessibleLabel: 'Tuesday' },
  { value: 3, label: 'Wed', accessibleLabel: 'Wednesday' },
  { value: 4, label: 'Thu', accessibleLabel: 'Thursday' },
  { value: 5, label: 'Fri', accessibleLabel: 'Friday' },
  { value: 6, label: 'Sat', accessibleLabel: 'Saturday' },
]

export function DayPicker<Value extends string | number>({ label, options, selected, onChange }: {
  label: string
  options: DayOption<Value>[]
  selected: Value[]
  onChange: (selected: Value[]) => void
}) {
  return <div className="weekday-picker" role="group" aria-label={label}>
    {options.map(option => <button type="button" key={option.value} className="weekday-option"
      aria-label={option.accessibleLabel ?? option.label} aria-pressed={selected.includes(option.value)}
      disabled={option.disabled} title={option.accessibleLabel ?? option.label}
      onClick={() => onChange(selected.includes(option.value)
        ? selected.filter(value => value !== option.value) : [...selected, option.value])}>
      <span>{option.label}</span>
      {option.dateLabel && <small>{option.dateLabel}</small>}
    </button>)}
  </div>
}

export function Switch({ label, checked, onChange }: {
  label: string; checked: boolean; onChange: (checked: boolean) => void
}) {
  return <label className="switch-field">
    <span>{label}</span>
    <span className="switch-control">
      <input type="checkbox" role="switch" checked={checked} onChange={event => onChange(event.target.checked)} />
      <span className="switch-track" aria-hidden="true" />
    </span>
  </label>
}
