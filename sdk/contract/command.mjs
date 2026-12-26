/**
 * The command spec contract: what a usable command declaration looks like.
 *
 * This is the data half of the SDK. `defineCommand` / `defineCommandPack` are
 * the authoring entry points; `validateCommandSpec` / `validateCommandPack`
 * return structured problems instead of throwing, so a conformance suite or a
 * plugin health check can report every issue at once.
 */

export const CONTRACT_VERSION = '1.0'

export const COMMAND_KINDS = Object.freeze(['task', 'inject', 'local'])

export const REASON_CODES = Object.freeze({
  INVALID_SPEC: 'invalid-spec',
  INVALID_PACK: 'invalid-pack',
  UNKNOWN_FIELD: 'unknown-field',
  MISSING_FIELD: 'missing-field',
  INVALID_TYPE: 'invalid-type',
  INVALID_NAME: 'invalid-name',
  DUPLICATE_NAME: 'duplicate-name',
})

const NAME_PATTERN = /^[a-z][a-z0-9_-]*$/

/** Every field the command shell reads. A misspelled field is a hard problem, not a silent default. */
const KNOWN_SPEC_FIELDS = new Set([
  'name',
  'command',
  'kind',
  'description',
  'descriptionKey',
  'hint',
  'hintKey',
  'persona',
  'defaultScope',
  'buildText',
  'receipt',
  'model',
  'forceDryRun',
  'followsPlan',
  'structured',
  'dryRunText',
  'dryRunKey',
  'deliveryKey',
  'facts',
  'alwaysIsolated',
  'allow',
  'skills',
  'validate',
  'early',
  'beforeInject',
  'installSync',
  'team',
  'systemNote',
  'goalObjective',
  'run',
])

const FUNCTION_FIELDS = ['buildText', 'receipt', 'run', 'validate', 'early', 'beforeInject', 'facts', 'systemNote', 'goalObjective']
const BOOLEAN_FIELDS = ['forceDryRun', 'followsPlan', 'structured', 'alwaysIsolated', 'installSync', 'team']
const STRING_FIELDS = [
  'command',
  'description',
  'descriptionKey',
  'hint',
  'hintKey',
  'defaultScope',
  'model',
  'dryRunText',
  'dryRunKey',
  'deliveryKey',
]

const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const nonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0

function addProblem(problems, path, code, message) {
  problems.push({ path, code, message })
}

function validatePersona(persona, path, problems) {
  if (!isPlainObject(persona)) {
    addProblem(problems, path, REASON_CODES.INVALID_TYPE, 'persona must be an object { directory, text }')
    return
  }
  if (!nonEmptyString(persona.directory)) {
    addProblem(problems, `${path}.directory`, REASON_CODES.MISSING_FIELD, 'persona.directory must be a non-empty string')
  }
  if (!nonEmptyString(persona.text)) {
    addProblem(problems, `${path}.text`, REASON_CODES.MISSING_FIELD, 'persona.text must be a non-empty string')
  }
  for (const key of Object.keys(persona)) {
    if (!['directory', 'text'].includes(key)) {
      addProblem(problems, `${path}.${key}`, REASON_CODES.UNKNOWN_FIELD, `unknown persona field "${key}"`)
    }
  }
}

/**
 * Check one command declaration and return every problem found.
 *
 * @param {unknown} spec
 * @returns {{ ok: boolean, problems: Array<{ path: string, code: string, message: string }> }}
 */
