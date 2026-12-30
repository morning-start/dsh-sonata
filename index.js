import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { outputLanguage, readHostLocale, resolveLocale, translate } from './src/i18n.js'
import { STATE, Journal, cancelAction, loadPersona, reportMessage, sessionKey, statusOf } from './sdk/kit/index.mjs'
import { collectMergeFacts, renderMergeFacts } from './src/merge.js'
import { buildSpecText, buildTreeVerifyText, buildVerifyText } from './src/spec.js'
import { archiveAll, archiveChange, checkChange } from './src/spec-check.js'
import { describeSurface } from './src/surface.js'
import { buildPua, flavorList, resolveFlavor } from './src/pua.js'
import { buildDesignText, resolveDesignInput } from './src/product.js'
import { buildPlanText } from './src/plan.js'
import {
  ARTIFACT,
  artifactWriteScope,
  correctRulesPath,
  ensureSonataIgnore,
  resolveArtifactDirectory,
  specChangesDirectory,
  specDirectory,
} from './src/paths.js'
import { ensureCaptionSync } from './src/caption-sync.js'
import { listLedgers, parseLedger, resolveLedger, runPhase, splitCaptionInput } from './src/caption.js'
import { appendGateRun, gateCommandOf, parseGateRuns, runGate, summarizeGate } from './src/gate.js'
import { connectCommandPack, createDshHost, defineCommand, defineCommandPack } from './sdk/integration/index.mjs'

export const name = 'morning-start-sonata'
export const inject = ['commands', 'subagents', 'systemPrompt', 'tools']

const ROOT = dirname(fileURLToPath(import.meta.url))

/** The persona lives next to its reference files; the reader may open them on demand. */
function loadRole(role) {
  return loadPersona(join(ROOT, 'agents', role))
}

/**
 * A minute-based config value as milliseconds; 0 disables the limit.
 * `errorKey` names the message to throw when the value is not a number.
 */
function minutesToMs(minutes, fallback, errorKey) {
  const value = Number(minutes ?? fallback)
  if (!Number.isFinite(value) || value < 0) throw new Error(translate('en', errorKey))
  return value * 60_000
}

