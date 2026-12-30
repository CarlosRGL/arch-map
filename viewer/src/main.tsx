import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import type { Architecture } from './types'
import sample from './sample.json'
import { setLang } from './i18n'

const el = document.getElementById('arch-data')
let data: Architecture | null = null
try { data = JSON.parse(el?.textContent ?? 'null') } catch { data = null }

const source = data ?? (sample as Architecture)
// A step may name only its connections; the views expect the list to exist.
const arch: Architecture = { ...source, tour: source.tour.map((s) => ({ ...s, components: s.components ?? [] })) }
setLang(arch.lang)
document.title = arch.title

createRoot(document.getElementById('root')!).render(
  <StrictMode><App arch={arch} /></StrictMode>,
)
