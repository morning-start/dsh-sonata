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
