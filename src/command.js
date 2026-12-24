import { resolveScope, scopeHasChanges, scopeInstruction, scopeLabel, selectScope, splitFlags } from './selection.js'
import { failureMessage, reportMessage, userMessage, SOURCE_KIND } from './delivery.js'
import { outputLanguage } from './i18n.js'
import { sessionKey } from './identity.js'
import { mountRoleSkills, roleSkills } from './skills.js'
import { STATE, failureRecord } from './lifecycle.js'
import { join } from 'node:path'

/**
 * System-prompt section that carries an injected run's decision rules.
 *
 * A child agent gets its persona as a system section (see `src/runtime.js`). An injected run
 * used to get the protocol only as a steered user message, which competes with everything else
 * in a long session and can be summarized away by a compaction. The rules that must not drift —
 * when to open a goal, when to split into a wave — go here; the full protocol stays in the
 * message, where it is readable and auditable.
 */
const PROTOCOL_SECTION = 'sonata:protocol'

/** One section per agent; a second run replaces its own instead of stacking a copy. */
const PROTOCOL_DISPOSERS = new WeakMap()

/**
 * One mount per agent: the skills the role currently in play brought with it.
 *
 * A second command in the same session replaces the previous role's set rather than adding to it.
 * That is the whole point of registering at run time instead of at load time: the capability
 * belongs to the role that is running, and stops existing when another role takes over.
 */
const MOUNTS = new WeakMap()

/** Where a role's own skills sit, for the message that has to carry the path instead of mounting. */
const joinSkills = (directory) => (directory ? join(directory, 'skills') : 'skills')

/**
 * The receipt names where the task went and what it will do: the current
 * session or an isolated agent, a plan or an edit. A bare "submitted" leaves the
 * person guessing which of the four happened.
 */
function queuedKey(report, isolated) {
  if (report) return isolated ? 'cmd.queuedPlanSub' : 'cmd.queuedPlan'
  return isolated ? 'cmd.queuedSub' : 'cmd.queued'
}

/**
 * One command, one shell.
 *
 * Every command in this plugin talks to the session the same way: settle the
 * handler at once, then either queue a task for the current agent or run an
 * isolated one and deliver its report. What differs per command is only the
 * spec — read-only or writable, scope or inject, structured output or plain
 * text. Keeping that in one class is what makes the commands behave alike.
 */
export class SessionCommand {
  /**
   * @param {object} spec - the command's declarative shape.
   * @param {object} host - shared services owned by `apply()`.
   */
  constructor(spec, host) {
    this.spec = spec
    this.host = host
  }

  /** Register the command against the host command plane. */
  register(ctx) {
    const { spec, host } = this
    const t = (key) => host.translate(host.localeNow(), key)
    const definition = {
      name: spec.name,
      description: t(spec.descriptionKey),
      handler: (invocation) => this.handle(invocation),
    }
    if (spec.hintKey) definition.input = { hint: t(spec.hintKey) }
    ctx.commands.register(definition)
  }

  /** One entry point for every kind: local, inject, task. */
  handle({ agent, rawInput, signal }) {
    const { host, spec } = this
    const locale = host.localeNow()
    const t = (key) => host.translate(locale, key)

    if (spec.kind === 'local') return spec.run({ agent, rawInput, t, host })
    if (spec.kind === 'inject') return this.inject(agent, rawInput, locale, t)
    return this.task(agent, rawInput, signal, locale, t)
  }

  /**
   * The skills this command's role declares, resolved against its own directory.
   *
   * The declaration is `SURFACE` in `index.js` — one table for the tool mask, the writable paths
   * and the skills, so a role cannot claim in prose what the table does not give it.
   */
  roleSkills() {
    const { spec, host } = this
    const directory = spec.persona?.directory
    if (!directory) return { skills: [], missing: [] }
    const declared = host.surfaceOf?.(spec.name)?.skills ?? []
    return roleSkills(directory, declared)
  }

  /**
   * Turn the session's Agent Teams switch on, through the host service the menu uses.
   *
   * Returns what the receipt should say: `'enabled'` (just switched), `'already'` (was on),
   * `{ failed: reason }` (the host refused, e.g. called from a non-root agent), or `undefined`
   * for a host without the service. Never throws: the caption protocol is already delivered.
   */
  async enableTeam(agent) {
    try {
      if (typeof this.host.enableTeam !== 'function') return undefined
      return await this.host.enableTeam(agent)
    } catch (error) {
      return { failed: error instanceof Error ? error.message : String(error) }
    }
  }

