import type { Matcher } from "./settings.js";

export type NotificationText = {
  appName: string;
  title: string;
  /** null when there is no body to compare, as for a window */
  body: string | null;
  bodyIsMarkup?: boolean;
};

/**
 * A program chooses how long its texts are, and the time an expression takes can grow with the square of the length:
 * this part of a text is compared.
 */
const COMPARED_LENGTH = 4096;

const ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  quot: '"',
  "#39": "'",
};

/** The text a banner shows for a body with markup: bold, italic and underlined text is all the Shell supports. */
function displayedText(markup: string): string {
  return markup
    .replace(/<\/?[biu]>/g, "")
    .replace(/&(amp|apos|gt|lt|quot|#39);/g, (_match, name: string) => ENTITIES[name]);
}

/** A field matches as the program sent it or as the banner shows it. */
function variants(text: NotificationText, field: keyof Matcher): string[] {
  const sent = (text[field] ?? "").slice(0, COMPARED_LENGTH);
  if (!sent.trim()) return [];
  return field === "body" && text.bodyIsMarkup && /[<&]/.test(sent) ? [sent, displayedText(sent)] : [sent];
}

/**
 * Compiles the expressions of a pattern. Empty fields are not compared; a pattern with nothing to compare, or with an
 * invalid expression, matches nothing.
 */
export function compileMatcher(matcher: Matcher): (text: NotificationText) => boolean {
  const expressions: [keyof Matcher, RegExp][] = [];
  for (const field of ["appName", "title", "body"] as const) {
    const pattern = matcher[field].trim();
    if (!pattern) continue;
    try {
      expressions.push([field, new RegExp(pattern, "i")]);
    } catch {
      return () => false;
    }
  }
  return (text) => {
    const compared = expressions.filter(([field]) => text[field] !== null);
    return (
      compared.length > 0 &&
      compared.every(([field, expression]) => variants(text, field).some((variant) => expression.test(variant)))
    );
  };
}
