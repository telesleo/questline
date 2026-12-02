import { useState } from 'react'
import { Crown, Crosshair, Flame, Leaf, ListChecks, Pencil, Search, Shield, Sprout, Zap } from 'lucide-react'
import type { Planner } from '../application/planner'
import { rankMilestones, type getProgress, type PlannerData } from '../domain/planner'
import { Achievements } from './Achievements'
import { formatNumber, Modal, useAction } from './shared'
import { getHabitBalance } from '../domain/habits'
import { useToday } from './useToday'
import { TaskActivity } from './TaskActivity'

const rankIcons = { seed: Sprout, flame: Flame, focus: Search, crown: Crown }

function RankEmblem({ badge }: { badge: typeof rankMilestones[number]['badge'] }) {
  if (badge.symbol === 'ascendant') return <svg className={`rank-emblem tone-${badge.color} emblem-ascendant`}
    viewBox="0 0 100 112" fill="none" aria-hidden="true">
    <circle className="ascendant-halo" cx="50" cy="49" r="34" />
    <circle className="ascendant-orbit" cx="50" cy="49" r="28" />
    <path className="ascendant-rays" d="M50 4v8M50 86v8M6 49h8M86 49h8M19 18l6 6M75 74l6 6M19 80l6-6M75 24l6-6" />
    <g className="ascendant-wings">
      <path d="M38 51 8 29l4 24 10 15 17 10-5-16-13-14 17 11Z" />
      <path d="M38 51 8 29l4 24 10 15 17 10-5-16-13-14 17 11Z" transform="translate(100 0) scale(-1 1)" />
    </g>
    <path className="ascendant-wing-lines" d="m12 42 17 17 6 12m53-29L71 59l-6 12" />
    <path className="ascendant-star-frame" d="m50 18 9 21 18 10-18 10-9 25-9-25-18-10 18-10Z" />
    <path className="ascendant-gem-light" d="m50 29 11 20-11 24-11-24Z" />
    <path className="ascendant-gem-dark" d="m50 29 11 20-11 24Z" />
    <path className="ascendant-gem-shine" d="m50 35-7 14 7 17M43 49h14" />
    <path className="ascendant-crown-star" d="m50 2 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" />
    <path className="ascendant-pendant" d="m50 92 6 7-6 9-6-9Z" />
  </svg>
  const Icon = rankIcons[badge.symbol]
  return <span className={`rank-emblem tone-${badge.color} emblem-${badge.symbol}`} aria-hidden="true">
    <span className="emblem-outline" />
    <span className="emblem-inner">
      <span className="emblem-line" />
      <Icon className="emblem-symbol" strokeWidth={1.5} />
    </span>
  </span>
}

function RankTimeline({ rankIndex }: { rankIndex: number }) {
  return <ol className="rank-timeline">
    {rankMilestones.map((rank, index) => {
      const current = index === rankIndex
      const locked = index > rankIndex
      return <li key={rank.from} className="rank-step" aria-current={current ? 'step' : undefined} data-locked={locked || undefined}>
        <RankEmblem badge={rank.badge} />
        <div className="rank-step-copy">
          <strong>{rank.name}</strong>
          <span>Level {rank.from} · {formatNumber(rank.requiredXp)} XP</span>
        </div>
        <small className="rank-step-status">{locked ? 'Locked' : current ? 'Current' : 'Achieved'}</small>
      </li>
    })}
  </ol>
}