  /**
   * Mount the role's skills on one agent, replacing whatever that agent had mounted.
   *
   * Never throws: a host without `ctx.skills`, a reserved name, a folder that moved — all of them
   * leave a run with fewer skills, not with a failed command. `fallback` says the message has to
   * carry the path instead, which is the only honest carrier left.
   */
  mountSkills(agent) {
    const { skills } = this.roleSkills()
    if (!skills.length) return undefined
    const mount = mountRoleSkills(agent, skills, MOUNTS.get(agent))
    MOUNTS.set(agent, mount)
    return mount
  }

  /** Put text into the session: caption's protocol, pua's flavor. */
  async inject(agent, rawInput, locale, t) {
    const { spec, host } = this
    // Commands that read something before injecting (a ledger, a directory) need
    // the session and the shared services; they get the same context the build
    // step does, so a decision made in validate is the one buildText acts on.
    const context = { agent, host, locale }
    if (spec.validate) {
      const failure = spec.validate(rawInput, t, context)
      if (failure) return { kind: 'error', text: failure }
    }
    if (spec.early) {
      const result = spec.early(rawInput, t, context)
      if (result) return result
    }
    if (typeof agent?.steer !== 'function') return { kind: 'error', text: t('error.noSteer') }

    // A protocol is long; injecting it twice in one session doubles the context
    // and gives the agent two copies to disagree with. Only the task is new.
    const sessionId = sessionKey(agent)
    const previous = sessionId ? await host.journal.read(sessionId).catch(() => undefined) : undefined
    const installed = previous?.command === spec.command && previous?.state === 'installed'

    // Mount before the message goes out: the host republishes its skill catalog at the next
    // step, and a mount that lands after the steer shows up one step later than the task.
    const mount = this.mountSkills(agent)
    let text = spec.buildText({ rawInput, agent, locale, host, installed })
    if (mount?.fallback) {
      text += '\n\n' + t('cmd.skillsFallback').replace('{dir}', joinSkills(spec.persona?.directory))
    }

    // `steer` takes a complete UserMessage, not a partial `{ content, source }`:
    // the host writes the message into a `user/message` session event as-is, and
    // a message without its own `id` and `role` fails session-log validation on
    // the next load. Build it the same way every other delivery does.
    await agent.steer(userMessage(text))

    // The loop's list is derived from the ledger from now on, not from what the model remembers
    // writing in round 1. Installed after the message so the first steered task is already there
    // when the sync fires on a later step.
    const sync = spec.installSync ? this.host.captionSync?.(agent) : undefined

    // Everything below is bookkeeping that the *person* can see fail. A throw after the message
    // was steered settles the command as an error, so the host renders the exception text and the
    // receipt — including the part that says a goal was opened — never appears. Nothing in here is
    // worth losing the delivery over: report a degraded command instead.
    let noteInstalled = false
    let goalOpened = false
    let team
    try {
      noteInstalled = this.installSystemNote(agent, { installed })
      goalOpened = this.armGoal(agent, { rawInput })
      // Only the commands whose spec asks for it (caption) switch the session's Agent Teams
      // mode on. The host exposes that switch as a per-root-session service, so the plugin
      // plays the same part the Web UI toggle does — it does not invent a second switch.
      team = spec.team ? await this.enableTeam(agent) : undefined
    } catch {
      /* the protocol is already in the message; the two carriers are extra */
    }

    if (sessionId) {
      await host.journal
        .write(sessionId, {
          state: STATE.INSTALLED,
          command: spec.command,
          at: new Date().toISOString(),
        })
        .catch(() => undefined)
    }

    // The suffix is the only way the person can see which carrier the session actually got:
    // a host without the service falls back to the message alone, silently otherwise.
    const carrier = noteInstalled ? t('cmd.systemNoteOn') : ''
    const goalKey = goalOpened === 'replaced'
      ? 'cmd.goalReplaced'
      : goalOpened === 'replaced-disarmed' ? 'cmd.goalDisarmed' : 'cmd.goalOpened'
    const goal = goalOpened ? t(goalKey).replace('{rounds}', String(host.goalRounds)) : ''
    const skills = mount?.mounted.length
      ? t('cmd.skillsMounted').replace('{names}', mount.mounted.join(', '))
      : ''
    const syncing = sync?.installed ? t('cmd.syncOn') : ''
    // What the person can see about the Team switch: only a change or an existing "on" is worth
    // a sentence. A host without the service stays silent; a refused switch says so.
    const teamText = team === 'enabled' ? t('cmd.teamOn')
      : team === 'already' ? t('cmd.teamAlready')
        : team?.failed ? t('cmd.teamFailed').replace('{reason}', team.failed) : ''
    return {
      kind: 'success',
      text: (installed ? spec.receipt(rawInput, t, true, agent) : spec.receipt(rawInput, t, false, agent))
        + carrier + goal + skills + syncing + teamText,
    }
  }

