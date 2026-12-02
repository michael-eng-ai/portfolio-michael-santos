/**
 * Detect and repair article bodies where markdown line breaks were stored as
 * the two-character sequence backslash + n (for example `\n\n## Heading`)
 * instead of real newlines. Leave legitimate `\n` inside code samples
 * (such as Python `"\n".join(...)`) untouched.
 */

const LITERAL_MARKDOWN_NEWLINE =
  /\\n(?:\\n|#{1,6}[\t ]|```|\s{0,3}(?:[-*+]|\d+\.)[\t ])/;

export function hasLiteralMarkdownNewlines(body: string): boolean {
  if (LITERAL_MARKDOWN_NEWLINE.test(body)) {
    return true;
  }

  const literal = body.split("\\n").length - 1;
  const real = body.split("\n").length - 1;
  return literal >= 3 && real === 0;
}

export function unescapeLiteralMarkdownNewlines(body: string): string {
  if (!hasLiteralMarkdownNewlines(body)) {
    return body;
  }

  return body.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
}
