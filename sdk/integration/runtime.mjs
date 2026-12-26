import { randomUUID } from 'node:crypto'

import { mountRoleSkills } from './skills.mjs'

/**
 * System-prompt section that carries a child's persona.
 *
 * Not `deployment:persona-prefix`: that is the host's own section name, and a different name is
 * what makes this an addition beside the deployment persona instead of a shadow of it. The order
 * comes from the host's closed enum (`DEPLOYMENT_PERSONA_PREFIX` is an order key, not a section
 * name) with a literal fallback, because `section()` rejects a non-finite order and an unknown key
 * returns `undefined`.
 */
const PERSONA_SECTION = 'sonata:persona-prefix'
const PERSONA_ORDER_NAME = 'DEPLOYMENT_PERSONA_PREFIX'

/** Delegation tools a review/simplify child must not call: it must not fan out again. */
const DELEGATE_TOOLS = [
  'subagent',
  'subagent_fork',
  'workflow',
  'list_agents',
  'send_message',
  'wait_agent',
  'interrupt_agent',
  'summon_expert',
  'summon_experts',
  'list_experts',
]

/**
 * Run one isolated subagent with an injected persona.
 *
 * Requires the native `spawn` provider, whose `inheritsParentContext` is false:
 * the child must read the code itself instead of inheriting this conversation.
 * Without that, a review only sees what the main agent already believes.
 *
 * The persona is attached from an `agent/created` listener keyed on the child id
 * the plugin hands the host. The listener stays up until the run is over, because
 * the child may be created after `startActivation` resolves; if it were removed
 * the moment the activation settled, the persona would silently never attach.
 * When the run finishes without the listener ever firing, the child ran without
 * a persona — which is exactly the silent failure this function refuses to allow.
 */
export async function runIsolatedAgent(ctx, parent, options) {
  const { persona, prompt, label, signal, model, allow, t } = options
  // The role's skills ride with the child, not with the session that asked for it: the child is
  // the only agent whose work they describe, and its scope disposes them when it ends.
  const skills = Array.isArray(options.skills) ? options.skills : []

  const subagents = ctx.subagents
  if (!subagents) throw new Error(t('error.noProvider'))
  if (typeof subagents.startActivation !== 'function') throw new Error(t('error.noActivation'))

  const provider = subagents.getProvider('spawn')
  if (!provider) throw new Error(t('error.noProvider'))
  if (provider.inheritsParentContext) throw new Error(t('error.noProvider'))

  const childId = randomUUID()
  // `deny` takes any name, including one nothing offers yet, so the delegation list does not need
  // filtering: a host that lacks those tools simply has nothing to remove.
  const deny = DELEGATE_TOOLS
  /**
   * `allow` masks the *inherited* tools — every entry it does not name is gone — so a child handed
   * a read-only list cannot write even if its persona asks it to. Two limits worth knowing:
   * a tool a provider registers in the child's **own** scope stays visible (the mask covers the
   * inherited layer, not the agent's own registrations), and every name here must be one the child
   * inherits. A host with none of the named tools is a failure, not a fallback to `deny` — that
   * would quietly hand back the full tool set on the one command that promises not to touch files.
   */
  const visible = (name) => ctx.tools.get(name) !== undefined || ctx.tools.get(name, parent) !== undefined
  const allowList = Array.isArray(allow)
    ? allow.filter(visible)
    : []
  if (Array.isArray(allow) && !allowList.length) throw new Error(t('error.noTools'))

  /**
   * Attach the persona and the tool mask to one child.
   *
   * Idempotent on purpose: `agent/created` may be missed (the child is created
   * before the parent's context is listening), and the same function is called
   * once more right after activation resolves, so the run cannot silently
   * continue as an unrestricted, persona-less agent.
   */
  let injected = false
  let maskFailure
  let attachFailure
  const attach = (agent) => {
    if (injected) return
    try {
      // The mask goes on first: with `injected` set before it, a rejected `allow` name would leave a
      // child that is marked as attached, unrestricted, and reported as a normal run.
      try {
        if (allowList.length) agent.ctx.tools.restrict({ allow: allowList })
        else if (deny.length) agent.ctx.tools.restrict({ deny })
      } catch (error) {
        maskFailure = error
      }
      agent.ctx.systemPrompt.section({
        name: PERSONA_SECTION,
        order: agent.ctx.systemPrompt.getSectionOrder(PERSONA_ORDER_NAME) ?? 100,
        text: persona,
      })
      if (skills.length) mountRoleSkills(agent, skills)
      injected = true
    } catch (error) {
      // This runs inside a serial `agent/created` listener, where a throw fails the whole child
      // creation. Recording it keeps the run reportable instead of turning our bug into "the host
      // could not start an agent".
      attachFailure = error
    }
  }
  const stopWatching = ctx.on('agent/created', ({ agent }) => {
    if (agent.id !== childId) return
    attach(agent)
  })

  let activation
  try {
    // 0.2.2-rc.1 takes a nested `request`; rc.2+ takes a flat spec and exposes
    // `rootOf`. Keep both so the declared engine range stays honest.
    const flat = typeof subagents.rootOf === 'function'
    const request = {
      parent,
      prompt: [{ type: 'text', text: prompt }],
      ...(model ? { agentOptions: { model } } : {}),
    }
    activation = await subagents.startActivation({
      provider: 'spawn',
      label,
      childId,
      signal,
      delivery: 'caller',
      ...(flat ? request : { request }),
    })

    const result = await activation.result
    if (signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' })
    // A mask that never landed is reported, not swallowed: the child did the work either way, so
    // the report says the boundary was missing instead of implying a contained run.
    if (maskFailure) throw new Error(`${t('error.noMask')} (${maskFailure.message ?? maskFailure})`)
    if (attachFailure) throw new Error(`${t('error.noPersona')} (${attachFailure.message ?? attachFailure})`)
    if (result.stopReason !== 'completed') {
      const detail = result.diagnostic ? ` — ${result.diagnostic}` : ''
      throw new Error(`${t('error.noResult')} (${result.stopReason}${detail})`)
    }
    const text = result.output
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('')
      .trim()
    if (!text) throw new Error(t('error.noResult'))
    // `agent/created` is serial and fires before `startActivation` resolves, so a child this
    // listener never saw is a child that ran without the persona. The host publishes no `agent` on
    // the activation (there is an `activationAgent()` helper on the internal handle), so there is
    // no second channel to fall back to: fail loudly instead of reporting a persona-less run.
    if (!injected) throw new Error(t('error.noPersona'))
    return text
  } finally {
    stopWatching()
    if (activation) {
      try {
        await activation.dispose()
      } catch {
        /* the session may already be gone */
      }
    }
  }
}
