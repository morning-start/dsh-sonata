import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { CONTRACT_VERSION, validateCommandPack } from '../contract/index.mjs'

/**
 * A journal port backed by a Map. Same shape as `Journal` (the fs-backed port),
 * so a flow driven by it behaves exactly like one driven by the real journal.
 */
export function createMemoryJournal(initial = {}) {
  const records = new Map(Object.entries(initial))
  return {
    records,
    async read(sessionId) {
      return records.get(sessionId)
    },
    async write(sessionId, record) {
      records.set(sessionId, { version: 1, ...record })
    },
  }
}

/**
 * A minimal agent object for driving a flow or a command shell without a host.
 * `messages` collects everything delivered through `followup` / `steer`.
 */
export function createFakeAgent({ cwd = process.cwd(), sessionId = 'fake-session', id = 'fake-agent' } = {}) {
  const messages = []
  const agent = {
    id,
    session: { id: sessionId, header: { cwd } },
    messages,
    async followup(message) {
      messages.push(message)
    },
    async steer(message) {
      messages.push(message)
    },
  }
  return agent
}

/**
 * Conformance check for a command pack.
 *
 * Runs the contract validation plus the packaging rule the contract cannot see:
 * every declared persona directory must actually hold an `AGENT.md`. Returns
 * `{ ok, contractVersion, problems }` and never throws.
 */
export function checkCommandPack(pack, { personaFiles = true } = {}) {
  const result = validateCommandPack(pack)
  const problems = [...result.problems]
  if (personaFiles && Array.isArray(pack?.commands)) {
    pack.commands.forEach((spec, index) => {
      const directory = spec?.persona?.directory
      if (typeof directory === 'string' && directory.trim() && !existsSync(join(directory, 'AGENT.md'))) {
        problems.push({
          path: `commands[${index}].persona.directory`,
          code: 'missing-persona-file',
          message: `AGENT.md not found in ${directory}`,
        })
      }
    })
  }
  return { ok: problems.length === 0, contractVersion: CONTRACT_VERSION, problems }
}
