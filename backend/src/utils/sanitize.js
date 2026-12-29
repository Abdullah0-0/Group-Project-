import sanitizeHtml from 'sanitize-html';

/** Strip every tag, then store as PLAIN text (React escapes on render). */
export function toPlainText(input) {
  if (input === null || input === undefined) return input;
  const stripped = sanitizeHtml(String(input), {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: 'discard',
  });
  return (
    stripped
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, '&')
      // eslint-disable-next-line no-control-regex -- stripping control characters is the point
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
      .trim()
  );
}
export const sanitize = toPlainText;
