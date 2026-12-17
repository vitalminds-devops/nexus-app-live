import en from "./locales/en.json";
import tl from "./locales/tl.json";

// The `verifi` strings, kept from the old app (guide 9.1) so screens and browser tests select by the same names.
export type Locale = "en" | "tl";
const MESSAGES: Record<Locale, unknown> = { en, tl };
export const LOCALE_KEY = "verifi-locale";

const lookup = (messages: unknown, key: string) =>
  key.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), messages);

/**
 * The string for `key` (dot path) in `locale`, else English, else the key. `{name}` takes `params.name`; "one | many"
 * picks by `params.n` (the old app's vue-i18n plural form).
 */
export function translate(locale: Locale, key: string, params: Record<string, string | number> = {}) {
  const found = lookup(MESSAGES[locale], key) ?? lookup(en, key);
  if (typeof found !== "string") return key;
  const forms = found.split(" | ");
  const text = forms.length > 1 && params.n !== 1 ? forms[1] : forms[0];
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
}

/** The language chosen on this phone (Profile, M14); English until then. */
export function savedLocale(): Locale {
  try {
    return localStorage.getItem(LOCALE_KEY) === "tl" ? "tl" : "en";
  } catch {
    return "en";
  }
}
