import { magicRatios, stackNote } from './stacking.js'
import { icon } from './icons.js'
import { art, esc, stackDescription } from './ui.js'
import { crestCoverage } from './crest-coverage.js'

const ids = (path) => [path.start, path.middle, ...path.finals]
const stageName = (entry) => esc(entry.name.replace(/ Crest$/, ''))

// A starting or middle crest identifies its whole family. A final name
// stays specific, so a scoreboard search such as "dart" returns one button.
export function crestSearch(db, entry) {
  const path = db.crestPaths.find((group) => ids(group).includes(entry.id))
  return path ? `${db.items.get(path.start).name} ${db.items.get(path.middle).name}` : ''
}

function choice(row, equipped, stage = '') {
  if (!row) return ''
  const { entry } = row
  return `<button type="button" class="crest-pick" data-value="${entry.id}"
    aria-current="${entry.id === equipped}" aria-label="${esc(entry.name)}"${stackDescription(entry.id, entry.hint)}>
    ${art(entry, 'crest')}
    <span>${stage ? `<small>${stage}</small>` : ''}${stageName(entry)}</span>
    ${entry.id === equipped ? icon('check', 15) : ''}
  </button>`
}

function compare({ entry, preview }, db) {
  const effect = db.modifiers[entry.id]?.[0]?.text ?? entry.hint
  const active = crestCoverage[entry.id]?.status
  return `<section><h3>${esc(entry.name)}
    <span class="crest-scope ${active ? 'modeled' : ''}">${active === 'modeled' ? 'Fight model' : active === 'partial' ? 'Fight model · partial' : 'Stats only'}</span>
    </h3><p>${esc(effect)}</p>${preview}</section>`
}

function stacking(db, hero, entry) {
  const note = stackNote(entry.id)
  if (!note) return ''
  const ratios = entry.id === 'obelisk' ? magicRatios(db,hero) : []
  const scaling = ratios.map(([ability,rate])=>`${esc(ability)} ${rate}%`).join(' · ')
  return `<p class="crest-stacks"><strong>${esc(entry.name)} · Stacking</strong> ${esc(note)}
    ${scaling ? `<span>Highest listed magical power ratio per ability · ${scaling}</span>` : ''}</p>`
}

function renderPath(db, path, player, found, expanded) {
  const equipped = player.crest
  const starter = db.items.get(path.start)
  const middle = db.items.get(path.middle)
  const stages = [path.start, path.middle].map((id) => found.get(id))
  const finals = path.finals.map((id) => found.get(id)).filter(Boolean)
  const rows = [...stages, ...finals].filter(Boolean)
  const owned = ids(path).includes(equipped)
  const action = path.resource === 'gold' ? 'Earn' : 'Restore'
  return `<details class="crest-path" data-crest-path="${path.start}" ${owned || expanded ? 'open' : ''}>
    <summary>
      ${art(starter, 'crest')}
      <span><strong>${stageName(starter)} → ${stageName(middle)}</strong>
        ${owned ? `<span class="crest-active">Equipped · ${esc(db.items.get(equipped).name)}</span>` : ''}
        <span class="crest-names">${finals.map((row) => esc(row.entry.name)).join(' · ')}</span>
      </span>
      ${icon('down', 16)}
    </summary>
    <div class="crest-route">
      ${
        stages.some(Boolean)
          ? `<div class="crest-pair">
        ${choice(stages[0], equipped, 'Start')}${choice(stages[1], equipped, 'Evolve')}
      </div>`
          : ''
      }
      <p>${esc(path.quest)} <b>${action} ${path.amount} ${path.resource} per stage.</b></p>
      ${
        finals.length
          ? `<small>Return to base · Choose one</small>
        <div class="crest-finals">${finals.map((row) => choice(row, equipped)).join('')}</div>`
          : ''
      }
      ${finals.map(row=>stacking(db, player.hero, row.entry)).join('')}
      <details class="crest-compare">
        <summary>Effects &amp; stat changes ${icon('down', 15)}</summary>
        <p>Fight estimates include listed stats. Some active effects are approximate.
          <a target="_blank" rel="noopener" href="https://github.com/nerdalytics/pred-matchup/blob/main/data/crest-paths.md">See assumptions ↗</a></p>
        ${rows.map((row) => compare(row, db)).join('')}
      </details>
    </div>
  </details>`
}

export function crestResults(db, p, rows, shop, query) {
  if (!rows.length) return '<p>No matching crests. Try another name or clear the filters.</p>'
  const found = new Map(rows.map((row) => [row.entry.id, row]))
  const paths = db.crestPaths.filter((path) => ids(path).some((id) => found.has(id)))
  // Preserve direct selection for new crests even before a patch adds their paths.
  const assigned = new Set(paths.flatMap(ids))
  const other = rows
    .filter((row) => !assigned.has(row.entry.id))
    .map((row) => row.content)
    .join('')
  if (!paths.length) return other
  const direction = shop.order === 'za' ? -1 : 1
  const priority = (path) => Number(ids(path).includes(p.crest))
  paths.sort(
    (a, b) =>
      priority(b) - priority(a) ||
      direction * db.items.get(a.start).name.localeCompare(db.items.get(b.start).name, 'en'),
  )
  const expanded = paths.length === 1 || Boolean(query.trim())
  return `<p class="crest-instruction">Tap any stage to record the crest on the scoreboard.</p>
    ${paths.map((path) => renderPath(db, path, p, found, expanded)).join('')}${other}`
}
