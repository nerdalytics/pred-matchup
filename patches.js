import {watchForUpdates} from './update.js'
import './choice-sheet.js'
import {choiceButton,names as namedOptions} from './choices.js'
import { buildIndex } from './scripts/patch-index.mjs'
import { esc } from './ui.js'
import { icon } from './icons.js'

const byId = (id) => document.getElementById(id)
const query = byId('query')
const filter = byId('archive-filter')
const results = byId('results')
const more = byId('more')
const tabs = document.querySelectorAll('[data-view]')
const count = (n) => n.toLocaleString('en-US')
const fold = (s) =>
  String(s)
    .toLowerCase()
    .replaceAll('’', "'")
    .replaceAll('-', ' ')
    .replace(/\bv(?=\d+\.)/g, '')
const slug = (a) => a.url.split('/').pop()
const source = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`
const version = (a) => (a.version ? `v${a.version}` : a.title)
const card = (label, title, body, alert = false) => `<article class="panel">
  <small class="${alert ? 'alert' : ''}">${esc(label)}</small><h3>${esc(title)}</h3>${body}</article>`

function articleCard(a) {
  const reviewed = (a.reviewedBlocks ?? []).map(([line, , section]) =>
    `<p>Reviewed for simulation · Extract L${line} · ${esc(section)}</p>`).join('')
  const missing = a.gaps.length
  const gapList = missing
    ? `<details><summary>${missing} unreadable ${missing === 1 ? 'block' : 'blocks'}</summary>
    ${a.gaps.map(([line, kind]) => `<p>Extract L${line} · ${esc(kind)}</p>`).join('')}</details>`
    : ''
  const numbers = a.rows.length
    ? `<button data-numbers="${esc(slug(a))}">${count(a.rows.length)} candidates →</button>`
    : ''
  return card(
    [a.kind, a.date].filter(Boolean).join(' · '),
    a.title,
    `<p>${esc(a.scope)}</p>
    ${a.heroCount ? `<button data-changes="${esc(slug(a))}">${count(a.heroCount)} hero records →</button>` : '<p>No hero records</p>'}${gapList}${reviewed}
    <div class="resources">${source(a.url, 'Original article')}${numbers}</div>`,
  )
}

function numberCard({ article: a, row: [line, group, subject, stat, tokens, from, to, image] }) {
  const caption = image
    ? `<details><summary>Image heading · ${image}</summary><p>${esc(a.images[image - 1])}</p></details>`
    : ''
  const target = from && to ? `${a.url}#:~:text=${encodeURIComponent(`from ${from} to ${to}`)}` : a.url
  const pair = from && to ? `<div class="values"><div><b>${esc(from)} → ${esc(to)}</b></div></div>` : ''
  return card(
    `${group} · Extract L${line}`,
    [subject, stat].filter(Boolean).join(' · ') || 'Unlabelled number',
    `${pair}<p>Numbers found · ${esc(tokens)}</p>${caption}<div class="resources">${source(target, version(a))} 
      <p>${esc(a.kind)} · ${a.kind === 'parody' ? 'April Fools fiction' : 'Machine-extracted candidate'}</p></div>`,
  )
}

function ranked(value, ranks) {
  return String(value ?? 'Unspecified')
    .split('/')
    .map((part, i) => (ranks.includes(i + 1) ? `<mark>${esc(part)}</mark>` : esc(part)))
    .join('/')
}

function issueCard(issue, names, abilities) {
  const { hero, stat, slot, version, previousVersion, previousAfter, after, before, reason, ranks } = issue
  const nonHero = hero.startsWith('@')
  const name = nonHero ? slot : (names.get(hero) ?? hero)
  const skill = abilities[hero]?.[slot]?.name
  const context = nonHero ? hero.slice(1) : skill ? `${slot} · Current ability · ${skill}` : slot
  const compareEnd = version === previousVersion || before == null
  const rankText = ranks.length ? ` · Rank${ranks.length > 1 ? 's' : ''} ${ranks.join(', ')}` : ''
  const value = (url, id, label, v) => {
    const mirror = !url.startsWith('https://www.predecessorgame.com/')
    return `<div>${source(url, `v${id}${mirror ? ' · Community' : ''}`)}<span>${label}</span><b>${ranked(v, ranks)}</b></div>`
  }
  return card(
    reason + rankText,
    `${name} · ${stat}`,
    `<p>${esc(context)}${nonHero ? ' · Machine-extracted candidate' : ''}</p>
    <div class="values">${value(issue.previousUrl, previousVersion, issue.withinRow ? 'Starting value' : 'Result', previousAfter)}
    ${value(issue.url, version, compareEnd ? 'Result' : 'Starting value', compareEnd ? after : before)}</div>
    ${!compareEnd ? `<p>New result · ${esc(after ?? 'Unspecified')}</p>` : ''}`,
    true,
  )
}

