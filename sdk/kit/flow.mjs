import { resolveScope, scopeHasChanges, scopeInstruction, scopeLabel, selectScope } from './selection.mjs'
import { outputLanguage } from './i18n.mjs'
import { parseReport, renderReport } from './report.mjs'
import { STATE } from './lifecycle.mjs'

/**
 * The command flow, independent of any host.
 *
 * One task command does the same thing everywhere: settle the scope, choose the
 * mode, build the prompt the persona receives, journal the run, hand the persona
 * to an isolated runner, then parse and render whatever came back. This module
 * holds that whole sequence and nothing host-specific: every host interaction is
 * a port in `ports`, so a plain Node script can drive the same flow as the DSH
 * adapter does.
 *
 * Ports (all optional unless noted):
 *   journal          { read(sessionId), write(sessionId, record) }  — durable run record
 *   translate        (locale, key) => string                       — chrome copy
 *   cwdOf            (agent) => string                             — effective working directory
 *   now              () => number                                  — epoch milliseconds
 *   planMaxAgeMs     number                                        — approved-plan freshness
 *   parseReport      (raw) => report                               — defaults to the kit parser
 *   renderReport     (report, t) => string                         — defaults to the kit renderer
 *   runIsolatedAgent (agent, options) => Promise<string>           — required by execute()
 *   roleSkills       () => { skills: [] }                          — skills handed to the child
 *   ctx              any                                           — forwarded to selectScope
 */
