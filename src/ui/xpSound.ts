import type { XpReward } from '../application/planner'
import { plannerConfig } from '../config/planner'

export function createXpSound() {
  const { enabled, volume } = plannerConfig.xpSound
  let context: AudioContext | undefined
  let resuming: Promise<void> | undefined

  return {
    prepare() {
      if (!enabled || typeof AudioContext === 'undefined') return
      try {
        context ??= new AudioContext()
        if (context.state !== 'running') resuming = context.resume().catch(() => {})
      } catch {
        // Audio availability does not affect planner actions.
      }
    },
    async play(reward: XpReward) {
      const audio = context
      if (!audio) return
      try {
        if (audio.state !== 'running') await resuming
        if (audio.state !== 'running') return
        const { notes, duration, spacing } = plannerConfig.xpSound[reward]
        const firstNote = audio.currentTime
        notes.forEach((frequency, index) => {
          const start = firstNote + index * spacing
          const end = start + duration
          const note = audio.createOscillator()
          const gain = audio.createGain()
          note.type = 'sine'
          note.frequency.value = frequency
          note.connect(gain)
          gain.connect(audio.destination)
          gain.gain.setValueAtTime(0, start)
          gain.gain.linearRampToValueAtTime(volume, start + 0.02)
          gain.gain.linearRampToValueAtTime(0, end)
          note.start(start)
          note.stop(end)
        })
      } catch {
        // Audio availability does not affect planner actions.
      }
    },
  }
}
