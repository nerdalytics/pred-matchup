import { buildLabel } from './ranking-labels.js'
import { esc } from './ui.js'

export const buildTitle = (name) => esc(buildLabel(name))
