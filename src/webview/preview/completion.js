// @ts-check
// `[[` offers every note name in the workspace; picking one closes the link unless `]]` is already there.

/** @type {string[]} */
let names = [],
  mdLinks = false;

/**
 * `[[` offers every note name in the workspace; picking one closes the link unless `]]` is already there.
 * @param {import("@codemirror/autocomplete").CompletionContext} ctx
 * @returns {import("@codemirror/autocomplete").CompletionResult | null}
 */
export function wikiComplete(ctx) {
  const m = ctx.matchBefore(/\[\[[^\]|#\n]*/);
  if (!m || !names.length) return null;
  const apply = (v, c, from, to) => {
    if (mdLinks) {
      // app.json `useMarkdownLinks`: the `[[` becomes `[Name](path.md)`, like Obsidian
      const end = v.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to;
      const insert = `[${c.label.split('/').pop()}](${c.label.replace(/[\\ ]/g, encodeURIComponent)}.md)`;
      return v.dispatch({
        changes: { from: from - 2, to: end, insert },
        selection: { anchor: from - 2 + insert.length },
      });
    }
    const insert = v.state.sliceDoc(to, to + 2) === ']]' ? c.label : c.label + ']]';
    v.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
  };
  return { from: m.from + 2, options: names.map(label => ({ label, apply })), validFor: /^[^\]|#\n]*$/ };
}

/**
 * @param {string[]} n
 * @param {boolean} md Markdown links instead of wikilinks
 */
export const setNames = (n, md) => {
  names = n;
  mdLinks = !!md;
};
