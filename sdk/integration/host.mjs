import { Journal } from '../kit/journal.mjs'
import { createTranslator, resolveLocale } from '../kit/i18n.mjs'
import { parseReport, renderReport } from '../kit/report.mjs'
import { readHostLocale } from './i18n.mjs'
import { runIsolatedAgent } from './runtime.mjs'

/**
 * Build the host object a command shell needs from a DSH context.
 *
 * This is the whole DSH handshake in one place: every host service is read
 * optionally (a host without `goals` or `subprocess` still loads), every port has
 * a default, and the product layer may override or add fields through
 * `options.extra` (or by passing `options.host` to `connectCommandPack`).
 *
 * The defaults mirror what the built-in commands rely on:
 *   - journal: `reportDirectory` or `$DSH_HOME/sonata` (see `Journal.defaultDirectory`)
 *   - cwd: the host's `workingDirectory` projection, then `agent.session.header.cwd`
 *   - locale: `options.locale` if forced, otherwise the host's `locale.preference`
 *   - deliver: `agent.followup(message)`
 *   - isolated run: the native `spawn` provider through `runIsolatedAgent`
 */
export function createDshHost(ctx, options = {}) {
  const fallbackLocale = options.fallbackLocale ?? resolveLocale(options.locale)
  const forcedLocale = options.locale === undefined ? undefined : resolveLocale(options.locale)
  const translate = typeof options.translate === 'function'
    ? options.translate
    : options.messages
      ? createTranslator({ messages: options.messages, fallback: options.fallbackLocale ?? 'en' })
      : (locale, key) => key
  const journal = options.journal ?? new Journal(options.reportDirectory ?? Journal.defaultDirectory())
  const running = options.running ?? new Map()

  const localeNow = typeof options.localeNow === 'function'
    ? options.localeNow
    : () => forcedLocale ?? readHostLocale(ctx, fallbackLocale)

  const cwdOf = typeof options.cwdOf === 'function'
    ? options.cwdOf
    : (agent) => {
      try {
        const workingDirectory = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : undefined
        const resolved = workingDirectory?.get?.(agent?.session)
        if (typeof resolved === 'string' && resolved) return resolved
      } catch {
        /* a host without that projection falls back to the header below */
      }
      return agent?.session?.header?.cwd
    }

  const subprocess = options.subprocess !== undefined
    ? options.subprocess
    : (typeof ctx.get === 'function' ? ctx.get('subprocess') : undefined)
  const goals = options.goals !== undefined
    ? options.goals
    : (typeof ctx.get === 'function' ? ctx.get('goals') : undefined)

  const host = {
    ctx,
    journal,
    running,
    runTimeoutMs: options.runTimeoutMs ?? 30 * 60_000,
    planMaxAgeMs: options.planMaxAgeMs ?? 60 * 60_000,
    goalRounds: options.goalRounds ?? 8,
    goals,
    subprocess,
    translate,
    localeNow,
    cwdOf,
    deliver: typeof options.deliver === 'function'
      ? options.deliver
      : (agent, message) => {
        try {
          agent.followup(message)
        } catch {
          /* session disposed or unavailable */
        }
      },
    runIsolatedAgent: typeof options.runIsolatedAgent === 'function'
      ? options.runIsolatedAgent
      : (agent, isolatedOptions) => runIsolatedAgent(ctx, agent, isolatedOptions),
    parseReport: options.parseReport ?? parseReport,
    renderReport: options.renderReport ?? renderReport,
    ...(options.sourceKind ? { sourceKind: options.sourceKind } : {}),
  }

  for (const [key, value] of Object.entries(options.extra ?? {})) host[key] = value
  return host
}
