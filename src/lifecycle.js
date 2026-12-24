/**
 * The lifecycle contract. Every command in this plugin leaves the same kind of trail, and this
 * module is the one place that says what that trail may look like.
 *
 * Two axes were mixed in the code before this file existed: `kind` (how the command talks to the
 * session) and the journal `state` (what the last record says happened). That mixing is why a
 * failed isolated run could stay `running` forever, and why `/sonata-status` and `/sonata-cancel`
 * each re-derived "is this alive?" from string literals. The contract separates them:
 *
 *   family  — how the work is executed and who owns it (protocol / inline / isolated / sync)
 *   state   — the last durable thing the plugin knows about that run (installed / submitted /
 *             running / finished / failed / done)
 *
 * A family has a fixed sequence. A record only ever holds a state from its own family, and the
 * only multi-state family is `isolated` (`running → finished | failed`). Everything else is a
 * single record that says where the run stands, not a step in a chain.
 *
 * The narrative version, with the rules and the per-command table, is
 * `docs/command-lifecycle.md`. If you change a state here, change that file in the same commit.
 */

export const STATE = Object.freeze({
  /** A protocol is live in this session; its work is the session's own turn. */
  INSTALLED: 'installed',
  /** A task was queued to the current agent; the plugin no longer sees when it ends. */
  SUBMITTED: 'submitted',
  /** A plugin-spawned child is working; the single-flight slot holds its abort handle. */
  RUNNING: 'running',
  /** The child returned a report and it was delivered. */
  FINISHED: 'finished',
  /** The child or the run failed before a report existed. Not the same as "interrupted". */
  FAILED: 'failed',
  /** A synchronous plugin-side operation (today: the caption gate) reached a verdict. */
  DONE: 'done',
})

export const FAMILY = Object.freeze({
  /** kind: 'inject' — the session's model carries the protocol. */
  PROTOCOL: 'protocol',
  /** kind: 'task' without `sub` — the session's model carries the task. */
  INLINE: 'inline',
  /** kind: 'task' with `sub` or alwaysIsolated — a plugin-spawned child does the work. */
  ISOLATED: 'isolated',
  /** kind: 'local' — the handler answers synchronously and leaves no run behind. */
  SYNC: 'sync',
})

/**
 * The whole contract as data. `initial` is the state the first record of a run in this family
 * carries; `next` is the only forward movement allowed; `terminal` says that nothing follows.
 */
export const LIFECYCLES = Object.freeze({
  [FAMILY.PROTOCOL]: Object.freeze({
    kind: 'inject',
    initial: STATE.INSTALLED,
    states: Object.freeze([STATE.INSTALLED]),
    next: Object.freeze({}),
    terminal: Object.freeze([]),
    cancellable: false,
  }),
  [FAMILY.INLINE]: Object.freeze({
    kind: 'task',
    initial: STATE.SUBMITTED,
    states: Object.freeze([STATE.SUBMITTED]),
    next: Object.freeze({}),
    terminal: Object.freeze([]),
    cancellable: false,
  }),
  [FAMILY.ISOLATED]: Object.freeze({
    kind: 'task',
    initial: STATE.RUNNING,
    states: Object.freeze([STATE.RUNNING, STATE.FINISHED, STATE.FAILED]),
    next: Object.freeze({
      [STATE.RUNNING]: Object.freeze([STATE.FINISHED, STATE.FAILED]),
    }),
    terminal: Object.freeze([STATE.FINISHED, STATE.FAILED]),
    cancellable: true,
  }),
  [FAMILY.SYNC]: Object.freeze({
    kind: 'local',
    initial: null,
    states: Object.freeze([]),
    next: Object.freeze({}),
    terminal: Object.freeze([]),
    cancellable: false,
  }),
})

/**
 * Which lifecycle a command spec runs in.
 *
 * The answer is not always the spec's `kind` alone: a `task` command runs inline by default and
 * isolated when the person adds `sub` (or when the command is always isolated, like `/sonata-ask`).
 * So the family is decided from the spec and the parsed flags, in one function, for every caller.
 */
export function familyOf(spec, { sub = false } = {}) {
  if (spec?.kind === 'local') return FAMILY.SYNC
  if (spec?.kind === 'inject') return FAMILY.PROTOCOL
  return spec?.alwaysIsolated || sub ? FAMILY.ISOLATED : FAMILY.INLINE
}

/** Whether `to` may follow `from` inside `family`; `from` null means "the first record". */
export function canTransition(family, from, to) {
  const lifecycle = LIFECYCLES[family]
  if (!lifecycle) return false
  if (!lifecycle.states.includes(to)) return false
  if (from === null || from === undefined) return to === lifecycle.initial
  return (lifecycle.next[from] ?? []).includes(to)
}

/** A state after which nothing in this family can follow. */
export function isTerminal(state) {
  return Object.values(LIFECYCLES).some((lifecycle) => lifecycle.terminal.includes(state))
}

/**
 * What the person's last run is doing, as one word for `/sonata-status`.
 *
 * `'none'` — no record at all. `'running'` is deliberately absent: it is only reported from the
 * live single-flight slot, so a `running` record with no slot is `'interrupted'` (the process
 * restarted or the run died) rather than a run still in flight.
 */
export function statusOf(record) {
  if (!record || typeof record !== 'object') return 'none'
  switch (record.state) {
    case STATE.INSTALLED:
      return 'installed'
    case STATE.SUBMITTED:
      return 'submitted'
    case STATE.RUNNING:
      return 'interrupted'
    case STATE.FAILED:
      return 'failed'
    case STATE.DONE:
      return 'done'
    case STATE.FINISHED:
      return 'finished'
    default:
      return 'unknown'
  }
}

/**
 * What `/sonata-cancel` can honestly do about the current state.
 *
 * `'abort'` — a live isolated run owns an abort handle in the slot. `'injected'` — a protocol is in
 * the session and only the person can interrupt that turn. `'stale'` — a record that says a run
 * is in flight, with no slot behind it. `'none'` — there is nothing to stop.
 */
export function cancelAction({ hasSlot, record }) {
  if (hasSlot) return 'abort'
  const state = record?.state
  if (state === STATE.INSTALLED) return 'injected'
  if (state === STATE.SUBMITTED || state === STATE.RUNNING) return 'stale'
  return 'none'
}

/** The record written when an isolated run ends without a report. */
export function failureRecord({ command, scope, mode, detail, at = new Date().toISOString() }) {
  return {
    state: STATE.FAILED,
    command,
    scope,
    mode,
    result: detail,
    at,
  }
}