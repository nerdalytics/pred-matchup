// Recover explicit section names and keep alternative game modes separate.
const gear =
  /^(?:Support Crest Gold|Rebirth|Refillable Potion|Sceptre|Bonesaw|Tainted Sceptre|Rogue|Hallowed Braid\/Requiem|Wellspring|Fenix|Wardens Crest|Sentry|Consort\/Guardian\/Keeper\/Warden Crest|Breach|Leviathan)$/i
const system =
  /^(?:Critical Strike Damage|Death Timers|Passive Gold Income|All Towers and Inhibitors|Orb Prime Buff|Recall|Shaper|Air Control|(?:Cyan|Gold|Red and Blue|Cyan and Gold|River|Enhanced River) Buffs?|(?:Pink|Orange) Jungle Bug|General Comeback XP|Gold Drip|Hunt|Kill XP|Kill Comeback XP|Basic Attack Combat Penalty|Seedling|Primal Fangtooth|Mini Orb|Multi-kill Timer|Recall Speed|Ward Destruction|Vision|Kill Gold|Tower Plating|Core|Passive Gold|Basic Attack Penalty|Basic Attack Range|Speed Buffs|Wards|Gateways|Tower Fortifications|Enhanced Recall|Experience Share|Kill Experience|Cleanse CC Immunity Window|Hunt\/Wild Hunt)$/i
const camp = /^(Black|Brown|White|Grey)(?: Camp)?(?: - | )?(Large|Medium|Small)? \(([2345])\)$/i

function topic(header, parent, group) {
  if (group === 'Equipment' && gear.test(header)) return header
  if (
    group === 'Eternal' &&
    /^[a-z][a-z' -]{2,36}$/i.test(header) &&
    !/^(?:Eternals?|Major Blessing|Minor Blessings?|General|Overview|Eternals Balance)$/i.test(header)
  )
    return header
  if (group !== 'Systems' && group !== 'Other') return ''
  const match = camp.exec(header)
  if (match) return `${match[1]} Camp (${match[3]})${match[2] ? ` · ${match[2]}` : ''}`
  if (/^(?:Large|Medium|Small|General)$/i.test(header) && camp.test(parent)) return `${parent} · ${header}`
  if (group !== 'Systems') return ''
  if (/^(?:Melee|Ranged|Siege|Super)$/i.test(header) && /Minions/i.test(parent)) return `${header} Minion`
  if (/^(?:Melee|Ranged|Siege|Super|Seedling) Minions?$/i.test(header)) return header.replace(/s$/i, '')
  if (/^(?:Inner|Outer) Towers?(?: \(Tier [12]\))?$/i.test(header)) return `${header.split(' ')[0]} Tower`
  return system.test(header) ? header : ''
}

export function fillHeaders(lines, rows) {
  const ancestry = []
  let cursor = 0,
    header = '',
    parent = '',
    mode = ''
  for (const [line, raw] of lines.entries()) {
    if (/^【\d+†Image:/.test(raw)) {
      header = ''
      parent = ''
      ancestry.length = 0
    }
    const match = /^(#{2,5})\s+(.+)$/.exec(raw)
    const plain = /^\s*(?:>|-)?\s*([\p{L}][\p{L}'’ &()0-9/-]{1,54}):\s*$/u.exec(raw)
    if (match || plain) {
      const depth = match?.[1].length
      header = (match?.[2] ?? plain[1])
        .replace(/:\s*$/, '')
        .replace(/^\[Reworked\]\s*/i, '')
        .replaceAll('’', "'")
        .trim()
      if (depth === 3 && header === 'ARAM Heroes') mode = 'ARAM'
      if (depth === 2) {
        const name = /^(?:Labs: )?(ARAM(?: & Brawl)?|Brawl|Crucible|Nitro|Overclocked|Daybreak)\b/i.exec(
          header,
        )?.[1]
        if (name) mode = name
        else if (
          !/^(?:Stats|Kill Gold|Kill XP|Out of Combat Movespeed|Death Timers|Structures|Minions|Jungle)$/i.test(
            header,
          )
        )
          mode = ''
      }
      if (depth) {
        ancestry.length = depth
        parent = ancestry[depth - 1] ?? ''
        ancestry[depth] = header
      } else parent = ancestry.at(-1) ?? ''
    }
    while (cursor < rows.length && rows[cursor][0] === line) {
      const row = rows[cursor++]
      if (mode && row[2] && row[5]) {
        row[2] = `${mode} · ${row[2]}`
        continue
      }
      if (row[2] || !row[5] || !row[6]) continue
      const title = topic(header, parent, row[1])
      if (!title) continue
      row[2] = mode ? `${mode} · ${title}` : title
      if (row[1] === 'Other') row[1] = 'Systems'
    }
  }
  return rows
}
