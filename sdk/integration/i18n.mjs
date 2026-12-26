import { resolveLocale } from '../kit/i18n.mjs'

/**
 * Read `locale.preference` from the host settings service, if it is there.
 *
 * `describe()` keys its forms by **profile entry id** (`ns: entry.options.id`), not by a
 * plugin-declared namespace — and the shipped composition mounts the locale plugin as
 * `- id: locale` (`dsh-web-app/cordis.patch.yml`). A profile that renames that entry is the one
 * case where this read silently falls back, so the fallback stays visible rather than guessed.
 *
 * This is the DSH adapter; the pure narrowing rule lives in `sdk/kit/i18n.mjs`.
 */
export function readHostLocale(ctx, fallback) {
  try {
    const settings = ctx.get('settings')
    if (!settings || typeof settings.describe !== 'function') return fallback
    const forms = settings.describe()
    if (!Array.isArray(forms)) return fallback
    const form = forms.find((item) => item && typeof item === 'object' && item.ns === 'locale')
    const value = form?.value
    const preference = value && typeof value === 'object' ? value.preference : value
    return typeof preference === 'string' && preference.trim() ? resolveLocale(preference) : fallback
  } catch {
    return fallback
  }
}