export function ProfilePage({ data, progress, planner }: {
  data: PlannerData; progress: ReturnType<typeof getProgress>; planner: Planner
}) {
  const [editing, setEditing] = useState(false)
  const [showRanks, setShowRanks] = useState(false)
  const [name, setName] = useState(data.profile.name)
  const action = useAction()
  const today = useToday()
  const topHabits = (data.habits ?? [])
    .map(habit => ({ ...habit, ...getHabitBalance(habit, today) }))
    .sort((a, b) => b.balance - a.balance || b.successfulDays - a.successfulDays || a.title.localeCompare(b.title))
    .slice(0, 3)

  return <>
    <header className="page-heading"><div><h1>My profile</h1><p>Track your progress, ranks, and achievements.</p></div>
      <button className="button secondary" onClick={() => { setName(data.profile.name); setEditing(true) }}><Pencil size={16} /> Edit profile</button></header>
    <section className="profile-hero" aria-labelledby="profile-name">
      <div className="hero-grid" aria-hidden="true" />
      <button className="profile-rank-button" aria-haspopup="dialog" onClick={() => setShowRanks(true)}>
        <RankEmblem badge={progress.rank.badge} />
        <span>View ranks</span>
      </button>
      <div className="hero-content">
        <div className="rank-pill"><Shield size={14} /> {progress.rank.name}</div>
        <h2 id="profile-name">{data.profile.name}</h2>
        <div className="level-labels"><strong>Level {formatNumber(progress.level)}</strong><span><b>{formatNumber(progress.earned)}</b> / {formatNumber(progress.required)} XP</span></div>
        <progress className="progress-bar hero-progress" value={progress.percent} max={100} aria-label="Level progress" />
        <p className="hero-hint">{formatNumber(progress.remaining)} XP to level {formatNumber(progress.level + 1)}</p>
      </div>
    </section>
    <div className="stat-grid">
      <Stat icon={<Zap size={21} />} tone="accent" label="Total XP" value={formatNumber(progress.xp)} />
      <Stat icon={<ListChecks size={21} />} tone="mint" label="Completed tasks" value={formatNumber(progress.completed)} />
      <Stat icon={<Crosshair size={21} />} tone="amber" label="Next rank" value={progress.nextRank?.name ?? progress.rank.name} detail={progress.nextRank ? `Level ${progress.nextRank.from}` : 'Highest rank'} />
    </div>
    <TaskActivity tasks={data.tasks} today={today} />
    {topHabits.length > 0 && <section className="panel habit-summary" aria-labelledby="habit-summary-title">
      <div className="section-head">
        <h2 id="habit-summary-title"><Leaf size={19} /> Top habits</h2>
        <a className="text-button" href="#habits">View all habits</a>
      </div>
      <p className="muted">Net progress is successful days minus setback days.</p>
      <ul className="habit-summary-list">
        {topHabits.map(habit => <li key={habit.id}>
          <div>
            <strong>{habit.title}</strong>
            <span>{formatNumber(habit.successfulDays)} {habit.successfulDays === 1 ? 'successful day' : 'successful days'} · {formatNumber(habit.setbackDays)} {habit.setbackDays === 1 ? 'setback day' : 'setback days'}</span>
          </div>
          <div className="habit-balance" data-negative={habit.balance < 0 || undefined}>
            <strong>{habit.balance > 0 ? '+' : ''}{formatNumber(habit.balance)} {Math.abs(habit.balance) === 1 ? 'day' : 'days'}</strong>
            <span>Net progress</span>
          </div>
        </li>)}
      </ul>
    </section>}
    <Achievements items={progress.achievements} />
    {showRanks && <Modal title="Ranks" onClose={() => setShowRanks(false)}>
      <RankTimeline rankIndex={progress.rankIndex} />
    </Modal>}
    {editing && <Modal title="Edit profile" onClose={() => setEditing(false)}>
      <form onSubmit={event => action.submit(event, () => planner.saveProfile(name), () => setEditing(false))}>
        <label>Display name<input autoFocus required maxLength={36} value={name} onChange={event => setName(event.target.value)} /></label>
        {action.error && <p className="error" role="alert">{action.error}</p>}
        <div className="form-actions"><button className="button primary" disabled={action.pending || !name.trim()}>Save profile</button></div>
      </form>
    </Modal>}
  </>
}

function Stat({ icon, tone, label, value, detail }: { icon: React.ReactNode; tone: string; label: string; value: string; detail?: string }) {
  return <div className="stat"><span className={`stat-icon tone-${tone}`}>{icon}</span><div><span className="stat-label">{label}</span><strong>{value}</strong></div>{detail && <small>{detail}</small>}</div>
}