export function createCommandFlow({ spec, ports } = {}) {
  if (!spec || typeof spec !== 'object') throw new TypeError('createCommandFlow needs a command spec')
  if (!ports || typeof ports !== 'object') throw new TypeError('createCommandFlow needs ports')

  const now = typeof ports.now === 'function' ? ports.now : Date.now
  const iso = () => new Date(now()).toISOString()
  const planMaxAgeMs = ports.planMaxAgeMs ?? 60 * 60_000

  const translate = (locale, key) => {
    if (typeof ports.translate === 'function') return ports.translate(locale, key)
    return key
  }

  const description = (locale) => {
    if (typeof spec.description === 'string' && spec.description.trim()) return spec.description
    if (typeof spec.descriptionKey === 'string') return translate(locale, spec.descriptionKey)
    return spec.name
  }

  async function record(sessionId, entry) {
    if (!sessionId || typeof ports.journal?.write !== 'function') return
    await ports.journal.write(sessionId, entry).catch(() => undefined)
  }

  async function approvedPlan(sessionId, scope) {
    if (!sessionId || typeof ports.journal?.read !== 'function') return undefined
    const previous = await ports.journal.read(sessionId).catch(() => undefined)
    if (!previous || previous.state !== STATE.FINISHED || previous.command !== spec.command) return undefined
    if (previous.mode !== 'dry-run' || previous.scope !== scope) return undefined
    if (typeof previous.result !== 'string' || !previous.result.trim()) return undefined
    const age = now() - Date.parse(previous.at ?? '')
    if (!Number.isFinite(age) || age > planMaxAgeMs) return undefined
    return previous.result
  }

  async function buildPrompt({ scope, mode, cwd, locale, signal, inline, plan }) {
    const chinese = String(locale).startsWith('zh')
    // A command whose dry run is a report rather than a plan (a read-only report command) names
    // its own instruction by key, so the wording is translated with the rest of
    // the chrome instead of being frozen in one language here.
    const dryRunLine = spec.dryRunKey
      ? translate(locale, spec.dryRunKey)
      : chinese ? '只出计划，不要改任何文件。' : (spec.dryRunText ?? 'Report only. Change no files.')
    const modeLine = mode === 'dry-run'
      ? dryRunLine
      : (chinese
        ? '按计划修改，并验证行为不变；验证不通过就回退那一处改动并如实报告。'
        : 'Apply the changes, then verify that behavior is unchanged. If verification fails, revert that change and report it.')
    const deliveryKey = spec.deliveryKey
    const delivery = deliveryKey
      ? translate(locale, deliveryKey)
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

  /**
   * Resolve the scope and assemble the task text.
   *
   * Both delivery paths need the same thing — a concrete scope, a mode, the
   * approved plan, the prompt — and differ only in what they do with it. Keeping
   * the resolution here means the two paths cannot drift apart.
   */
  async function resolveTask(agent, rawInput, signal, locale, t, sessionId, report, inline) {
    const cwd = (typeof ports.cwdOf === 'function' ? ports.cwdOf(agent) : undefined) ?? agent?.session?.header?.cwd
    if (!cwd) throw new Error(t('error.noCwd'))

    const { scope: symbolic } = await selectScope(ports.ctx, agent, rawInput, signal, t, spec.defaultScope ?? 'project')
    if (!symbolic) throw new Error(t('error.noScope'))
    const scope = await resolveScope(symbolic, { cwd, signal })
    if (!(await scopeHasChanges(scope, { cwd, signal }))) throw new Error(t('error.emptyScope'))

    const mode = spec.forceDryRun || report ? 'dry-run' : 'apply'
    // An apply run that follows an approved plan executes that plan; re-deriving
    // it would let the two runs disagree about what was approved.
    const plan = mode === 'apply' && spec.followsPlan
      ? await approvedPlan(sessionId, scopeLabel(scope))
      : undefined
    const prompt = await buildPrompt({ scope, mode, cwd, locale, signal, inline, plan })
    // The default scope is decided from the tree, so the receipt has to say
    // which one it landed on — otherwise "current branch" hides whether the
    // uncommitted work or the committed work is being looked at.
    const receipt = t(queuedKey(report, !inline)).replace('{scope}', scopeLabel(scope))

    return { scope, mode, prompt, receipt }
  }

  /** Resolve the scope and assemble the task text (shared by both paths). */
  async function prepare(agent, rawInput, signal, locale, t, sessionId, report) {
    const { scope, mode, prompt } = await resolveTask(agent, rawInput, signal, locale, t, sessionId, report, true)

    await record(sessionId, {
      state: STATE.SUBMITTED,
      command: spec.command,
      scope: scopeLabel(scope),
      mode,
      at: iso(),
    })

    return prompt
  }

  /** The isolated run: same preparation, then the child, then the report text. */
  async function execute(agent, { scope, mode, prompt }, signal, locale, t, sessionId) {
    await record(sessionId, {
      state: STATE.RUNNING,
      command: spec.command,
      scope: scopeLabel(scope),
      mode,
      at: iso(),
    })

    if (typeof ports.runIsolatedAgent !== 'function') {
      throw new Error(t('error.noProvider'))
    }
    const skills = typeof ports.roleSkills === 'function' ? ports.roleSkills() : { skills: [] }
    const raw = await ports.runIsolatedAgent(agent, {
      persona: `${spec.persona.text}\n\n${outputLanguage(locale)}`,
      prompt,
      label: description(locale),
      signal,
      model: spec.model,
      allow: spec.allow,
      skills: skills?.skills ?? [],
      t,
    })

    const parse = typeof ports.parseReport === 'function' ? ports.parseReport : parseReport
    const render = typeof ports.renderReport === 'function' ? ports.renderReport : renderReport
    const body = spec.structured ? render(parse(raw), t) : raw
    const text = [`> ${scopeLabel(scope)} · ${mode}`, '', body].join('\n')

    await record(sessionId, {
      state: STATE.FINISHED,
      command: spec.command,
      scope: scopeLabel(scope),
      mode,
      result: text,
      at: iso(),
    })

    return text
  }

  return { approvedPlan, buildPrompt, resolveTask, prepare, execute, record }
}

/** The receipt wording after a task was settled, before the work runs. */
export function queuedKey(report, isolated) {
  if (report) return isolated ? 'cmd.queuedPlanSub' : 'cmd.queuedPlan'
  return isolated ? 'cmd.queuedSub' : 'cmd.queued'
}
