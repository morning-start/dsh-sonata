/**
 * The product command's input and prompt.
 *
 * `/sonata-product` analyses **requirements**: who is served, which scenarios
 * exist, how they fail, and which of them should be built first. It stops at that
 * decision. How to build the chosen requirement — file-level changes, batches,
 * gates, models and ports — is `/sonata-plan`'s question.
 *
 * The tier is the first word of the command, so `/sonata-product quick` and
 * `/sonata-product` are different sizes of analysis. Only the first word is a
 * tier: a task that happens to contain "quick" later in the sentence is not
 * silently re-sized.
 */

/** Tiers that can be named explicitly; `default` is what no tier means. */
export const PRODUCT_TIERS = ['quick', 'full']

const DEFAULT_TIER = 'default'

const DEFAULT_TIER_BRIEF = [
  'Tier: default — a half-day requirement analysis.',
  'Base maps, eight to twelve scenarios, three P0 cards, and a priority order plus',
  'the not-doing table; documents 01–03. Give the one-page conclusion first.',
].join(' ')

const TIER_BRIEF = {
  quick: [
    'Tier: quick — a thirty-minute judgement, one page.',
    'One document: the one-page conclusions, five scenarios with a one-line failure',
    'form each, and the priority order of at most three items. No scenario cards, no',
    'appendix, no implementation plan. Say at the top that this is the quick tier.',
  ].join(' '),
  full: [
    'Tier: full — a requirement analysis someone will plan from.',
    'All four base maps, every scenario, three P0 cards, the multi-angle matrix, the',
    'priority order, the not-doing table, the decision table and the closed sets where',
    'they apply, plus every document that applies to this project. The one-page',
    'conclusion still comes first, and fifteen pages of appendix never replace it.',
  ].join(' '),
}

/** Split the first word off as a tier when it names one. */
export function resolveDesignInput(rawInput) {
  const text = String(rawInput ?? '').trim()
  const match = /^(quick|full)\b[\s,，:：]*/i.exec(text)
  if (match) return { tier: match[1].toLowerCase(), task: text.slice(match[0].length).trim() }
  return { tier: DEFAULT_TIER, task: text }
}

/** The instruction that tells the agent how large an answer to give. */
export function tierBrief(tier) {
  return TIER_BRIEF[tier] ?? DEFAULT_TIER_BRIEF
}

const DEFAULT_TASK = 'analyse the requirements for the project in this session: read its own rules and goals first, then write who is served, the scenarios, and the priority order.'

/**
 * The text injected into the conversation: where the documents go, which tier
 * this run is, and the protocol itself — unless it is already installed, in which
 * case repeating the protocol only gives the agent two copies to disagree with.
 */
export function buildDesignText({ tier, task, cwd, directory, specDirectory, personaDirectory, persona, installed, language }) {
  const head = ['# Product: requirements analysis', '', `Task: ${task || DEFAULT_TASK}`]
  if (cwd) head.push(`Working directory: ${cwd}`)
  head.push(`Product directory: ${directory}`)
  if (specDirectory) {
    head.push(`Spec tree (check for an existing change before handing off): ${specDirectory}`)
  }
  head.push(`Reference directory: ${personaDirectory}`)
  const body = installed
    ? 'The product protocol is already installed earlier in this conversation. Continue under it: re-read the documents you already wrote before adding to them, and never rewrite a settled requirement without opening a decision.'
    : persona
  return [...head, '', tierBrief(tier), '', body, '', language].join('\n')
}
