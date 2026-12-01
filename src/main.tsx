import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createPlanner } from './application/planner'
import { DexiePlannerRepository } from './infrastructure/dexiePlanner'
import { App } from './ui/App'
import { createXpSound } from './ui/xpSound'
import './ui/theme.css'
import './ui/planner.css'

const xpSound = createXpSound()
const planner = createPlanner(new DexiePlannerRepository(), xpSound.play)

createRoot(document.getElementById('root')!).render(
  <StrictMode><App planner={planner} onInteract={xpSound.prepare} /></StrictMode>,
)
