import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Where a role's own skill lives: `agents/<role>/skills/<name>/SKILL.md`.
 *
 * Deliberately *outside* every root the host scans for skills (`.dsh/skills`,
 * `.agents/skills`, the user roots and the bundled set). An idle role therefore
 * has no entry in any session's catalog: the capability does not exist until
 * somebody runs the command that owns it. A test asserts the location, because
 * moving these files into `.agents/skills` would silently turn every role's
 * skill into a globally visible one.
 */
const SKILL_FILE = 'SKILL.md'

/** Frontmatter keys this loader understands. Anything else is kept but unused. */
const KNOWN = new Set(['name', 'description', 'whenToUse', 'disable-model-invocation', 'user-invocable'])

/**
 * Read the flat `key: value` frontmatter a SKILL.md uses.
 *
 * Why not a YAML parser: this plugin ships no runtime dependencies (see AGENTS.md), and a skill
 * header is a handful of scalars. A value that needs real YAML — a list, a nested map — is a sign
 * the file is trying to be a persona; the caller gets `undefined` for it rather than half of it.
 */
export function parseFrontmatter(text) {
  const normalized = String(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  if (!normalized.startsWith('---\n')) return undefined
  const end = normalized.indexOf('\n---', 3)
  if (end === -1) return undefined
  const head = normalized.slice(4, end)
  const body = normalized.slice(end + 4).replace(/^\n/, '').replace(/\s+$/, '')
  const data = {}
  for (const line of head.split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    const at = line.indexOf(':')
    if (at <= 0) return undefined
    const key = line.slice(0, at).trim()
    let value = line.slice(at + 1).trim()
    if (value.startsWith('"') && value.endsWith('"') && value.length > 1) value = value.slice(1, -1)
    else if (value.startsWith("'") && value.endsWith("'") && value.length > 1) value = value.slice(1, -1)
    data[key] = value
  }
  return { data, body }
}

/** `false` written any of the ways a person writes it in a header. */
function isFalse(value) {
  if (value === undefined) return false
  return ['false', 'no', 'off', '0'].includes(String(value).toLowerCase())
}

/**
 * The skills one role declares, read from disk.
 *
 * `declared` is the surface list and the only authority: a skill folder nobody declared is not
 * mounted (otherwise the folder list, not the table, would decide what a role can do). A declared
 * name with no folder is returned in `missing` instead of throwing — a packaging mistake should
 * make a command report less capability, not refuse to run.
 */
export function roleSkills(directory, declared = []) {
  const skills = []
  const missing = []
  for (const name of declared) {
    const base = join(directory, 'skills', name)
    const file = join(base, SKILL_FILE)
    if (!existsSync(file)) {
      missing.push(name)
      continue
    }
    const parsed = parseFrontmatter(readFileSync(file, 'utf8'))
    if (!parsed) {
      missing.push(name)
      continue
    }
    const declaredName = String(parsed.data.name ?? '').trim()
    const description = String(parsed.data.description ?? '').trim()
    const whenToUse = String(parsed.data.whenToUse ?? parsed.data['when-to-use'] ?? '').trim()
    const skill = {
      name: declaredName || name,
      description,
      ...(whenToUse ? { whenToUse } : {}),
      directory: base,
      path: file,
      content: parsed.body.trim(),
    }
    if (isFalse(parsed.data['disable-model-invocation'])) skill.modelInvocable = false
    if (isFalse(parsed.data['user-invocable'])) skill.userInvocable = false
    if (!skill.description) {
      missing.push(name)
      continue
    }
    skills.push(skill)
  }
  return { skills, missing }
}

/** Skill folders a role has on disk, whether declared or not; the report uses it, nothing mounts it. */
export function discoverSkills(directory) {
  const root = join(directory, 'skills')
  if (!existsSync(root)) return []
  return readdirSync(root).filter((name) => {
    const file = join(root, name, SKILL_FILE)
    return existsSync(file) && statSync(file).isFile()
  })
}

/**
 * One registration payload.
 *
 * `source` is required by the host's type but only labels *where the file came from*: `custom` is
 * the `customSkillDirs` root, and a runtime registration is `runtime`. Using `custom` here would
 * file a plugin-provided skill under the wrong precedence tier when the host merges layers.
 */
function registration(skill) {
  return {
    name: skill.name,
    description: skill.description,
    ...(skill.whenToUse ? { whenToUse: skill.whenToUse } : {}),
    content: skill.content,
    source: 'runtime',
    path: skill.path,
    resourceBase: { kind: 'directory', path: skill.directory },
    invocation: {
      modelInvocable: skill.modelInvocable !== false,
      userInvocable: skill.userInvocable === true,
    },
  }
}

/**
 * Mount one run's skills into that run's own scope, and nowhere else.
 *
 * The registry files a registration into the layer of the calling context's scope, so
 * `agent.ctx.skills.register` belongs to this agent alone: another session never sees it, and the
 * registration dies with the agent's scope. One mount per agent is the rule — running a second
 * command replaces the first role's skills instead of stacking them, which is the difference
 * between "this capability exists while I use it" and "everything I ever ran is still here".
 *
 * Returns what happened rather than throwing: a host without `skills` is a host where the persona
 * is the only carrier, and the caller has to say so in the message instead of pretending.
 */
export function mountRoleSkills(agent, skills, previous) {
  previous?.dispose?.()
  if (!skills.length) return { mounted: [], missing: [], dispose() {}, fallback: false }
  const registry = agent?.ctx?.skills
  if (typeof registry?.register !== 'function') {
    return { mounted: [], missing: [], dispose() {}, fallback: true }
  }
  const disposers = []
  const mounted = []
  for (const skill of skills) {
    try {
      const dispose = registry.register(registration(skill))
      if (typeof dispose === 'function') disposers.push(dispose)
      mounted.push(skill.name)
    } catch {
      /* a duplicate or a reserved name: the run continues with the skills that did mount */
    }
  }
  return {
    mounted,
    missing: [],
    fallback: mounted.length === 0,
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