  /**
   * Open the run's goal through `ctx.goals`.
   *
   * The goal *tool* is unusable here: it requires a `user/message` whose `source.kind` is
   * `user`, and this plugin's deliveries carry the plugin's own kind. The service has no such
   * guard, and the authority is the person's command — the same authority that lets this shell
   * register the command at all. A failure is not fatal: the ledger still carries the run.
   *
   * A goal that is still open is **re-targeted, not ignored**: the service refuses a second goal
   * while one is unfinished, so "already has a goal" used to mean the second `/sonata-caption` ran
   * with no goal of its own. Editing the objective keeps one target per session, which is what the
   * service is protecting, and still makes it the latest run's target.
   */
  armGoal(agent, { rawInput }) {
    const { spec, host } = this
    if (typeof spec.goalObjective !== 'function' || !host.goalRounds) return false
    const goals = host.goals
    if (typeof goals?.create !== 'function') return false
    try {
      const objective = spec.goalObjective({ rawInput, agent })
      if (!objective) return false
    const current = goals.get?.(agent)
    if (!current) {
      goals.create(agent, { objective, maxGoalRounds: host.goalRounds })
      return 'created'
    }
    if (current.phase === 'complete') {
      goals.create(agent, { objective, maxGoalRounds: host.goalRounds })
      return 'created'
    }
    // A goal that already spent its rounds cannot be resumed — the service refuses at the cap — and
    // retargeting it would leave a budget of zero. This session gets a fresh goal instead.
    if (Number(current.roundsStarted ?? 0) >= Number(current.maxGoalRounds ?? Infinity)) {
      if (typeof goals.clear === 'function') {
        goals.clear(agent, { id: current.id, revision: current.revision })
        goals.create(agent, { objective, maxGoalRounds: host.goalRounds })
        return 'created'
      }
      goals.edit(agent, { id: current.id, revision: current.revision }, { objective, maxGoalRounds: host.goalRounds })
      return 'replaced'
    }
    // `edit` ignores the phase (the service allows it in every one), so retargeting comes first and
    // waking the goal is a second mutation with its own failure. Doing it the other way round is
    // what made an exhausted goal fail at `resume` and silently keep the previous objective.
    const edited = goals.edit(agent, { id: current.id, revision: current.revision }, { objective, maxGoalRounds: host.goalRounds })
    if (edited?.phase === 'active' || typeof goals.resume !== 'function') return 'replaced'
    try {
      goals.resume(agent, { id: edited.id, revision: edited.revision })
      return 'replaced'
    } catch {
      // Retargeted but not armed: the run keeps the new objective, and the receipt says the
      // continuation is off rather than claiming a goal nobody will resume.
      return 'replaced-disarmed'
    }
    } catch {
      return false
    }
  }

