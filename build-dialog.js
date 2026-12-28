import { planningContext, fillBuild, recorded } from './build-context.js'
import { bindPreviewSave } from './saved-view.js'
import { previewSource } from './saved-builds.js'
import { previewPlan, visibleBuild } from './build-view.js'
import { draftKeys, itemKeys } from './planned.js'
import { owner, player } from './match.js'
import { esc } from './ui.js'
import { prune } from './loadout.js'
import { isGoal, shopFor } from './shop.js'

// One dialog owns one worker. Closing the sheet cancels the search and
// invalidates all replies, including those from a previous hero.
export function showPlan(db, m, seat, dialog, open, head, apply, setGoal) {
  const original = owner(m, seat)
  const hero = db.heroes.get(original.hero)
  if (!hero) return
  const order = shopFor(m, 'item', seat).order
  let goal = isGoal(order) ? order : 'fit'
  let worker,
    plan,
    preview,
    context,
    body,
    fresh = false,
    replan = false
  const stop = () => {
    worker?.terminate()
    worker = null
  }
  const controller = new AbortController()
  const finish = () => {
    stop()
    controller.abort()
  }
  const paint = () => {
    // A worker can finish while the choice sheet is still open. Keep its
    // originating button connected so the pending choice can still fire.
    const field = body.querySelector('[data-plan-profile]')
    body.innerHTML = previewPlan(db, context, plan, original, fresh, goal, preview)
    const source = previewSource(db, context, original, visibleBuild(plan, preview), fresh, goal)
    bindPreviewSave(body, db, source)
    if (field) body.querySelector('[data-plan-profile]').replaceWith(field)
  }
  const failed = () => {
    stop()
    if (plan) {
      paint()
      body.querySelector('[data-plan-action="search"]')?.remove()
    }
    const status = body.querySelector('[data-plan-progress]') ?? body
    status.textContent = plan
      ? 'Simulation unavailable. You can still use the first build.'
      : 'Could not prepare this build. Close and try again.'
  }
  function start() {
    stop()
    plan = null
    preview = null
    context = planningContext(db, m, seat)
    const p = context.match.players[context.seat]
    if (fresh) {
      const empty = player(p.hero)
      for (const field of ['eternal', 'minors', 'augment', 'crest', 'items']) p[field] = empty[field]
      prune(db, p)
    }
    const role = context.seat === 0 ? context.match.role : p.role
    const heading = `${hero.name} · ${seat === 'trial' ? 'Test build' : seat >= 5 ? 'Enemy' : seat ? 'Ally' : 'You'}`
    open(
      `${head(heading)}<div class="plan-sheet"><p class="plan-loading" role="status">Finding a build${role ? ` for ${esc(role)}` : ''}…</p></div>`,
      true,
    )
    body = dialog.querySelector('.plan-sheet')
    try {
      const current = new Worker(new URL('./build-worker.js', import.meta.url), { type: 'module' })
      worker = current
      current.onerror = () => {
        if (current === worker) failed()
      }
      current.onmessage = ({ data }) => {
        if (current !== worker || !dialog.open) return
        if (data.failed) return failed()
        if (data.plan) {
          plan = data.plan
          paint()
          if (plan.search) stop()
        } else {
          const meter = body.querySelector('progress')
          if (meter) meter.value = data.progress
        }
      }
      current.postMessage({
        db,
        ...context,
        goal,
        // Replanning clears suggestions, but any matching counters still apply.
        reference: fresh ? original : { hero: original.hero, conditions: original.conditions },
        keep: !fresh && !replan && original.planned ? original : null,
      })
    } catch {
      failed()
    }
  }
  dialog.addEventListener('close', finish, { once: true, signal: controller.signal })
  dialog.addEventListener(
    'change',
    ({ target }) => {
      if (!target.matches('[data-plan-profile]')) return
      const value = target.value
      if (value === goal || (value !== 'fit' && !isGoal(value))) return
      goal = value
      setGoal(goal)
      replan = true
      start()
    },
    { signal: controller.signal },
  )
  dialog.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest('button')
      if (!button || !plan) return
      const { planAction, apply: mode } = button.dataset
      if (plan.search && (button.dataset.preview != null || planAction === 'best')) {
        const row = plan.search.comparisons[Number(button.dataset.preview)]
        preview = row?.recommended ? null : row
        paint()
        body.querySelector('.plan-showing').focus()
        return
      }
      if (planAction === 'replan') {
        replan = true
        return start()
      }
      if (planAction === 'fresh') {
        fresh = !fresh
        return start()
      }
      if (planAction === 'search' && worker) {
        button.disabled = true
        button.textContent = 'Testing builds…'
        body.querySelector('.save-preview').hidden = true
        for (const action of body.querySelectorAll('[data-apply]')) action.disabled = true
        body.querySelector('[data-plan-progress]').innerHTML =
          '<progress aria-label="Comparing builds" max="100" value="0"></progress><button data-plan-action="stop">Stop</button>'
        worker.postMessage({ search: true })
        return
      }
      if (planAction === 'stop') {
        stop()
        paint()
        body.querySelector('[data-plan-action="search"]').remove()
        body.querySelector('[data-plan-progress]').textContent = 'Stopped. Showing the starting build.'
        return
      }
      if (!mode || fresh) return
      const scopes = { draft: draftKeys, items: itemKeys, all: undefined }
      let next
      if (mode === 'record') {
        next = { ...original }
        delete next.planned
      } else if (mode === 'clear') next = recorded(db, original)
      else if (Object.hasOwn(scopes, mode))
        next = fillBuild(db, original, preview?.player ?? plan.player, scopes[mode])
      if (!next) return
      finish()
      apply(next, mode)
    },
    { signal: controller.signal },
  )
  start()
}
