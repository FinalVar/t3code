import { type M, msg } from "gt-react-native";

const HTML = /<!doctype\s+html|<html[\s>]|<head[\s>]|<body[\s>]/i;
// A status leads the text ("403 <!DOCTYPE…", "API Error: 403 …") or sits in the page's title.
const LEADING_STATUS = /^\D{0,40}\b([45]\d\d)\b/;
const TITLE_STATUS = /<title[^>]*>[^<]*\b([45]\d\d)\b/i;

function statusLine(status: number, m: M): string {
  if (status === 401 || status === 403) return m(msg`Request refused (${{ status }})`);
  if (status === 429) return m(msg`Too many requests (${{ status }})`);
  if (status >= 500) return m(msg`Service unavailable (${{ status }})`);
  return m(msg`Request failed (${{ status }})`);
}

/** The sentence inside an API's JSON error body, wherever the provider put it. */
function jsonMessage(body: string): string | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  for (let depth = 0; depth < 3; depth += 1) {
    if (typeof value === "string") return value.trim() || null;
    if (typeof value !== "object" || value === null) return null;
    const record = value as Record<string, unknown>;
    value = record.error ?? record.message ?? record.detail;
  }
  return typeof value === "string" ? value.trim() || null : null;
}

/**
 * Fork: a failed run's error for the one line under its title. Providers pass on whatever a proxy
 * or API answered, so a web page or JSON body becomes what it means; the thread itself still shows
 * the whole text. Any other error is already a sentence and stays as it is.
 */
export function threadErrorLine(text: string, m: M): string {
  const htmlStart = text.search(HTML);
  if (htmlStart !== -1) {
    const status =
      LEADING_STATUS.exec(text.slice(0, htmlStart))?.[1] ?? TITLE_STATUS.exec(text)?.[1];
    return status === undefined
      ? m(msg("The service answered with a web page"))
      : statusLine(Number(status), m);
  }
  const jsonStart = text.indexOf("{");
  if (jsonStart === -1) return text;
  const message = jsonMessage(text.slice(jsonStart));
  if (message === null) return text;
  // The message can be a page too, when a gateway wraps what it got.
  return HTML.test(message) ? threadErrorLine(message, m) : message;
}