export function apply(ctx, config = {}) {
  const fallbackLocale = resolveLocale(config.locale)
  /** An explicit config.locale wins; otherwise the host's preference decides. */
  const forcedLocale = config.locale === undefined ? undefined : resolveLocale(config.locale)

  if (config.reportDirectory !== undefined && !isAbsolute(config.reportDirectory)) {
    throw new Error(translate(fallbackLocale, 'error.reportDirectory'))
  }
  for (const key of ['reviewModel', 'simplifyModel', 'scrubModel', 'auditModel']) {
    if (config[key] !== undefined && !String(config[key]).trim()) {
      throw new Error(translate(fallbackLocale, 'error.model'))
    }
  }
  if (config.ledgerDirectory !== undefined && !String(config.ledgerDirectory).trim()) {
    throw new Error(translate(fallbackLocale, 'error.ledgerDirectory'))
  }
  if (config.planDirectory !== undefined && !String(config.planDirectory).trim()) {
    throw new Error(translate(fallbackLocale, 'error.planDirectory'))
  }
  if (config.productDirectory !== undefined && !String(config.productDirectory).trim()) {
    throw new Error(translate(fallbackLocale, 'error.productDirectory'))
  }
  if (config.designDirectory !== undefined && !String(config.designDirectory).trim()) {
    throw new Error(translate(fallbackLocale, 'error.designDirectory'))
  }
  // 0 means "do not open a goal"; anything else is the continuation-round cap.
  if (config.goalRounds !== undefined) {
    const rounds = Number(config.goalRounds)
    if (!Number.isInteger(rounds) || rounds < 0) {
      throw new Error(translate(fallbackLocale, 'error.goalRounds'))
    }
  }

  const journal = new Journal(config.reportDirectory ?? Journal.defaultDirectory())

  /**
   * The session's effective working directory.
   *
   * `session.header.cwd` is optional and names the *original* project; the host's own projection
   * follows a `workspace-root/change` and always resolves to one (`workingDirectory.get` never
   * fails). Reading the header instead is how a moved session kept writing its ledger into the
   * project it started in — the header value does not move with the session.
   */
  const cwdOf = (agent) => {
    try {
      const workingDirectory = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : undefined
      const resolved = workingDirectory?.get?.(agent?.session)
      if (typeof resolved === 'string' && resolved) return resolved
    } catch {
      /* a host without that projection falls back to the header below */
    }
    return agent?.session?.header?.cwd
  }
  const personas = {
    simplify: loadRole('simplify'),
    review: loadRole('review'),
    scrub: loadRole('scrub'),
    caption: loadRole('caption'),
    audit: loadRole('audit'),
    merge: loadRole('merge'),
    ask: loadRole('ask'),
    spec: loadRole('spec'),
    product: loadRole('product'),
    plan: loadRole('plan'),
    pua: loadRole('pua'),
    correct: loadRole('correct'),
  }

  // Every persona carries its declared surface. `SURFACE` masks a spawned child; this block is what
  // an in-session command reads, and both come from one source so a role cannot claim what it lacks.
  for (const [key, entry] of Object.entries(personas)) {
    const surface = SURFACE['sonata-' + key]
    if (surface) entry.text = entry.text.trimEnd() + '\n' + describeSurface(surface)
  }

  /** agentId -> { controller, label, startedAt } for the isolated runs. */
  const running = new Map()

  ctx.effect(() => () => {
    for (const entry of running.values()) entry.controller.abort()
    running.clear()
  })

  const localeNow = () => forcedLocale ?? readHostLocale(ctx, fallbackLocale)

  /**
   * The session's Agent Teams switch, through the same service the model menu's toggle calls.
   *
   * `ctx.agentTeams.setEnabled(rootAgent, true)` appends the same `team/mode` event the menu
   * appends and flushes the session — the choice shows in the menu and survives a reload. Only
   * a root agent may change it (`TEAM_LEAD_REQUIRED` otherwise). A host whose composition does
   * not mount the Team packages simply has no service; caption then runs without Team tools.
   */
  const enableTeam = async (agent) => {
    if (config.captionTeam === false) return undefined
    let teams
    try {
      teams = typeof ctx.get === 'function' ? ctx.get('agentTeams') : undefined
    } catch {
      return undefined
    }
    if (!teams || typeof teams.setEnabled !== 'function') return undefined
    try {
      if (typeof teams.isEnabled === 'function' && teams.isEnabled(agent)) return 'already'
      await teams.setEnabled(agent, true)
      return 'enabled'
    } catch (error) {
      return { failed: error instanceof Error ? error.message : String(error) }
    }
  }

  /**
   * Drop the notice `planMode.set(agent, true)` leaves in the next-step inbox.
   *
   * A committed `set` narrates the switch with its own user message ("The user
   * switched this session to plan mode.", source kind `plan-mode`). The Web UI
   * titles that message the same 「收到执行请求」 card as our protocol text, so
   * `/sonata-plan` would show two of them. The protocol says the mode is on —
   * take the notice out.
   */
  const dropPlanModeNotice = (agent) => {
    try {
      const pending = agent?.inbox?.nextStep
      if (!pending?.length) return
      for (const message of [...pending]) {
        if (message?.source?.kind === 'plan-mode') agent.inbox.remove(message.id)
      }
    } catch {
      /* the notice is a courtesy; failing to drop it must not fail the command */
    }
  }

  /**
   * Leave plan mode when the planning turn is about to close with the mode still on.
   *
   * `exit_plan_mode` approval turns the mode off by itself; every other ending — the
   * model stopping because the spec is missing, a dismissed review, an aborted turn —
   * leaves `plan/mode` active, and the next ordinary turn would keep the read-only plan
   * policy. This is the command's finally: at the turn boundary write the mode off.
   */
  const PLAN_EXIT_WATCH = new WeakMap()
  const watchPlanExit = (agent, planMode) => {
    if (typeof agent?.ctx?.on !== 'function' || PLAN_EXIT_WATCH.has(agent)) return
    let fired = false
    const dispose = agent.ctx.on('agent/turn-stopping', () => {
      if (fired) return
      fired = true
      PLAN_EXIT_WATCH.delete(agent)
      try {
        const state = planMode.get?.(agent)
        if (state?.active === true) agent.session.append('plan/mode', { active: false })
        else if (state?.pending === true) planMode.set(agent, false)
      } catch {
        /* a turn boundary must never throw because the mode could not be written */
      }
      try {
        if (typeof dispose === 'function') dispose()
      } catch {
        /* the scope is already gone */
      }
    })
    PLAN_EXIT_WATCH.set(agent, true)
  }

  /**
   * Select the host's built-in plan mode for this planning turn.
   *
   * Plan mode is an optional host service: when it is composed, selecting it
   * adds the host's plan policy and its `exit_plan_mode` review tool so the
   * person can approve the plan through DSH's own review UI. It is guidance,
   * not a sandbox — our plan persona still refuses to execute, and every
   * execution belongs to `/sonata-caption`. A host without the service keeps
   * the plain injected protocol and its own approval line.
   */
  const enterPlanMode = (agent) => {
    try {
      // Web profiles disable the host-level plan-mode row and mount it in the
      // agent preset's isolated group. Ordinary ctx.get(agent.ctx) still reads
      // the Host realm, so ask the preset registry explicitly; non-isolated
      // hosts fall back to the agent scope and then the root context.
      const lookup = (scope, name) => {
        try {
          return typeof scope?.get === 'function' ? scope.get(name) : undefined
        } catch {
          return undefined
        }
      }
      const presets = lookup(ctx, 'agentPresets')
      const planMode = presets?.serviceFor?.(agent, 'planMode')
        ?? lookup(agent?.ctx, 'planMode')
        ?? lookup(ctx, 'planMode')
      if (typeof planMode?.set !== 'function') return { available: false }
      const outcome = planMode.set(agent, true)
      if (outcome === 'committed') dropPlanModeNotice(agent)
      watchPlanExit(agent, planMode)
      return { available: true, outcome }
    } catch (error) {
      return { available: false, failed: error instanceof Error ? error.message : String(error) }
    }
  }

  /**
   * Every artifact folder lives under the project's artifact root, one
   * subfolder per kind (names owned by `src/paths.js`). The config keys keep
   * their old names (`designDirectory` is the product directory) and still
   * override one folder: absolute as is, relative against the project.
   */
  const ledgerDirectory = (cwd) => resolveArtifactDirectory(cwd ?? ROOT, config.ledgerDirectory, ARTIFACT.caption)
  const productOverride = config.productDirectory ?? config.designDirectory
  const productDirectory = (cwd) => resolveArtifactDirectory(cwd ?? ROOT, productOverride, ARTIFACT.product)
  const planDirectory = (cwd) => resolveArtifactDirectory(cwd ?? ROOT, config.planDirectory, ARTIFACT.plan)

  /** Resolve a plan slug or path named in a caption task to an existing plan file. */
  const planFileFor = (cwd, directory, task) => {
    const value = String(task ?? '').trim()
    if (!value) return undefined
    const candidates = []
    if (isAbsolute(value)) {
      candidates.push(value)
    } else {
      if (cwd) candidates.push(join(cwd, value))
      candidates.push(join(directory, value))
      if (!value.toLowerCase().endsWith('.md')) candidates.push(join(directory, `${value}.md`))
    }
    try {
      return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile())
    } catch {
      return undefined
    }
  }

  /**
   * One ledger as a service state line: the phase the artifact proves, the plan graph, what is
   * in flight, what is ready, what was dispatched and how it ended, and the gate the run owes.
   * Nothing here is remembered — a status answer that disagrees with the file is worse than none.
   */
  const describeLedger = (ledger, t) => {
    const plan = ledger.plan ?? { total: 0, done: 0, open: 0, blocked: 0, ready: 0, inFlight: 0 }
    const dispatch = ledger.dispatch ?? []
    const name = ledger.title ? `${ledger.slug} — ${ledger.title}` : ledger.slug
    // Older keys carry their own leading separator from the days this was string-concatenated.
    const part = (text) => String(text).replace(/^\s*·\s*/, '')
    const parts = [t(`caption.phase.${runPhase(ledger)}`)]
    if (plan.total) {
      parts.push(part(t('caption.planProgress').replace('{done}', String(plan.done)).replace('{total}', String(plan.total))))
    } else {
      parts.push(`${ledger.entries.length}${t('caption.steps')}`)
    }
    if (plan.inFlight) parts.push(part(t('caption.planInFlight').replace('{count}', String(plan.inFlight))))
    if (plan.ready) parts.push(part(t('caption.planReady').replace('{count}', String(plan.ready))))
    if (plan.blocked) parts.push(part(t('caption.planBlocked').replace('{count}', String(plan.blocked))))
    if (dispatch.length) {
      // Only say "merged" when a row actually uses the vocabulary this plugin writes; a table in
      // someone else's words still gets counted, just not graded.
      const merged = dispatch.filter((row) => row.state === 'merged').length
      const known = dispatch.some((row) => ['queued', 'running', 'merged', 'rejected', 'failed'].includes(row.state))
      parts.push(part(t(known ? 'caption.dispatchCount' : 'caption.dispatchCountPlain')
        .replace('{count}', String(dispatch.length))
        .replace('{merged}', String(merged))))
    }
    if (ledger.gate) parts.push(t('caption.gateLine').replace('{gate}', ledger.gate))
    // The service's own record outranks the contract line: this is the last exit code the plugin
    // saw, not the command someone meant to run.
    const lastRun = parseGateRuns(ledger.text ?? '').at(-1)
    if (lastRun) {
      parts.push(t('caption.gateLast')
        .replace('{code}', lastRun.exitCode === null ? '?' : String(lastRun.exitCode))
        .replace('{at}', lastRun.at)
        .replace('{summary}', lastRun.summary ? ` · ${lastRun.summary}` : ''))
    }
    return `${name} · ${parts.join(' · ')}${ledger.closed ? t('caption.closed') : ''}`
  }

  /** The ledger tail a status answer appends after an injected protocol. */
  const ledgerSummary = (agent, h, t) => {
    const ledgers = listLedgers(h.ledgerDirectory(cwdOf(agent)))
    if (!ledgers.length) return `\n\n${t('status.noLedgers')}`
    const latest = ledgers[0]
    return `\n\n${t('status.ledgers').replace('{count}', String(ledgers.length))}\n${describeLedger(latest, t)}`
  }

  /**
   * `/sonata-caption gate` — the plugin runs the command the ledger names and writes back what came
   * back. This is the one step a run used to owe the model's memory: with the verdict computed
   * here, "unverified" stops being something a run can accidentally claim.
   */
  const runCaptionGate = ({ agent, t, host: h, name }) => {
    const cwd = cwdOf(agent)
    const ledgers = listLedgers(h.ledgerDirectory(cwd))
    const ledger = resolveLedger(name || ledgers[0]?.slug, ledgers).ledger
    const command = gateCommandOf(ledger)
    const key = sessionKey(agent)
    if (!key) return { kind: 'error', text: t('error.noIdentity') }
    const busy = h.running.get(key)
    if (busy && Date.now() - busy.startedAt < h.runTimeoutMs) return { kind: 'error', text: t('error.busy') }
    if (typeof h.subprocess?.spawn !== 'function') {
      return { kind: 'error', text: t('caption.gateNoService').replace('{command}', command) }
    }

    const controller = new AbortController()
    const startedAt = Date.now()
    h.running.set(key, { controller, label: t('caption.gateRunning'), startedAt })
    const locale = h.localeNow()
    const language = outputLanguage(locale)
    const chinese = String(locale).startsWith('zh')

    void (async () => {
      const at = new Date().toISOString()
      let result
      try {
        result = await runGate({ subprocess: h.subprocess, cwd, command, signal: controller.signal })
      } catch (error) {
        result = { ran: false, reason: String(error?.message ?? error), exitCode: null, output: '' }
      }
      // The record is written before the message goes out: a person who reads the report and then
      // runs status must see the same verdict twice.
      if (result.ran) {
        try {
          const text = appendGateRun(readFileSync(ledger.path, 'utf8'), {
            at, command, exitCode: result.exitCode, summary: summarizeGate(result.output),
          })
          writeFileSync(ledger.path, text, 'utf8')
        } catch {
          /* the ledger moved or is read-only; the answer still goes out below */
        }
      }
      const verdict = result.ran
        ? t('caption.gateVerdict').replace('{command}', command).replace('{code}', String(result.exitCode))
        : t('caption.gateFailed').replace('{command}', command).replace('{reason}', result.reason)
      const body = [verdict, '', '```', String(result.output ?? '').slice(-4000), '```'].join('\n')
      h.deliver(agent, reportMessage(body, language, chinese))
      await h.journal
        .write(key, { state: STATE.DONE, command: 'caption', scope: `gate ${command}`, at, result: verdict })
        .catch(() => undefined)
      h.running.delete(key)
    })()

    return { kind: 'success', text: t('caption.gateStarted').replace('{command}', command) }
  }

  /** Everything a command needs from the plugin, in one place. */
  const host = createDshHost(ctx, {
    journal,
    running,
    locale: config.locale,
    translate: (locale, key) => translate(locale, key),
    localeNow,
    cwdOf,
    runTimeoutMs: minutesToMs(config.runTimeoutMinutes, 30, 'error.runTimeout'),
    planMaxAgeMs: minutesToMs(config.planMaxAgeMinutes, 60, 'error.planMaxAge'),
    goalRounds: config.goalRounds === undefined ? 8 : Number(config.goalRounds),
    extra: {
      /**
       * The caption loop's round sync: each time the plan changes, the session gets the todo list the
       * ledger now implies. Registered once per agent, on that agent's own context, so it dies with
       * the session instead of following the plugin around.
       */
      captionSync(agent) {
        try {
          const directory = ledgerDirectory(cwdOf(agent))
          const locale = localeNow()
          return ensureCaptionSync(agent, {
            directory,
            goals: typeof ctx.get === 'function' ? ctx.get('goals') : undefined,
            t: (key) => translate(locale, key),
          })
        } catch {
          return { installed: false }
        }
      },
      enableTeam,
      enterPlanMode,
      ledgerDirectory,
      productDirectory,
      planDirectory,
      /** Back-compat alias: the product directory used to be called the design directory. */
      designDirectory: productDirectory,
      /** One table decides what a role can touch: it masks the child, fills the prompt block and names the skills. */
      surfaceOf: (name) => SURFACE[name],
    },
  })

  const pack = defineCommandPack({
    id: name,
    commands: [
      defineCommand({
      name: 'sonata-correct',
      command: 'correct',
      kind: 'inject',
      descriptionKey: 'cmd.correct',
      hintKey: 'hint.correct',
      persona: personas.correct,
      defaultScope: 'project',
      beforeInject: ({ agent }) => ensureSonataIgnore(cwdOf(agent)),
      buildText: ({ rawInput, agent, locale, host }) => {
        const cwd = cwdOf(agent)
        const captionDirectory = host.ledgerDirectory(cwd)
        const ruleTable = correctRulesPath(cwd)
        return [
          '# Correct: make a repeated mistake impossible',
          '',
          'Task: ' + (String(rawInput ?? '').trim() || 'find the mistake class this repo keeps repeating and make it impossible'),
          '',
          `Read \`${captionDirectory}/\`, \`evals/results/\` and the git log for at least two quotable occurrences of the same wrong thing. One occurrence is a review finding — say so and stop.`,
          '',
          'Fix at the highest level that works (structure > types > lint > test > docs > reminder) and prove it by breaking it once.',
          '',
          `Write the rule table to \`${ruleTable}\`; output Classes found / Fixed / Left open / Rule table as the persona says.`,
          '',
          'Reference directory: ' + personas.correct.directory,
          '',
          personas.correct.text,
          '',
          outputLanguage(locale),
        ].join('\n')
      },
      receipt: () => '已装入「纠错」协议：找重复的错，把它变成结构。',
      }),
      defineCommand({
      name: 'sonata-simplify',
      command: 'simplify',
      descriptionKey: 'cmd.simplify',
      hintKey: 'hint.scope',
      persona: personas.simplify,
      model: config.simplifyModel,
      forceDryRun: false,
      followsPlan: true,
      structured: false,
      dryRunText: 'Produce the plan only. Change no files.',
      }),
      defineCommand({
      name: 'sonata-scrub',
      command: 'scrub',
      descriptionKey: 'cmd.scrub',
      hintKey: 'hint.scrub',
      persona: personas.scrub,
      model: config.scrubModel,
      forceDryRun: false,
      followsPlan: true,
      structured: true,
      dryRunText: 'Report only. Change no files, and never reproduce a secret in the report.',
      }),
      defineCommand({
      name: 'sonata-review',
      command: 'review',
      descriptionKey: 'cmd.review',
      hintKey: 'hint.review',
      persona: personas.review,
      model: config.reviewModel,
      forceDryRun: false,
      defaultScope: 'branch',
      structured: true,
      dryRunText: 'Report only. Change no files.',
      }),
      defineCommand({
      name: 'sonata-audit',
      command: 'audit',
      descriptionKey: 'cmd.audit',
      hintKey: 'hint.audit',
      persona: personas.audit,
      model: config.auditModel,
      // An audit has no apply path: the state table and its evidence are the
      // whole deliverable, so the mode is fixed instead of being a flag.
      forceDryRun: true,
      defaultScope: 'project',
      structured: true,
      dryRunKey: 'mode.audit',
      deliveryKey: 'audit.delivery',
      }),
      defineCommand({
      name: 'sonata-merge',
      command: 'merge',
      descriptionKey: 'cmd.merge',
      hintKey: 'hint.merge',
      persona: personas.merge,
      // Read-only by construction: the deliverable is the analysis and the plan, and a merge
      // resolved by a model without a person reading the plan is exactly the failure this
      // command exists to prevent. No apply path, like the audit.
      forceDryRun: true,
      defaultScope: 'project',
      dryRunKey: 'mode.merge',
      deliveryKey: 'merge.delivery',
      // The conflict set is computed here, from the fork point; the persona judges intent.
      // A branch-vs-branch diff answers the wrong question, so it is never asked for.
      facts: async ({ scope, cwd, signal }) => {
        try {
          return renderMergeFacts(await collectMergeFacts({ cwd, signal, ref: scope?.ref }))
        } catch (error) {
          return [
            '## Merge facts',
            '',
            `- unavailable: ${error.message}`,
            '- There is no merge in progress and no ref was given. Do not guess a baseline: ask',
            '  which ref to analyse (`/sonata-merge origin/dev`), or say the merge state is unclear.',
          ].join('\n')
        }
      },
      }),
      defineCommand({
      name: 'sonata-ask',
      command: 'ask',
      kind: 'task',
      descriptionKey: 'cmd.ask',
      hintKey: 'hint.ask',
      persona: personas.ask,
      // Never inline: the point is that the main line keeps working while this answers,
      // so it goes to a child whether or not the person typed `sub`.
      alwaysIsolated: true,
      // No apply path, and the child has no writer to apply with anyway.
      forceDryRun: true,
      defaultScope: 'project',
      dryRunKey: 'mode.ask',
      deliveryKey: 'ask.delivery',
      // Keep-only mask. No shell: one `pwsh` command writes as easily as `echo > file`,
      // which would make "read-only" a promise the persona has to keep instead of one the
      // tool set keeps. A question that needs a shell is a question for the main lane.
      allow: ['read', 'grep', 'glob'],
      validate: (rawInput, t) => (String(rawInput ?? '').trim() ? undefined : t('error.needQuestion')),
      }),
      defineCommand({
      name: 'sonata-spec',
      command: 'spec',
      kind: 'inject',
      descriptionKey: 'cmd.spec',
      hintKey: 'hint.spec',
      persona: personas.spec,
      beforeInject: ({ agent }) => ensureSonataIgnore(cwdOf(agent)),
      // The change id is the model's: the person describes the need. The receipt names the tree so
      // the folder it chose can be found, and the reply has to name the id it picked.
      buildText: ({ rawInput, agent, locale, host, installed }) => {
        const cwd = cwdOf(agent)
        const [word, id] = String(rawInput ?? '').trim().split(/\s+/)
        // `verify` is the closing half of the loop: after the code exists, does every scenario
        // still hold? It reads the delta, so it needs the id, not a need.
        if (word === 'verify' && !id) {
          return buildTreeVerifyText({
            directory: specDirectory(cwd),
            personaDirectory: personas.spec.directory,
            persona: personas.spec.text,
            language: outputLanguage(locale),
          })
        }
        if (word === 'verify') {
          return buildVerifyText({
            id,
            directory: specDirectory(cwd),
            personaDirectory: personas.spec.directory,
            persona: personas.spec.text,
            language: outputLanguage(locale),
          })
        }
        return buildSpecText({
          task: String(rawInput ?? '').trim(),
          directory: specDirectory(cwd),
          productDirectory: host.productDirectory(cwd),
          personaDirectory: personas.spec.directory,
          persona: personas.spec.text,
          installed,
          language: outputLanguage(locale),
        })
      },
      receipt: (rawInput, t, installed, agent) => t(installed ? 'spec.reinstalled' : 'spec.installed')
        .replace('{dir}', specDirectory(cwdOf(agent))),
      /**
       * `archive <id>` is pure shape work: merge the delta into the base specs, then move the
       * folder. No model — a model merging a delta is a model deciding which requirement it
       * meant, and the check has already run before anything is written.
       */
      early: (rawInput, t, context) => {
        const [word, id] = String(rawInput ?? '').trim().split(/\s+/)
        if (word !== 'archive') return undefined
        ensureSonataIgnore(cwdOf(context.agent))
        if (!id) {
          // No id means bulk: every change that passes the shape check. One broken folder must not
          // block the rest — a tree with one half-written change is the normal state, and refusing
          // the batch would leave the good ones stuck forever.
          const all = archiveAll(specDirectory(cwdOf(context.agent)))
          if (!all.total) {
            return { kind: 'error', text: t('spec.nothingToArchive').replace('{dir}', specChangesDirectory(cwdOf(context.agent))) }
          }
          const lines = []
          if (all.archived.length) {
            lines.push(t('spec.archivedAll')
              .replace('{n}', String(all.archived.length))
              .replace('{ids}', all.archived.join(', ')))
          }
          if (all.failed.length) {
            lines.push(t('spec.archiveSkipped')
              .replace('{n}', String(all.failed.length))
              .replace('{items}', all.failed.map((entry) => `${entry.id}: ${entry.problems[0]}`).join('\n- ')))
          }
          return { kind: all.archived.length ? 'success' : 'error', text: lines.join('\n\n') }
        }
        const root = specDirectory(cwdOf(context.agent))
        const check = checkChange(root, id)
        if (!check.ok) {
          return { kind: 'error', text: t('spec.checkProblems').replace('{problems}', check.problems.join('\n- ')) }
        }
        const result = archiveChange(root, id)
        if (!result.ok) {
          return { kind: 'error', text: t('spec.archiveProblems').replace('{problems}', result.problems.join('\n- ')) }
        }
        return {
          kind: 'success',
          text: t('spec.archived')
            .replace('{id}', id)
            .replace('{files}', result.written.join(', '))
            .replace('{dir}', result.movedTo),
        }
      },
      validate: (rawInput, t) => {
        const [word, id] = String(rawInput ?? '').trim().split(/\s+/)
        if (word === 'archive' && !id && /^archive\s*$/.test(String(rawInput ?? '').trim())) return undefined
        return undefined
      },
      }),
      defineCommand({
      name: 'sonata-caption',
      command: 'caption',
      kind: 'inject',
      descriptionKey: 'cmd.caption',
      hintKey: 'hint.caption',
      persona: personas.caption,
      beforeInject: ({ agent }) => ensureSonataIgnore(cwdOf(agent)),
      // The plan lives in the ledger; this makes the todo list its projection each round.
      installSync: true,
      // A caption run coordinates parallel subagents; turn the session's Agent Teams switch on
      // (the same per-session switch the model menu shows) so the shared task board exists.
      team: true,
      // The two decisions a caption run makes about itself go into a system section as well as
      // the steered message: a long session compacts the message away, and losing these two
      // rules looks exactly like "it never opens a goal and never splits the work".
      systemNote: () => [
        '## Code toolkit: caption run',
        '',
        'A caption loop is installed in this session. Two decisions in it are yours, and you take',
        "them from the plan rather than from the person's wording:",
        '',
        '- **The goal.** This command opened one for the run and closes it itself when the ledger',
        '  gets its `## Close` — you do not need `update_goal` for that. `get_goal` tells you where',
        '  it stands, and inside a goal round you may close it early. Never open a second one.',
        '- **The wave.** When two or more ready items touch disjoint paths, each with its own gate',
        '  and more than a one-line edit, dispatch them together with `subagent` in one message.',
        '- **The collect.** Whatever you dispatch, collect in the same run with `wait_agent` before',
        '  you report. Ending while a child still works is reporting evidence you never received.',
        '- **The close.** Write `## Close` only when every criterion holds. It is the evidence the',
        '  command closes the goal on, so a criterion you cannot prove belongs in the ledger as',
        '  unverified — not behind a close that says otherwise.',
        '',
        'The ledger under the caption directory named in the brief is authoritative: read it before each step, tick an item',
        'only with the entry that proves it, and keep `todo_write` mirroring it.',
      ].join('\n'),
      // The objective is the person's own task line. The command already carries the human
      // authority a goal needs; the ledger path is where the plan and criteria land.
      goalObjective: ({ rawInput, agent }) => {
        const task = String(rawInput ?? '').trim()
        if (!task) return null
        return `${task}\n\nWork through the caption loop: the plan, the criteria and every proof go in the ledger under ${ledgerDirectory(cwdOf(agent))}.`
      },
      // A project accumulates ledgers, and "continue the current task" stops
      // meaning anything once there are five of them. `list` and `resume <name>`
      // read the ledger directory before anything is injected.
      validate: (rawInput, t, { agent, host }) => {
        const { mode, name } = splitCaptionInput(rawInput)
        if (mode !== 'resume' && mode !== 'gate') return null
        const ledgers = listLedgers(host.ledgerDirectory(cwdOf(agent)))
        if (!ledgers.length) return t('caption.noLedgers')
        const resolved = resolveLedger(name || (mode === 'gate' ? ledgers[0]?.slug : ''), ledgers)
        if (resolved.ledger) {
          // The gate is a command the ledger names; without that line there is nothing to run.
          if (mode === 'gate' && !gateCommandOf(resolved.ledger)) return t('caption.gateNoCommand')
          return null
        }
        const names = resolved.matches ?? ledgers
        const head = resolved.error === 'ambiguous'
          ? t('caption.ambiguousLedger').replace('{name}', name || '—')
          : t('caption.unknownLedger').replace('{name}', name || '—')
        return `${head}\n${names.map((ledger) => `- ${ledger.slug}`).join('\n')}`
      },
      /**
       * `gate` is the one sub-command that does work: the plugin runs the ledger's `- Gate:` line
       * through `ctx.subprocess`, writes the exit code back, and delivers the output. It has to
       * settle immediately, so the run goes to the same single-flight slot the isolated runs use.
       */
      early: (rawInput, t, { agent, host }) => {
        ensureSonataIgnore(cwdOf(agent))
        const { mode, name } = splitCaptionInput(rawInput)
        if (mode === 'list') {
          const directory = host.ledgerDirectory(cwdOf(agent))
          const ledgers = listLedgers(directory)
          if (!ledgers.length) return { kind: 'success', text: t('caption.listEmpty').replace('{dir}', directory) }
          return {
            kind: 'success',
            text: [
              t('caption.listHead').replace('{dir}', directory),
              ...ledgers.map((ledger, index) => `${index + 1}. ${describeLedger(ledger, t)}`),
              '',
              t('caption.listHint'),
            ].join('\n'),
          }
        }
        if (mode !== 'gate') return null
        return runCaptionGate({ agent, t, host, name })
      },
      buildText: ({ rawInput, agent, locale, host, installed }) => {
        const cwd = cwdOf(agent)
        const directory = host.ledgerDirectory(cwd)
        const plans = host.planDirectory(cwd)
        const { mode, name, task } = splitCaptionInput(rawInput)
        const ledger = mode === 'resume' ? resolveLedger(name, listLedgers(directory)).ledger : undefined
        const planFile = mode === 'task' ? planFileFor(cwd, plans, task) : undefined
        const head = ['# Caption loop', '']
        if (ledger) {
          head.push(
            `Task: continue the ledger at ${ledger.path}. Read its head and the last two entries first, then take the next step. That file is the memory of this run — do not start a new one.`,
            `Ledger: ${ledger.path}`,
          )
        } else {
          head.push(`Task: ${mode === 'task' && task ? task : '继续当前会话正在进行的任务：先读台账，再决定下一步。'}`)
        }
        if (cwd) head.push(`Working directory: ${cwd}`)
        head.push(`Ledger directory: ${directory}`)
        head.push(`Plan directory: ${plans}`)
        if (planFile) head.push(`Approved plan: ${planFile} — read it first and start from it.`)
        head.push(`Reference directory: ${personas.caption.directory}`)
        // The protocol is already in this conversation; repeating it only adds a
        // second copy for the agent to disagree with.
        const body = installed
          ? 'The caption protocol is already installed earlier in this conversation. Continue under it: read the ledger head first, then take one step and prove it.'
          : personas.caption.text
        return [...head, '', body, '', outputLanguage(locale)].join('\n')
      },
      receipt: (rawInput, t, installed, agent) => {
        const { mode, name } = splitCaptionInput(rawInput)
        const directory = ledgerDirectory(cwdOf(agent))
        if (mode === 'resume') {
          const ledger = resolveLedger(name, listLedgers(directory)).ledger
          return t('caption.resumed').replace('{path}', ledger?.path ?? directory)
        }
        return t(installed ? 'caption.reinstalled' : 'caption.installed').replace('{dir}', directory)
      },
      }),
      defineCommand({
      name: 'sonata-product',
      command: 'product',
      kind: 'inject',
      descriptionKey: 'cmd.product',
      hintKey: 'hint.product',
      persona: personas.product,
      beforeInject: ({ agent }) => ensureSonataIgnore(cwdOf(agent)),
      buildText: ({ rawInput, agent, locale, host, installed }) => {
        const cwd = cwdOf(agent)
        const { tier, task } = resolveDesignInput(rawInput)
        return buildDesignText({
          tier,
          task,
          cwd,
          directory: host.productDirectory(cwd),
          specDirectory: specDirectory(cwd),
          personaDirectory: personas.product.directory,
          persona: personas.product.text,
          installed,
          language: outputLanguage(locale),
        })
      },
      receipt: (rawInput, t, installed, agent) => t(installed ? 'product.reinstalled' : 'product.installed')
        .replace('{dir}', productDirectory(cwdOf(agent))),
      }),
      defineCommand({
      name: 'sonata-plan',
      command: 'plan',
      kind: 'inject',
      descriptionKey: 'cmd.plan',
      hintKey: 'hint.plan',
      persona: personas.plan,
      beforeInject: ({ agent, host }) => {
        ensureSonataIgnore(cwdOf(agent))
        return host.enterPlanMode?.(agent) ?? { available: false }
      },
      buildText: ({ rawInput, agent, locale, host, installed, prepared }) => {
        const cwd = cwdOf(agent)
        return buildPlanText({
          task: String(rawInput ?? '').trim(),
          cwd,
          directory: host.planDirectory(cwd),
          productDirectory: host.productDirectory(cwd),
          specDirectory: specDirectory(cwd),
          personaDirectory: personas.plan.directory,
          persona: personas.plan.text,
          installed,
          planMode: prepared,
          language: outputLanguage(locale),
        })
      },
      receipt: (rawInput, t, installed, agent, prepared) => (
        t(installed ? 'plan.reinstalled' : 'plan.installed')
        + (prepared?.available ? t('plan.modeOn') : '')
      )
        .replace('{dir}', planDirectory(cwdOf(agent))),
      }),
      defineCommand({
      name: 'sonata-pua',
      kind: 'inject',
      descriptionKey: 'cmd.pua',
      hintKey: 'hint.pua',
      persona: personas.pua,
      early: (rawInput, t) => (String(rawInput ?? '').trim() === 'list'
        ? { kind: 'success', text: flavorList(t('pua.list')) }
        : null),
      buildText: ({ rawInput, locale }) => buildPua(resolveFlavor(rawInput), personas.pua.text, outputLanguage(locale)),
      receipt: (rawInput, t) => t('pua.installed').replace('{flavor}', resolveFlavor(rawInput).label),
      }),
      defineCommand({
      name: 'sonata-status',
      kind: 'local',
      descriptionKey: 'cmd.status',
      run: async ({ agent, t, host: h }) => {
        // One identity for both the running slot and the journal record, so the
        // status shown matches the key the run actually registered under.
        const key = sessionKey(agent)
        const entry = key ? h.running.get(key) : undefined
        if (entry) return { kind: 'success', text: `${t('status.running')}${entry.label}` }

        const record = key ? await h.journal.read(key).catch(() => undefined) : undefined
        if (!record) {
          // The artifact outlives the session: a ledger in this project is a run this project
          // had, even when this session's journal never saw it start.
          const ledgers = listLedgers(h.ledgerDirectory(cwdOf(agent)))
          if (ledgers.length) return { kind: 'success', text: `${t('status.ledgersOnly')}${ledgerSummary(agent, h, t)}` }
          return { kind: 'success', text: t('status.none') }
        }

        // An injected protocol leaves no run behind: its record has no scope and
        // no mode, and printing those fields raw produced "最近一次：undefined ·
        // undefined". caption also has a ledger to point at.
        const ledgers = record.command === 'caption' ? ledgerSummary(agent, h, t) : ''
        // The vocabulary comes from src/lifecycle.js, not from string literals here: the contract
        // says which states exist and which ones mean "stopped without a report".
        const state = statusOf(record)
        if (state === 'interrupted') return { kind: 'success', text: `${t('status.interrupted')}${ledgers}` }
        if (state === 'installed') {
          const text = t('status.installed').replace('{command}', record.command ?? '')
          return { kind: 'success', text: `${text}${ledgers}` }
        }

        const run = [record.scope, record.mode].filter(Boolean).join(' · ')
        if (state === 'submitted') {
          return { kind: 'success', text: `${t('status.submitted')}${run}${ledgers}` }
        }
        if (state === 'failed') {
          return { kind: 'success', text: `${t('status.failed')}${run}\n\n${record.result ?? ''}${ledgers}` }
        }
        return { kind: 'success', text: `${t('status.last')}${run}\n\n${record.result ?? ''}${ledgers}` }
      },
      }),
      defineCommand({
      name: 'sonata-cancel',
      kind: 'local',
      descriptionKey: 'cmd.cancel',
      /**
       * Stop what this command can actually stop.
       *
       * The single-flight slot holds an isolated run (`sub`, or `/sonata-ask`). An injected protocol —
       * caption above all — is not in that slot: it is a message already in the session, and its work
       * is the session's own turn. Saying "nothing is running" there is true and useless: the person
       * watched a caption run go wrong and asked for it to stop. So when there is no slot but the
       * session's last record is an installed protocol, the answer names what can stop it instead of
       * implying the run never existed.
       */
      run: async ({ agent, t, host: h }) => {
        const key = sessionKey(agent)
        const entry = key ? h.running.get(key) : undefined
        const record = key ? await h.journal.read(key).catch(() => undefined) : undefined
        // What can honestly be stopped follows from the lifecycle, not from this handler's guess:
        // only an isolated run owns an abort handle; the rest get a named answer.
        const action = cancelAction({ hasSlot: Boolean(entry), record })
        if (action === 'abort') {
          entry.controller.abort()
          return { kind: 'success', text: t('cancel.done') }
        }
        if (action === 'injected') {
          return { kind: 'success', text: t('cancel.injected').replace('{command}', record.command ?? '') }
        }
        // A record without a live slot: the process restarted under it, or the run died. Aborting
        // nothing would be a lie, so say where the record stands instead.
        if (action === 'stale') return { kind: 'success', text: t('cancel.stale') }
        return { kind: 'success', text: t('cancel.none') }
      },
      }),
    ],
  })

  connectCommandPack(ctx, pack, { host })
}

