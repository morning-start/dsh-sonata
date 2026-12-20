import { listLedgers } from './caption.js'
import { userMessage } from './delivery.js'

/**
 * The ledger is the plan; the todo list is its projection for this round.
 *
 * Why a projection instead of a second list: a caption run edits one plan in place across many
 * turns, and a `todo_write` list that nobody re-derives drifts on the second iteration — the model
 * keeps the shape it wrote in round 1 while the ledger has moved on. So the plugin reads the plan
 * each round and pushes the list that *is* the ledger, which is also what makes the goal and the
 * list agree: the goal counts rounds, the plan counts items, and both come from the same file.
 */

/** The plan line without its `| deps:` / `| owner:` plumbing. */
function bareText(text) {
  return String(text).replace(/\s*\|\s*(?:deps|owner)\s*:[^|]*/gi, '').trim()
}

/** One plan item as a todo entry; `blocked` stays pending and says so in its own words. */
function toTodo(item) {
  const notes = []
  if (item.status === 'blocked') notes.push('blocked')
  if (item.deps.length) notes.push(`after ${item.deps.join(',')}`)
  if (item.owner) notes.push(`owner ${item.owner}`)
  const note = notes.length ? ` (${notes.join('; ')})` : ''
  return {
    content: `${item.number}. ${bareText(item.text)}${note}`.slice(0, 200),
    status: item.status === 'done' ? 'completed' : 'pending',
  }
}

/**
 * The whole list `todo_write` should hold right now.
 *
 * Dropped items are omitted rather than marked complete: "dropped" is a decision, not progress, and
 * a completed row nobody did is the kind of small lie a status list must not tell.
 */
export function todosFromPlan(ledger) {
  const items = ledger?.plan?.items ?? []
  return items.filter((item) => item.status !== 'dropped').map(toTodo)
}

/** A stable identity for one state of the list; the sync pushes only when this changes. */
export function todosDigest(todos) {
  if (!Array.isArray(todos)) return ''
  return todos.map((todo) => `${todo.status}:${todo.content}`).join('\n')
}

/**
 * The plan's state, including who owns what: a dispatch changes the picture without changing a
 * tick, and a resumed run that cannot see "item 3 is out with a child" re-dispatches it.
 */
export function planDigest(ledger) {
  const items = ledger?.plan?.items ?? []
  if (!items.length) return ''
  return items.map((item) => `${item.number}:${item.status}:${item.owner || '-'}`).join('|')
}

/** What changed between two plan digests (`number:status:owner` rows), in the words of the items. */
function describeChange(before, after) {
  if (!before) return 'this is the first list derived from the ledger'
  const was = new Map(before.split('|').map((row) => [row.split(':')[0], row.split(':')[1]]))
  const lines = []
  for (const row of after.split('|')) {
    const [number, status] = row.split(':')
    const previous = was.get(number)
    if (previous === undefined) lines.push(`item ${number} is new (${status})`)
    else if (previous !== status) lines.push(`item ${number}: ${previous} → ${status}`)
  }
  return lines.length ? lines.join('; ') : 'no item changed status'
}

/** The goal line: the round is the goal's, the progress is the plan's. */
function goalLine(goal, t) {
  if (!goal) return t('sync.goalNone')
  return t('sync.goal')
    .replace('{phase}', goal.phase)
    .replace('{round}', String(goal.roundsStarted ?? 0))
    .replace('{max}', String(goal.maxGoalRounds ?? '?'))
}

/**
 * The message pushed into the round.
 *
 * Deliberately not a nudge ("remember to update the list"): it carries the list itself, so applying
 * it is one call with no derivation left to get wrong, and it says what changed so the round starts
 * from the delta instead of re-reading the ledger head.
 */