  /**
   * Put the run's decision rules where they cannot decay: a system section, the same carrier
   * an isolated child gets. A host without the service, or an agent without a context, is left
   * alone — the steered protocol is still there, just weaker.
   *
   * Returns whether the section was **confirmed** rather than merely attempted.
   *
   * A duplicate section name does not throw on this host — the same scope keeps the latest
   * registration and the older one is shadowed. That is why the disposer comes first: without it a
   * second run stacks a second copy whose text may differ, and "which rules are in force" becomes a
   * question with two answers. `context()` is the opposite (it throws on a duplicate name), so this
   * method only ever uses `section()`.
   */
  installSystemNote(agent, { installed }) {
    const { spec } = this
    if (typeof spec.systemNote !== 'function') return false
    const prompts = agent?.ctx?.systemPrompt
    if (typeof prompts?.section !== 'function') return false
    const text = spec.systemNote({ installed })
    if (!text) return false
    // Replace, never stack: two copies of the same rules is a reason to disagree with itself.
    try {
      PROTOCOL_DISPOSERS.get(agent)?.()
    } catch {
      /* the disposer of a dead agent throws; the registration itself is what matters */
    }
    PROTOCOL_DISPOSERS.delete(agent)
    // The order key is a closed enum, and an unknown name returns `undefined` — which `section()`
    // rejects. Sit in the persona tier, with a literal for a host that does not name it.
    const order = prompts.getSectionOrder?.('DEPLOYMENT_PERSONA_PREFIX') ?? 100
    try {
      const dispose = prompts.section({ name: PROTOCOL_SECTION, order, text })
      PROTOCOL_DISPOSERS.set(agent, typeof dispose === 'function' ? dispose : () => {})
      return true
    } catch {
      // Still registered, with whatever text the earlier run put there. Replace it through the one
      // mutation a scoped registry offers: register in a child scope is the host's business, so
      // the durable carrier is the steered message, and the honest answer is "not confirmed".
      return false
    }
  }

  /** Scope-based task: inline by default, isolated with `sub`. */
  task(agent, rawInput, signal, locale, t) {
    const { sub, report, rest } = splitFlags(rawInput)
    const { spec } = this
    if (!(this.host.cwdOf?.(agent) ?? agent.session?.header?.cwd)) return { kind: 'error', text: t('error.noCwd') }
    if (typeof agent?.followup !== 'function') return { kind: 'error', text: t('error.noFollowup') }
    return sub || spec.alwaysIsolated
      ? this.startIsolated(agent, rest, signal, locale, t, report)
      : this.startInline(agent, rest, signal, locale, t, report)
  }

  /** Queue the task for the current agent and settle immediately. */
  startInline(agent, rawInput, signal, locale, t, report) {
    const { host } = this
    const controller = new AbortController()
    const combined = AbortSignal.any([signal, controller.signal])
    const sessionId = sessionKey(agent)
    const language = outputLanguage(locale)
    const chinese = String(locale).startsWith('zh')

    void this.prepare(agent, rawInput, combined, locale, t, sessionId, report)
      .then(
        (task) => {
          if (combined.aborted) return
          this.mountSkills(agent)
          host.deliver(agent, userMessage(task))
        },
        (error) => {
          if (combined.aborted) return
          const detail = error instanceof Error ? error.message : String(error)
          host.deliver(agent, failureMessage(detail, language, chinese))
        },
      )

    return { kind: 'success', text: t(queuedKey(report, false)).replace('{scope}', '…') }
  }

  /** Run the isolated agent and deliver its report as a message. */
  startIsolated(agent, rawInput, signal, locale, t, report) {
    const { host, spec } = this
    // The single-flight slot and the journal record are keyed by the same
    // identity: one key per session, so cancellation and status find the run
    // that registered it. Without one there is nothing to key on, and inventing
    // a shared key would let every unidentified session crowd into one slot.
    const key = sessionKey(agent)
    if (!key) return { kind: 'error', text: t('error.noIdentity') }
    const stale = host.running.get(key)
    // A run can hang on something outside its own control — an approval nobody
    // answers, a child that never reports. Past the limit the slot is released
    // so the next command is not blocked forever.
    if (stale && Date.now() - stale.startedAt < host.runTimeoutMs) {
      return { kind: 'error', text: t('error.busy') }
    }
    if (stale) {
      stale.controller.abort()
      host.running.delete(key)
    }

    const controller = new AbortController()
    const combined = AbortSignal.any([signal, controller.signal])
    host.running.set(key, { controller, label: host.translate(locale, spec.descriptionKey), startedAt: Date.now() })
    // The journal record is keyed by the same identity as the slot: one key per
    // session, so a status read and a cancellation both find what the run wrote.
    const sessionId = key
    const language = outputLanguage(locale)
    const chinese = String(locale).startsWith('zh')
    // The receipt is resolved before the child starts, so it can name the scope
    // the run actually took; a failure to resolve it is delivered as a message.
    const receipt = this.resolveTask(agent, rawInput, combined, locale, t, sessionId, report, false)

    let resolvedRun
    void receipt
      .then((resolved) => {
        resolvedRun = resolved
        return this.execute(agent, resolved, combined, locale, t, sessionId, report)
      })
      .then(
        (text) => {
          if (combined.aborted) return
          host.deliver(agent, reportMessage(text, language, chinese))
        },
        (error) => {
          const detail = error instanceof Error ? error.message : String(error)
          // A run that started and then failed is `failed`, not a record left behind saying
          // `running` — that is what an interrupted run looks like. An abort keeps `running`
          // on purpose: the person stopped it, and `/sonata-status` says interrupted.
          if (resolvedRun && !combined.aborted) {
            void this.record(host, sessionId, failureRecord({
              command: spec.command,
              scope: scopeLabel(resolvedRun.scope),
              mode: resolvedRun.mode,
              detail,
            }))
          }
          if (combined.aborted) return
          host.deliver(agent, failureMessage(detail, language, chinese))
        },
      )
      .finally(() => host.running.delete(key))

    return receipt.then((resolved) => ({ kind: 'success', text: resolved.receipt }))
  }