function heroCard(row, names, abilities) {
  const skill = abilities[row.hero]?.[row.slot]?.name
  const label = skill ? `${row.slot} · Current ability · ${skill}` : 'Base stats'
  const start = row.before == null ? '' : `${esc(row.before)} → `
  const community = row.confidence === 'community'
  return card(
    label,
    `${names.get(row.hero) ?? row.hero} · ${row.stat}`,
    `<div class="values"><div><b>${start}${esc(row.after ?? 'Removed')}</b></div></div>
    ${row.note ? `<p>${esc(row.note)}</p>` : ''}
    <div class="resources">${source(row.url, `Omeda · v${row.version}`)}
    ${community ? source(row.evidenceUrl, 'Value from Wiki.gg') : ''}</div>`,
    community,
  )
}

function explorer({ articles, changes, issues, totals }, names, abilities) {
  const order = new Intl.Collator('en', { numeric: true })
  const byUrl = new Map(articles.map((a) => [a.url, a]))
  const options = {
    articles: {
      hint: `${count(totals.gaps)} unreadable blocks still need review. ${count(totals.reviewedBlocks)} have been reviewed for simulation. Article counts include embedded hotfixes where recorded.`,
      placeholder: 'Title, date or patch number',
      all: 'All articles',
      format: articleCard,
      rows: articles.map((a) => ({
        data: a,
        category: a.kind,
        tags: a.gaps.length ? ['Unreadable blocks'] : [],
        text: fold(
          [
            a.title,
            a.version,
            a.date,
            a.kind,
            a.scope,
            ...(a.reviewedBlocks ?? []).map(([line, kind, section]) => `Reviewed L${line} ${kind} ${section}`),
            ...a.gaps.map(([line, kind]) => `L${line} ${kind}`),
          ].join(' '),
        ),
      })),
    },
    changes: {
      hint: 'Search by hero, ability, stat or patch. For community records, the value comes from Wiki.gg and the Omeda link opens the parent article. Abilities can change names over time.',
      placeholder: 'Try Muriel 0.4.4 or Murdock BAT',
      all: 'All hero changes',
      format: (row) => heroCard(row, names, abilities),
      rows: changes
        .sort((a, b) => order.compare(b.version, a.version))
        .map((row) => ({
          data: { ...row, article: byUrl.get(row.url) },
          category: row.slot === 'general' ? 'Base stats' : row.slot,
          tags: [row.confidence === 'community' ? 'Community' : 'Omeda'],
          text: fold(
            [
              row.version,
              row.hero,
              names.get(row.hero),
              row.slot,
              abilities[row.hero]?.[row.slot]?.name,
              row.stat,
              row.before,
              row.after,
              /\b(?:bat|bas(?:e|ic) attack timer?)\b/i.test(row.stat)
                ? 'bat basic attack timer base attack timer'
                : '',
            ].join(' '),
          ),
        })),
    },
    numbers: {
      hint: `Machine-extracted numeric candidates include dates, prices and other mentions. ${count(totals.pairs)} show a possible change. Line numbers refer to the text extract. Check the original article before using a value.`,
      placeholder: 'Ability, item, stat or number',
      all: 'All sections',
      format: numberCard,
      rows: articles.flatMap((article) =>
        article.rows.map((row) => ({
          data: { article, row },
          category: row[1],
          tags:
            row[5] && row[6]
              ? [
                  'Before and after',
                  ...(row[7] ? ['Image heading'] : []),
                  ...(!row[2] || !row[3] ? ['Missing subject or stat'] : []),
                ]
              : ['Numbers only'],
          text: fold(`${article.title} ${article.version ?? ''} L${row.join(' ')}`),
        })),
      ),
    },
    issues: {
      hint: 'These changes need review. Compare each earlier result with the next starting value or a conflicting result. Highlighted ranks differ. A missing change or a rework can explain a flag.',
      placeholder: 'Hero, item, stat or version',
      all: 'All reasons',
      format: (issue) => issueCard(issue, names, abilities),
      rows: issues.map((i) => ({
        data: i,
        category: i.reason,
        tags: [i.hero.startsWith('@') ? i.hero.slice(1) : 'Hero'],
        text: fold(
          [
            i.hero,
            names.get(i.hero),
            i.slot,
            abilities[i.hero]?.[i.slot]?.name,
            i.previousSlot,
            i.stat,
            i.previousStat,
            i.reason,
            i.previousVersion,
            i.version,
            i.previousAfter,
            i.before,
            i.after,
          ].join(' '),
        ),
      })),
    },
  }
  const params = new URLSearchParams(location.search)
  let hero = params.get('hero')
  let article = articles.find((a) => slug(a) === params.get('article'))
  let view, shown, matches
  const pageSize = 24
  function page(append = false) {
    const group = options[view]
    const cards = matches.slice(shown, shown + pageSize)
    if (!append) results.replaceChildren()
    const previous = results.lastElementChild
    results.insertAdjacentHTML('beforeend', cards.map((r) => group.format(r.data)).join(''))
    shown += cards.length
    more.hidden = shown >= matches.length
    const context = hero ? (names.get(hero) ?? hero) : article?.title
    const summary = shown
      ? `Showing ${count(shown)} of ${count(matches.length)}`
      : 'No matches. Try another term or clear the filters.'
    byId('summary').textContent = [context, summary].filter(Boolean).join(' · ')
    if (previous) previous.nextElementSibling?.querySelector('a')?.focus()
  }
  function search() {
    const terms = fold(query.value).split(/\s+/).filter(Boolean)
    const category = byId('filter').value
    matches = options[view].rows.filter(
      (r) =>
        (!article || r.data.article === article) &&
        (!hero || r.data.hero === hero) &&
        (!category || category === r.category || r.tags.includes(category)) &&
        terms.every((term) => r.text.includes(term)),
    )
    shown = 0
    page()
  }
  function select(key) {
    view = key
    const group = options[key]
    for (const tab of tabs) {
      tab.setAttribute('aria-pressed', String(tab.dataset.view === view))
      tab.querySelector('strong').textContent = count(options[tab.dataset.view].rows.length)
    }
    byId('guide').textContent = group.hint
    query.placeholder = group.placeholder
    query.value = ''
    const labels = new Set(group.rows.flatMap((r) => [r.category, ...r.tags]))
    filter.innerHTML = choiceButton('Filter results','id="filter"',{'':group.all,...namedOptions([...labels].sort())},'')
    search()
  }
  function reset(key) {
    article = null
    hero = null
    select(key)
  }
  for (const tab of tabs) tab.onclick = () => reset(tab.dataset.view)
  byId('clear').onclick = () => reset(view)
  results.onclick = (event) => {
    const button = event.target.closest('[data-numbers],[data-changes]')
    if (!button) return
    const target = button.dataset.changes ? 'changes' : 'numbers'
    article = articles.find((a) => slug(a) === button.dataset[target])
    select(target)
    const active = document.querySelector(`[data-view="${target}"]`)
    active.focus()
    active.scrollIntoView({ block: 'start' })
  }
  query.oninput = search
  filter.onchange = search
  more.onclick = () => page(true)
  if (hero) article = null
  select(hero ? 'issues' : params.get('view') === 'changes' ? 'changes' : article ? 'numbers' : 'articles')
  byId('archive').hidden = false
  byId('coverage').textContent =
    `${count(totals.heroRecords)} hero records across ${totals.versions} versions · ${count(totals.community)} from community sources`
}

async function start() {
  document.querySelector('.search span').innerHTML = icon('search')
  const [heroes, abilities, ...data] = await Promise.all(
    ['heroes', 'abilities', 'archive', 'evidence', 'history-legacy', 'patch-history'].map(async (name) => {
      const response = await fetch(`./data/${name}.json`)
      if (!response.ok) throw new Error(`Could not load ${name}`)
      return response.json()
    }),
  )
  explorer(buildIndex(...data), new Map(heroes.map((h) => [h.id, h.name])), abilities)
}

start().catch((error) => {
  console.error(error)
  byId('coverage').innerHTML = 'The archive could not load. <a href="./patches.html">Try again</a>'
})

watchForUpdates(()=>!document.querySelector('dialog[open],input:focus') && !byId('query').value)
