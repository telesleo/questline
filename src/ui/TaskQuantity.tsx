import { useState } from 'react'
import { quantityBatches, quantityCount } from '../domain/quantity'
import type { Task } from '../domain/planner'

export function TaskQuantity({ task, date, pending, disabled, onRecord }: {
  task: Task; date?: string; pending: boolean; disabled?: boolean
  onRecord: (amount: number | 'undo') => void
}) {
  const [amount, setAmount] = useState('')
  const quantity = task.quantity!
  const current = quantityCount(task, date)
  const remaining = Math.max(0, quantity.target - current)
  const batches = quantityBatches(task, date)
  const valid = Number.isSafeInteger(Number(amount)) && Number(amount) > 0
  const format = (value: number) => value.toLocaleString('en-US')
  return <div className="task-quantity" role="group" aria-label={`Quantity for ${task.title}`}>
    <div className="quantity-heading" aria-live="polite">
      <strong>{format(current)} / {format(quantity.target)}{quantity.unit ? ` ${quantity.unit}` : ''}</strong>
      <span>{remaining ? `${format(remaining)} remaining` : 'Completed'}</span>
    </div>
    <progress className="progress-bar" value={Math.min(current, quantity.target)} max={quantity.target} aria-label={`Progress for ${task.title}`} />
    <div className="quantity-controls">
      <button type="button" className="button secondary" disabled={pending || disabled || !remaining} onClick={() => onRecord(1)}>+1</button>
      <form className="quantity-add" onSubmit={event => {
        event.preventDefault()
        if (valid && remaining && !pending && !disabled) { onRecord(Number(amount)); setAmount('') }
      }}>
        <input type="number" min={1} step={1} required value={amount} placeholder="Amount"
          aria-label={`Amount to add to ${task.title}`} disabled={pending || disabled || !remaining}
          onChange={event => setAmount(event.target.value)} />
        <button className="button secondary" disabled={pending || disabled || !remaining || !valid}>Add</button>
      </form>
      <button type="button" className="text-button" disabled={pending || !batches.length}
        title={batches.length ? `Undo last entry (+${format(batches[batches.length - 1])})` : undefined}
        onClick={() => onRecord('undo')}>Undo last entry</button>
    </div>
  </div>
}
