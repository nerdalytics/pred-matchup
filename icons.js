const paths = {
  clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/>',
  bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1z"/>',
  stacks: '<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  growth: '<path d="M3 19V9m5 10v-6m5 6V9m5 10V5M3 8l5 3 10-8m-5 0h5v5"/>',
  bolt: '<path d="M14 2 4 14h7l-1 8 10-12h-7z"/>',
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
  label: '<path d="M3 3h8l10 10-8 8L3 11z"/><circle cx="8" cy="8" r="1.25"/>',
  controller: '<path d="M7 5h10c2 0 3 2 3.5 4l1.5 8a2.3 2.3 0 0 1-4 1.8L15 15H9l-3 3.8A2.3 2.3 0 0 1 2 17l1.5-8C4 7 5 5 7 5Z"/><path d="M6 10h4M8 8v4M15 11h.3M17.5 9h.3"/>',
  camera: '<path d="M4 6h4l2-3h4l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="4"/>',
  undo: '<path d="M9 4 3 10l6 6M3 10h12a6 6 0 0 1 0 12h-2"/>',
  filters: '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  reset: '<path d="M3 4v6h6M3.3 10a9 9 0 1 1 1 7"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9.3 9a2.8 2.8 0 1 1 4.5 2.2Q12 12 12 13.8M12 17h.01"/>',
  external: '<path d="M5 19 19 5M6 5h13v13"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  share: '<path d="M12 16V3m-5 5 5-5 5 5M5 11H3v10h18V11h-2"/>',
  check: '<path d="m4 13 5 5L21 6"/>',
  arrow: '<path d="m10 5 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  Draft: '<path d="M3 3l5 1 11 11-4 4L4 8zM21 21l-4-4M13 21l8-8M14 7l3-3 4-1-1 5-3 3M7 14l-2 2 3 3 2-2M3 21l3-3M3 13l8 8"/>',
  'In game': '<path d="M4 20V10h3v10zM11 20V4h3v16zM18 20v-7h3v7z"/>',
  cup: '<path d="M6 3h12v5c0 5-3 8-6 8s-6-3-6-8zM6 5H2q0 8 6 8M18 5h4q0 8-6 8M12 16v5M7 21h10"/>',
  allies: '<path d="m12 2 9 3v6q-1 7-9 11Q4 18 3 11V5zM7 8l5 4 5-4m-5 4v5"/>',
  enemy: '<path d="m2 3 5 4 5-3 5 3 5-4-2 12-4 1-1 5H9l-1-5-4-1zM7 10l3 2m4 0 3-2m-5 7v3"/>',
  spark: '<path d="M10 3c1 6 3 8 9 9-6 1-8 3-9 9-1-6-3-8-9-9 6-1 8-3 9-9zM19 2v6m-3-3h6"/>',
  shop: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M8 5l8 5"/>',
  coin: '<ellipse cx="9" cy="8" rx="7" ry="3"/><path d="M2 8v9c0 3 14 3 14 0V8M2 12c0 3 14 3 14 0m0-3c7 0 7 6 0 6m6-3v5c0 1-2 2-4 2"/>',
  crystal: '<path d="m12 1 8 10-8 12-8-12zM12 1l3 10-3 12-3-12zM4 11h16"/>',
  crest: '<path d="M3 5l5 4 4-6 4 6 5-4-2 12-7 5-7-5zM8 14l4 3 4-3"/>',
  user: '<path d="M3 21a9 8 0 0 1 18 0"/><circle cx="12" cy="7" r="4"/>',
  Offlane: '<path d="M5 20 20 5m-5-2 6 6m-5-5L5 5l5 3m9 0-1 10-3-5M4 16l4 4M2 22l3-3"/><path d="M9 10 5 5l9-1M15 14l3 4 2-9" fill="currentColor"/>',
  Jungle: '<path d="M12 22c1-8-2-15-8-20l3 9-5-3c5 5 6 9 10 14Zm2-1c1-7 4-10 8-13l-2 9-6 4ZM12 8l5-6-3 10z" fill="currentColor" stroke-width=".8"/>',
  Midlane: '<path d="M4 14V4h10M10 20h10V10"/><path d="M3 20 18 5l4-3-2 5L5 22z" fill="currentColor" stroke-width="1"/>',
  Carry: '<path d="M3 5q16-2 16 16L8 16zM2 22 21 3m-6 1 7-2-2 7M3 18l3 3"/>',
  Support: '<path d="m12 4 4 6-4 10-4-10zM8 10 1 6l3 7 6 3m6-6 7-4-3 7-6 3M12 20v2"/><path d="m12 7 2 3-2 5-2-5z" fill="currentColor" stroke="none"/>'
}

export function icon(name, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] ?? ''}</svg>`
}

const categoryMarks = {
  all: 'grid', stacks: 'stacks', item: 'shop', crest: 'crest', hero: 'user', ability: 'bolt',
  augment: 'spark', eternal: 'crystal', minor: 'sun', growth: 'growth', charges: 'bolt', combat: 'clock',
}

export function categoryIcon(kind, size = 18) {
  return icon(categoryMarks[kind] ?? 'grid', size)
}
