import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Load one role persona from its own directory.
 *
 * A role is a directory holding `AGENT.md` (the resident persona) plus optional
 * `references/`, `examples/` and `skills/` siblings that the persona points at.
 * This is pure file IO: no host, no product path. The product decides where its
 * roles live and passes the directory in.
 *
 * @param {string} directory - absolute path of the role directory.
 * @returns {{ directory: string, text: string }}
 */
export function loadPersona(directory) {
  if (typeof directory !== 'string' || !directory.trim()) {
    throw new TypeError('loadPersona needs a role directory')
  }
  return {
    directory,
    text: readFileSync(join(directory, 'AGENT.md'), 'utf8'),
  }
}
