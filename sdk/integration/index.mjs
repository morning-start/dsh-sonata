/**
 * The DSH integration half of the sonata SDK.
 *
 * This layer knows Cordis/DSH services (`ctx.commands`, `ctx.subagents`,
 * `ctx.systemPrompt`, `ctx.tools`, `ctx.goals`, `agent.ctx.get('skills')`). It depends on
 * the independent kit + contract, never the other way around. Built-in commands
 * import this same entry — there is no second code path.
 */
export { connectCommandPack } from './register.mjs'
export { createDshHost } from './host.mjs'
export { SessionCommand } from './session-command.mjs'
export { runIsolatedAgent } from './runtime.mjs'
export { mountRoleSkills } from './skills.mjs'
export { readHostLocale } from './i18n.mjs'
export {
  CONTRACT_VERSION,
  REASON_CODES,
  defineCommand,
  defineCommandPack,
  validateCommandSpec,
  validateCommandPack,
} from '../contract/index.mjs'
