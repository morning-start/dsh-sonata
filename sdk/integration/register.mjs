import { defineCommandPack, formatProblems, validateCommandPack } from '../contract/index.mjs'
import { SessionCommand } from './session-command.mjs'
import { createDshHost } from './host.mjs'

/**
 * Connect a validated command pack to a DSH context.
 *
 * This is the one handshake a third-party plugin needs:
 *
 *   connectCommandPack(ctx, defineCommandPack({ id, commands }))
 *
 * Every declared command is bound to the same `SessionCommand` shell the
 * built-in commands use — same scope/flags, same journal, same lifecycle, same
 * delivery shape. Without a DSH host the same pack still passes
 * `validateCommandPack` and its declarations run through `sdk/kit`.
 *
 * Returns a structured result `{ ok, registered, host, dispose }`. An invalid
 * pack throws at connect time (authoring mistakes fail loudly, at load time).
 */
export function connectCommandPack(ctx, pack, options = {}) {
  const result = validateCommandPack(pack)
  if (!result.ok) throw new Error(`invalid command pack: ${formatProblems(result.problems)}`)
  const normalized = defineCommandPack(pack)

  const host = options.host ?? createDshHost(ctx, {
    ...options,
    sourceKind: options.sourceKind ?? normalized.sourceKind,
  })
  if (!host.sourceKind && normalized.sourceKind) host.sourceKind = normalized.sourceKind

  const disposers = []
  const registered = []
  for (const spec of normalized.commands) {
    const command = new SessionCommand(spec, host)
    const dispose = command.register(ctx)
    if (typeof dispose === 'function') disposers.push(dispose)
    registered.push(spec.name)
  }

  return {
    ok: true,
    registered,
    host,
    dispose() {
      for (const dispose of disposers.splice(0)) {
        try {
          dispose()
        } catch {
          /* the scope may already be gone */
        }
      }
    },
  }
}
