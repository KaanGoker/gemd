// @ts-check
// A fenced code block of a given language, by its lines: the text between the fences, or null when the block is of
// another language. An unclosed fence runs to the end of the note.

/**
 * @param {string[]} lines the lines of the block, fences included
 * @param {string} lang e.g. `mermaid`
 * @returns {string | null}
 */
export function fenceBody(lines, lang) {
  const open = /^\s*(`{3,}|~{3,})\s*([\w-]+)\s*$/.exec(lines[0] ?? '');
  if (!open || open[2].toLowerCase() !== lang) return null;
  const closed = lines.length > 1 && new RegExp(`^\\s*${open[1][0]}{${open[1].length},}\\s*$`).test(lines[lines.length - 1]);
  return lines.slice(1, lines.length - (closed ? 1 : 0)).join('\n');
}

/**
 * Does the note text hold a block of this language? (To load a diagram library only when one is needed.)
 * @param {string} text
 * @param {string} lang
 * @returns {boolean}
 */
export const hasFence = (text, lang) => new RegExp(`^\\s*(\`{3,}|~{3,})\\s*${lang}\\s*$`, 'mi').test(text);