export function validateCommandSpec(spec) {
  const problems = []
  if (!isPlainObject(spec)) {
    addProblem(problems, 'spec', REASON_CODES.INVALID_TYPE, 'command spec must be an object')
    return { ok: false, problems }
  }

  for (const key of Object.keys(spec)) {
    if (!KNOWN_SPEC_FIELDS.has(key)) {
      addProblem(problems, key, REASON_CODES.UNKNOWN_FIELD, `unknown command spec field "${key}"`)
    }
  }

  if (!nonEmptyString(spec.name) || !NAME_PATTERN.test(spec.name)) {
    addProblem(problems, 'name', REASON_CODES.INVALID_NAME, 'name must match ^[a-z][a-z0-9_-]*$')
  }

  const kind = spec.kind ?? 'task'
  if (!COMMAND_KINDS.includes(kind)) {
    addProblem(problems, 'kind', REASON_CODES.INVALID_TYPE, `kind must be one of: ${COMMAND_KINDS.join(', ')}`)
  }

  if (!nonEmptyString(spec.description) && !nonEmptyString(spec.descriptionKey)) {
    addProblem(problems, 'description', REASON_CODES.MISSING_FIELD, 'declare descriptionKey (translated) or description (literal)')
  }

  for (const key of STRING_FIELDS) {
    if (spec[key] !== undefined && !nonEmptyString(spec[key])) {
      addProblem(problems, key, REASON_CODES.INVALID_TYPE, `${key} must be a non-empty string when present`)
    }
  }
  for (const key of FUNCTION_FIELDS) {
    if (spec[key] !== undefined && typeof spec[key] !== 'function') {
      addProblem(problems, key, REASON_CODES.INVALID_TYPE, `${key} must be a function when present`)
    }
  }
  for (const key of BOOLEAN_FIELDS) {
    if (spec[key] !== undefined && typeof spec[key] !== 'boolean') {
      addProblem(problems, key, REASON_CODES.INVALID_TYPE, `${key} must be a boolean when present`)
    }
  }
  if (spec.allow !== undefined) {
    if (!Array.isArray(spec.allow) || spec.allow.some((name) => !nonEmptyString(name))) {
      addProblem(problems, 'allow', REASON_CODES.INVALID_TYPE, 'allow must be an array of non-empty tool names')
    }
  }
  if (spec.skills !== undefined) {
    if (!Array.isArray(spec.skills) || spec.skills.some((name) => !nonEmptyString(name))) {
      addProblem(problems, 'skills', REASON_CODES.INVALID_TYPE, 'skills must be an array of non-empty skill folder names')
    }
  }

  if (spec.persona !== undefined) validatePersona(spec.persona, 'persona', problems)

  if (kind === 'task' && spec.persona === undefined) {
    addProblem(problems, 'persona', REASON_CODES.MISSING_FIELD, 'a task command needs a persona { directory, text }')
  }
  if (kind === 'inject') {
    if (typeof spec.buildText !== 'function') {
      addProblem(problems, 'buildText', REASON_CODES.MISSING_FIELD, 'an inject command needs buildText')
    }
    if (typeof spec.receipt !== 'function') {
      addProblem(problems, 'receipt', REASON_CODES.MISSING_FIELD, 'an inject command needs receipt')
    }
  }
  if (kind === 'local' && typeof spec.run !== 'function') {
    addProblem(problems, 'run', REASON_CODES.MISSING_FIELD, 'a local command needs run')
  }

  return { ok: problems.length === 0, problems }
}

/** Format contract problems for an Error message. */
export function formatProblems(problems = []) {
  return problems.map((problem) => `${problem.path}: ${problem.message}`).join('; ')
}

/**
 * Validate and normalize one command declaration.
 *
 * Defaults match the shell's behavior: `kind` defaults to `task`, and a task
 * command's journal label (`command`) defaults to its registered `name`.
 * Throws on an invalid declaration — authoring mistakes fail at load time.
 */
export function defineCommand(spec) {
  const result = validateCommandSpec(spec)
  if (!result.ok) throw new Error(`invalid command spec: ${formatProblems(result.problems)}`)
  const kind = spec.kind ?? 'task'
  return {
    ...spec,
    kind,
    ...(kind === 'task' && !spec.command ? { command: spec.name } : {}),
  }
}

const KNOWN_PACK_FIELDS = new Set(['id', 'commands', 'sourceKind', 'description'])
const PACK_ID_PATTERN = /^[a-z][a-z0-9_-]*$/

/**
 * Check a command pack (one plugin's set of commands) and return every problem.
 *
 * @param {unknown} pack
 * @returns {{ ok: boolean, problems: Array<{ path: string, code: string, message: string }> }}
 */
export function validateCommandPack(pack) {
  const problems = []
  if (!isPlainObject(pack)) {
    addProblem(problems, 'pack', REASON_CODES.INVALID_TYPE, 'command pack must be an object')
    return { ok: false, problems }
  }
  for (const key of Object.keys(pack)) {
    if (!KNOWN_PACK_FIELDS.has(key)) {
      addProblem(problems, key, REASON_CODES.UNKNOWN_FIELD, `unknown command pack field "${key}"`)
    }
  }
  if (!nonEmptyString(pack.id) || !PACK_ID_PATTERN.test(pack.id)) {
    addProblem(problems, 'id', REASON_CODES.INVALID_NAME, 'id must match ^[a-z][a-z0-9_-]*$')
  }
  for (const key of ['sourceKind', 'description']) {
    if (pack[key] !== undefined && !nonEmptyString(pack[key])) {
      addProblem(problems, key, REASON_CODES.INVALID_TYPE, `${key} must be a non-empty string when present`)
    }
  }
  if (!Array.isArray(pack.commands) || pack.commands.length === 0) {
    addProblem(problems, 'commands', REASON_CODES.MISSING_FIELD, 'commands must be a non-empty array')
    return { ok: false, problems }
  }

  const names = new Set()
  pack.commands.forEach((spec, index) => {
    const path = `commands[${index}]`
    const result = validateCommandSpec(spec)
    for (const problem of result.problems) {
      addProblem(problems, `${path}.${problem.path}`, problem.code, problem.message)
    }
    if (isPlainObject(spec) && nonEmptyString(spec.name)) {
      if (names.has(spec.name)) {
        addProblem(problems, `${path}.name`, REASON_CODES.DUPLICATE_NAME, `duplicate command name "${spec.name}"`)
      }
      names.add(spec.name)
    }
  })

  return { ok: problems.length === 0, problems }
}

/** Validate and normalize a command pack. Throws on an invalid pack. */
export function defineCommandPack(pack) {
  const result = validateCommandPack(pack)
  if (!result.ok) throw new Error(`invalid command pack: ${formatProblems(result.problems)}`)
  return { ...pack, commands: pack.commands.map(defineCommand) }
}