  /**
   * The plan the person approved: the last finished dry-run report for the same
   * command and scope. Undefined when there is none, or when it is too old to
   * still describe the tree.
   */
  async approvedPlan(sessionId, scope) {
    const { host, spec } = this
    const record = await host.journal.read(sessionId).catch(() => undefined)
    if (!record || record.state !== STATE.FINISHED || record.command !== spec.command) return undefined
    if (record.mode !== 'dry-run' || record.scope !== scope) return undefined
    if (typeof record.result !== 'string' || !record.result.trim()) return undefined
    const age = Date.now() - Date.parse(record.at ?? '')
    if (!Number.isFinite(age) || age > host.planMaxAgeMs) return undefined
    return record.result
  }

  /**
   * Resolve the scope and assemble the task text.
   *
   * Both delivery paths need the same thing — a concrete scope, a mode, the
   * approved plan, the prompt — and differ only in what they do with it. Keeping
   * the resolution here means the two paths cannot drift apart.
   */
  async resolveTask(agent, rawInput, combined, locale, t, sessionId, report, inline) {
    const { host, spec } = this
    const cwd = host.cwdOf?.(agent) ?? agent.session?.header?.cwd
    if (!cwd) throw new Error(t('error.noCwd'))

    const { scope: symbolic } = await selectScope(host.ctx, agent, rawInput, combined, t, spec.defaultScope ?? 'project')
    if (!symbolic) throw new Error(t('error.noScope'))
    const scope = await resolveScope(symbolic, { cwd, signal: combined })
    if (!(await scopeHasChanges(scope, { cwd, signal: combined }))) throw new Error(t('error.emptyScope'))

    const mode = spec.forceDryRun || report ? 'dry-run' : 'apply'
    // An apply run that follows an approved plan executes that plan; re-deriving
    // it would let the two runs disagree about what was approved.
    const plan = mode === 'apply' && spec.followsPlan
      ? await this.approvedPlan(sessionId, scopeLabel(scope))
      : undefined
    const prompt = await this.buildPrompt({ scope, mode, cwd, locale, signal: combined, inline, plan })
    // The default scope is decided from the tree, so the receipt has to say
    // which one it landed on — otherwise "current branch" hides whether the
    // uncommitted work or the committed work is being looked at.
    const receipt = t(queuedKey(report, !inline)).replace('{scope}', scopeLabel(scope))

    return { scope, mode, prompt, receipt }
  }

  /**
   * Write one journal record. A run with no usable identity has no record to
   * write — the task still runs, but nothing to key it to is recorded.
   */
  async record(host, sessionId, record) {
    if (!sessionId) return
    await host.journal.write(sessionId, record).catch(() => undefined)
  }

  /** Resolve the scope and assemble the task text (shared by both paths). */
  async prepare(agent, rawInput, combined, locale, t, sessionId, report) {
    const { host, spec } = this
    const { scope, mode, prompt } = await this.resolveTask(agent, rawInput, combined, locale, t, sessionId, report, true)

    await this.record(host, sessionId, {
      state: STATE.SUBMITTED,
      command: spec.command,
      scope: scopeLabel(scope),
      mode,
      at: new Date().toISOString(),
    })

    return prompt
  }

