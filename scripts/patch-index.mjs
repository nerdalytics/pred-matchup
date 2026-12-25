import { discontinuities } from './continuity.mjs'

const subjects = new Set(['Equipment', 'Eternal', 'Systems', 'Augment'])
export function buildIndex(archive, evidence, ...histories) {
  const versions = Object.assign({}, ...histories.map((h) => h.patches))
  const changes = []
  const totals = {
    articles: archive.length,
    versions: Object.keys(versions).length,
    heroRecords: 0,
    community: 0,
    observations: 0,
    pairs: 0,
    gaps: 0,
    issues: 0,
  }
  for (const history of histories) {
    for (const [hero, entries] of Object.entries(history.heroes)) {
      for (const row of entries) {
        totals.heroRecords++
        const community = row.confidence === 'community'
        if (community) totals.community++
        // Associate a mirror with its parent release while preserving the mirror as evidence.
        const url = (!community && row.source) || versions[row.version].url
        changes.push({ ...row, hero, url, evidenceUrl: row.source ?? url })
      }
    }
  }
  const records = Map.groupBy(changes, (c) => c.url)
  const other = { heroes: {} }
  const articles = archive.map((article) => {
    const { rows, gaps, images = [] } = evidence[article.url.split('/').pop()]
    totals.observations += rows.length
    totals.gaps += gaps.length
    for (const [line, group, subject, stat, , before, after] of rows) {
      if (!before || !after) continue
      totals.pairs++
      if (
        !article.version ||
        !subjects.has(group) ||
        !subject ||
        !stat ||
        !['patch', 'balance', 'hotfix', 'technical'].includes(article.kind)
      )
        continue
      other.heroes[`@${group}`] ??= []
      const entries = other.heroes[`@${group}`]
      entries.push({
        slot: subject,
        stat,
        version: article.version,
        before,
        after,
        source: article.url,
        line,
      })
    }
    return { ...article, rows, gaps, images, heroCount: records.get(article.url)?.length ?? 0 }
  })
  const issues = discontinuities(...histories, other).map((issue) => ({
    ...issue,
    url: issue.source ?? versions[issue.version].url,
    previousUrl: issue.previousSource ?? versions[issue.previousVersion].url,
  }))
  totals.issues = issues.length
  return { articles, issues, totals, changes }
}