/**
 * The surface each role is allowed to have: tools it can see, paths it may write, whether it can
 * dispatch further, and the skills it may load.
 *
 * Enforcement is partial and the doc says so: `tools` masks a spawned child (the same path as
 * `allow`), while an in-session (`inject`) command keeps the session's own tool set — the plugin
 * cannot narrow the host session it is injecting into. `writes` and `spawns` are asserted here so
 * a role that claims to be read-only has to stay read-only in the table too.
 */
// `skills` names folders under `agents/<role>/skills/`. They are mounted into the run's own scope
// when the command runs and disposed when that agent ends, so an idle role contributes nothing to
// any session's catalog — see `src/skills.js` for why that is the only way to keep a role's
// capability from becoming everyone's.
export const SURFACE = {
  'sonata-review': { tools: ['read', 'grep', 'glob', 'bash', 'write'], writes: ['<cwd>/**'], spawns: false, skills: [] },
  'sonata-simplify': { tools: ['read', 'grep', 'glob', 'bash', 'write'], writes: ['<cwd>/**'], spawns: false, skills: ['simplify-operations'] },
  'sonata-scrub': { tools: ['read', 'grep', 'glob', 'write'], writes: ['<cwd>/**'], spawns: false, skills: ['scrub-patterns'] },
  'sonata-audit': { tools: ['read', 'grep', 'glob'], writes: [], spawns: false, skills: ['runtime-probe', 'audit-method'] },
  'sonata-merge': { tools: ['read', 'grep', 'glob', 'bash'], writes: [], spawns: false, skills: [] },
  'sonata-ask': { tools: ['read', 'grep', 'glob'], writes: [], spawns: false, skills: [] },
  'sonata-spec': { tools: ['read', 'grep', 'glob', 'write'], writes: [artifactWriteScope(ARTIFACT.spec)], spawns: false, skills: [] },
  'sonata-product': { tools: ['read', 'grep', 'glob', 'write'], writes: [artifactWriteScope(ARTIFACT.product)], spawns: false, skills: ['product-scenarios'] },
  'sonata-plan': { tools: ['read', 'grep', 'glob', 'write', 'exit_plan_mode'], writes: [artifactWriteScope(ARTIFACT.plan)], spawns: false, skills: ['plan-method'] },
  'sonata-caption': { tools: ['read', 'grep', 'glob', 'bash', 'write', 'subagent', 'wait_agent', 'todo_write'], writes: ['<cwd>/**'], spawns: true, skills: ['parallel-dispatch', 'caption-ledger', 'caption-evidence', 'worktree-dev'] },
  'sonata-pua': { tools: [], writes: [], spawns: false, skills: [] },
  'sonata-correct': { tools: ['read', 'grep', 'glob', 'bash', 'write'], writes: ['<cwd>/**', artifactWriteScope(ARTIFACT.correct)], spawns: false, skills: ['regression-proof'] },
  'sonata-status': { tools: [], writes: [], spawns: false, skills: [] },
  'sonata-cancel': { tools: [], writes: [], spawns: false, skills: [] },
}