export function roundMessage({ ledger, goal, before, lastTodo, t }) {
  const plan = ledger.plan ?? { total: 0, done: 0, open: 0, ready: 0, inFlight: 0, blocked: 0 }
  const todos = todosFromPlan(ledger)
  const current = todosDigest(todos)
  const planNow = planDigest(ledger)
  const head = [
    '<system-reminder>',
    t('sync.head'),
    '',
    `${goalLine(goal, t)} · ${ledger.slug} · ${ledger.path}`,
    t('sync.plan')
      .replace('{done}', String(plan.done))
      .replace('{total}', String(plan.total))
      .replace('{ready}', String(plan.ready))
      .replace('{inflight}', String(plan.inFlight))
      .replace('{blocked}', String(plan.blocked)),
    '',
    t('sync.changed').replace('{change}', describeChange(before, planNow)),
  ]
  if (lastTodo && lastTodo !== current) {
    head.push('', t('sync.stale'))
  } else if (lastTodo && lastTodo === current) {
    head.push('', t('sync.inSync'))
  }
  return [
    ...head,
    '',
    '```json',
    JSON.stringify({ todos }, null, 2),
    '```',
    '</system-reminder>',
  ].join('\n')
}

/** One sync per agent; a second `/sonata-caption` in the same session reuses this state. */
const STATE = new WeakMap()

/**
 * Close the goal when the run's own artifact says the run is over.
 *
 * The model cannot do this in the turn this plugin opened: `update_goal` accepts a direct-human
 * turn or the exact goal round, and a plugin-delivered message carries this plugin's own source, so
 * neither applies on the first turn. Leaving it to a later round would keep an armed goal resuming
 * the session after the work is done — the exact failure the protocol warns about. So the plugin
 * does what the human-facing `/goal` command does: it calls the service. `## Close` in the ledger is
 * the evidence, and a goal that is already complete is left alone.
 */
export function closeGoalIfClosed({ agent, goals, ledger, state }) {
  if (!ledger?.closed || !ledger.slug) return false
  if (state.closedFor === ledger.slug) return false
  // Only the run this session has been following: an older closed ledger in the same directory must
  // not close a goal that was opened for a newer one.
  if (state.slug !== ledger.slug) return false
  const goal = goals?.get?.(agent)
  if (!goal || goal.phase === 'complete') {
    state.closedFor = ledger.slug
    return false
  }
  if (typeof goals.complete !== 'function') return false
  try {
    goals.complete(agent, { id: goal.id, revision: goal.revision })
    state.closedFor = ledger.slug
    return true
  } catch {
    // A stale revision or a goal mutated under us: the next step reads again and retries.
    return false
  }
}

/**
 * Keep this session's todo list equal to its ledger, once per round.
 *
 * The listener is registered on the agent's own context, so it sees that agent's steps and nothing
 * else, and it goes away with the agent. It runs the rest of the step chain first and only then
 * appends: a message pushed ahead of the step could be dropped by a later reject, and the catalog
 * message the host adds on the same event has to stay where the host put it.
 */
export function ensureCaptionSync(agent, options) {
  const { directory, goals, t } = options
  if (typeof agent?.ctx?.on !== 'function' || !directory) return { installed: false }
  const existing = STATE.get(agent)
  if (existing) return { installed: true, state: existing }

  const state = { digest: '', lastTodo: '', rounds: 0, slug: '', closedFor: '' }
  STATE.set(agent, state)

  agent.ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision?.kind === 'reject') return decision
    try {
      const [ledger] = listLedgers(directory)
      if (!ledger) return decision
      closeGoalIfClosed({ agent, goals, ledger, state })
      const digest = planDigest(ledger)
      // A run that has not written its plan yet has nothing to project, and an unchanged plan is
      // the same list the round already has — repeating it every step is how a reminder gets muted.
      if (!digest || digest === state.digest) return decision
      const text = roundMessage({
        ledger,
        goal: goals?.get?.(agent),
        before: state.digest,
        lastTodo: state.lastTodo,
        t,
      })
      state.digest = digest
      state.slug = ledger.slug
      state.rounds += 1
      return { ...decision, messages: [...decision.messages, userMessage(text)] }
    } catch {
      // A ledger being rewritten mid-read, a host without goals: the step proceeds as it would have.
      return decision
    }
  })

  // What the model actually wrote, so the next round can say "you are already in sync" or name the
  // drift. A failed call is not a list, and must not be remembered as one.
  agent.ctx.on('tools/result', (exec, result) => {
    if (exec?.name !== 'todo_write' || result?.isError) return
    const todos = exec.arguments?.todos
    if (Array.isArray(todos)) state.lastTodo = todosDigest(todos)
  })

  return { installed: true, state }
}

/** Test seam: the tests drive the listener directly instead of standing up a host. */
export const __internals = { describeChange, bareText, goalLine }
