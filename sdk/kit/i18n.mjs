/**
 * Locale and string infrastructure, independent of any host or product dictionary.
 *
 * The eight official locale tags, tag narrowing, the output-language sentence and
 * the dictionary lookup live here. The actual product copy stays in the plugin
 * (`src/i18n.js`), which passes its own message table to `createTranslator`.
 */

export const SUPPORTED_LOCALES = Object.freeze(['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'])

const LANGUAGE_NAMES = {
  zh: 'Simplified Chinese',
  en: 'English',
  ja: 'Japanese',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  ru: 'Russian',
  pt: 'Portuguese',
}

/** Narrow any tag to one of the eight supported locales. */
export function resolveLocale(value) {
  if (typeof value !== 'string' || !value.trim()) return 'zh'
  const tag = value.trim().toLowerCase()
  const hit = SUPPORTED_LOCALES.find((locale) => tag.startsWith(locale))
  return hit ?? 'en'
}

/**
 * Build a translator from a message table.
 *
 * `messages` is keyed by locale, then by message key. Lookup falls back to the
 * fallback locale and finally to the key itself — an unknown key stays visible
 * instead of silently rendering as an empty string.
 */
export function createTranslator({ messages = {}, fallback = 'en' } = {}) {
  return function translate(locale, key) {
    const table = messages[locale] ?? messages[fallback] ?? {}
    return table[key] ?? messages[fallback]?.[key] ?? key
  }
}

/** The sentence appended to a task so the child answers in the user's language. */
export function outputLanguage(locale) {
  return `Write all user-facing text in ${LANGUAGE_NAMES[locale] ?? LANGUAGE_NAMES.en}.`
}