  /** The isolated run: same preparation, then the child, then the report text. */
  async execute(agent, { scope, mode, prompt }, combined, locale, t, sessionId) {
    const { host, spec } = this

    await this.record(host, sessionId, {
      state: STATE.RUNNING,
      command: spec.command,
      scope: scopeLabel(scope),
      mode,
      at: new Date().toISOString(),
    })

    const raw = await host.runIsolatedAgent(agent, {
      persona: `${spec.persona.text}\n\n${outputLanguage(locale)}`,
      prompt,
      label: host.translate(locale, spec.descriptionKey),
      signal: combined,
      model: spec.model,
      allow: spec.allow,
      skills: this.roleSkills().skills,
      t,
    })

    const body = spec.structured ? host.renderReport(host.parseReport(raw), t) : raw
    const text = [`> ${scopeLabel(scope)} · ${mode}`, '', body].join('\n')

    await this.record(host, sessionId, {
      state: STATE.FINISHED,
      command: spec.command,
      scope: scopeLabel(scope),
      mode,
      result: text,
      at: new Date().toISOString(),
    })

    return text
  }

  /** The task text handed to either the current agent or the child. */
  async buildPrompt({ scope, mode, cwd, locale, signal, inline, plan }) {
    const { spec } = this
    const t = (key) => this.host.translate(locale, key)
    const chinese = String(locale).startsWith('zh')
    // A command whose dry run is a report rather than a plan (the audit) names
    // its own instruction by key, so the wording is translated with the rest of
    // the chrome instead of being frozen in one language here.
    const dryRunLine = spec.dryRunKey
      ? t(spec.dryRunKey)
      : chinese ? '只出计划，不要改任何文件。' : (spec.dryRunText ?? 'Report only. Change no files.')
    const modeLine = mode === 'dry-run'
      ? dryRunLine
      : (chinese
        ? '按计划修改，并验证行为不变；验证不通过就回退那一处改动并如实报告。'
        : 'Apply the changes, then verify that behavior is unchanged. If verification fails, revert that change and report it.')
    const deliveryKey = spec.deliveryKey
    const delivery = deliveryKey
      ? t(deliveryKey)
      : chinese
        ? '你的最终回复会原样发给用户，作为这次任务的结果：写清改了什么、跑了哪条命令、输出是什么、哪些没有验证。'
        : 'Your final reply is delivered to the user as the result: say what changed, which command ran, what it printed, and what stayed unverified.'
    const personaLine = chinese
      ? '先读参考目录下的 AGENT.md，按它的流程与判定标准执行。'
      : 'Read AGENT.md in the reference directory first and follow its process and bar.'
    const outputLine = inline && spec.structured
      ? (chinese
        ? '这次在会话内执行：直接写给人看的 Markdown 报告，不要输出 JSON 信封。'
        : 'This run is in-session: write the report for a human in Markdown, not the JSON envelope.')
      : ''

    const planLine = plan
      ? (chinese
        ? '上一次的报告已由人看过并批准，下面就是那份计划：按它执行，不要重新分析、不要自己改方案。发现计划里有错或已经过期，停下来说明，不要擅自换方案。'
        : 'The previous report was reviewed and approved by the person; it is below. Execute that plan — do not re-derive it and do not substitute your own. If the plan is wrong or stale, stop and say so instead of changing course.')
      : ''

    return [
      chinese ? `工作目录：${cwd}` : `Working directory: ${cwd}`,
      chinese ? `参考目录：${spec.persona.directory}` : `Reference directory: ${spec.persona.directory}`,
      personaLine,
      '',
      await scopeInstruction(scope, { cwd, signal }),
      ...(spec.facts ? ['', await spec.facts({ scope, cwd, signal, locale })] : []),
      '',
      chinese ? `模式：${mode}。` : `Mode: ${mode}.`,
      modeLine,
      ...(planLine ? ['', planLine, '', '---', plan, '---'] : []),
      ...(outputLine ? ['', outputLine] : []),
      '',
      delivery,
      '',
      outputLanguage(locale),
    ].join('\n')
  }
}
