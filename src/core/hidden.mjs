// @ts-check
// Characters a reader never sees but an AI agent reading the file does: zero width and bidi controls,
// tag characters (ASCII hidden as U+E0020..U+E007E), runs of variation selectors (bytes hidden after a letter).
// Normal spaces, tabs, line ends and the joiners inside emoji, Arabic and Indic words are left alone.

const NAMES = {
  0xad: 'soft hyphen',
  0x34f: 'combining grapheme joiner',
  0x61c: 'Arabic letter mark',
  0x180e: 'Mongolian vowel separator',
  0x200b: 'zero width space',
  0x200c: 'zero width non-joiner',
  0x200d: 'zero width joiner',
  0x200e: 'left-to-right mark',
  0x200f: 'right-to-left mark',
  0x2028: 'line separator',
  0x2029: 'paragraph separator',
  0x202a: 'left-to-right embedding',
  0x202b: 'right-to-left embedding',
  0x202c: 'pop directional formatting',
  0x202d: 'left-to-right override',
  0x202e: 'right-to-left override',
  0x2060: 'word joiner',
  0x2061: 'function application',
  0x2062: 'invisible times',
  0x2063: 'invisible separator',
  0x2064: 'invisible plus',
  0x2066: 'left-to-right isolate',
  0x2067: 'right-to-left isolate',
  0x2068: 'first strong isolate',
  0x2069: 'pop directional isolate',
  0xfeff: 'zero width no-break space',
  0xfffc: 'object replacement character',
};

const HIDDEN =
  // The pattern is made of control and invisible characters on purpose.
  // eslint-disable-next-line no-control-regex, no-misleading-character-class
  /[\0-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\xAD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFC\u{1D173}-\u{1D17A}\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

const isTag = cp => cp >= 0xe0000 && cp <= 0xe007f;
const isVS = cp => (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
const hex = cp => 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');

function nameOf(cp) {
  if (NAMES[cp]) return NAMES[cp];
  if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) return 'control character';
  if (cp === 0x115f || cp === 0x1160 || cp === 0x3164 || cp === 0xffa0) return 'Hangul filler';
  if (cp === 0x17b4 || cp === 0x17b5) return 'Khmer inherent vowel';
  if (cp >= 0x206a && cp <= 0x206f) return 'deprecated format character';
  if (cp >= 0xfff9 && cp <= 0xfffb) return 'interlinear annotation';
  if (isVS(cp)) return 'variation selector';
  if (isTag(cp)) return 'tag character';
  return 'invisible format character';
}

// Scripts that need ZWJ and ZWNJ inside words.
const JOINING =
  /[\p{scx=Arabic}\p{scx=Syriac}\p{scx=Thaana}\p{scx=Nko}\p{scx=Devanagari}\p{scx=Bengali}\p{scx=Gurmukhi}\p{scx=Gujarati}\p{scx=Oriya}\p{scx=Tamil}\p{scx=Telugu}\p{scx=Kannada}\p{scx=Malayalam}\p{scx=Sinhala}\p{scx=Mongolian}]/u;
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]/u;
const PICTO = /\p{Extended_Pictographic}/u;

const before = (s, i) =>
  i > 1 && s.charCodeAt(i - 1) >= 0xdc00 && s.charCodeAt(i - 1) <= 0xdfff
    ? s.codePointAt(i - 2)
    : i > 0
      ? s.codePointAt(i - 1)
      : undefined;
const chr = cp => (cp === undefined ? '' : String.fromCodePoint(cp));

// A hidden code point that is normal where it stands.
function allowed(s, i, cp) {
  const prev = before(s, i),
    next = s.codePointAt(i + (cp > 0xffff ? 2 : 1));
  if (cp === 0xfeff) return i === 0;
  if (cp === 0x200d && EMOJI.test(chr(prev)) && PICTO.test(chr(next))) return true;
  if ((cp === 0x200c || cp === 0x200d) && JOINING.test(chr(prev)) && JOINING.test(chr(next))) return true;
  // One text or emoji selector after an emoji base, one ideographic selector after a CJK ideograph; any run carries
  // bytes.
  if (isVS(cp) && (next === undefined || !isVS(next))) {
    if (cp === 0xfe0e || cp === 0xfe0f) return EMOJI_BASE.test(chr(prev));
    if (cp >= 0xe0100) return IDEO.test(chr(prev));
  }
  return false;
}
const EMOJI_BASE = /\p{Emoji}/u,
  IDEO = /\p{Ideographic}/u;

// The only standard subdivision flags (England, Scotland, Wales): black flag, the tag letters, cancel tag.
const FLAGS = new Set(['gbeng', 'gbsct', 'gbwls']);
function isFlag(s, run) {
  if (before(s, run.from) !== 0x1f3f4 || run.cps.at(-1) !== 0xe007f) return false;
  return FLAGS.has(
    run.cps
      .slice(0, -1)
      .map(cp => String.fromCharCode(cp - 0xe0000))
      .join(''),
  );
}

function decodeVS(cps) {
  const bytes = cps.map(cp => (cp <= 0xfe0f ? cp - 0xfe00 : cp - 0xe0100 + 16));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/**
 * Every hidden run in `s`: `{from, len, code, name, text?}`, `from` and `len` in UTF-16 units like a document offset.
 * @param {string} s
 * @returns {{ from: number; len: number; code: string; name: string; text?: string }[]}
 */
export function scanHidden(s) {
  const runs = [];
  for (const m of s.matchAll(HIDDEN)) {
    const cp = m[0].codePointAt(0);
    if (allowed(s, m.index, cp)) continue;
    const last = runs.at(-1);
    if (last && last.from + last.len === m.index) {
      last.len += m[0].length;
      last.cps.push(cp);
    } else runs.push({ from: m.index, len: m[0].length, cps: [cp] });
  }
  const out = [];
  for (const r of runs) {
    const tags = r.cps.filter(isTag);
    if (tags.length === r.cps.length && isFlag(s, r)) continue;
    const f = { from: r.from, len: r.len, code: hex(r.cps[0]), name: nameOf(r.cps[0]) };
    if (tags.length > 1) {
      f.text = tags
        .filter(cp => cp >= 0xe0020 && cp <= 0xe007e)
        .map(cp => String.fromCharCode(cp - 0xe0000))
        .join('');
      f.name = tags.length === r.cps.length ? 'tag characters' : `${r.cps.length} hidden characters`;
    } else if (r.cps.length > 1 && r.cps.every(isVS)) {
      f.text = decodeVS(r.cps);
      f.name = 'variation selectors';
    } else if (r.cps.length > 1) f.name = `${r.cps.length} hidden characters`;
    out.push(f);
  }
  return out;
}

/**
 * @param {string} s
 * @returns {boolean}
 */
export const hasHidden = s => scanHidden(s).length > 0;

/**
 * The same with `{line, ch}` (0-based, UTF-16 columns, lines split at \r\n, \r and \n like VS Code).
 * @param {string} s
 * @returns {HiddenFinding[]}
 */
export function findHidden(s) {
  const found = scanHidden(s);
  if (!found.length) return [];
  const starts = [0];
  for (const m of s.matchAll(/\r\n?|\n/g)) starts.push(m.index + m[0].length);
  let line = 0;
  return found.map(({ from, ...f }) => {
    while (line + 1 < starts.length && starts[line + 1] <= from) line++;
    const { len, code, name, text } = f;
    return text === undefined
      ? { line, ch: from - starts[line], len, code, name }
      : { line, ch: from - starts[line], len, code, name, text };
  });
}

/**
 * @param {{ len: number, code: string, name: string, text?: string }} f
 * @returns {string}
 */
export const hiddenMessage = f =>
  f.text !== undefined
    ? `Hidden text: '${f.text}'`
    : f.len > 1 && /^\d/.test(f.name)
      ? `Hidden characters starting at ${f.code} (${f.name})`
      : `Hidden character ${f.code} (${f.name})`;

/**
 * Mark hidden runs in rendered HTML (table cells, board cards) with `wrap(finding)`; tags and their attributes stay as
 * they are.
 * @param {string} html
 * @param {(run: HiddenRun) => string} wrap
 * @returns {string}
 */
export function wrapHidden(html, wrap) {
  let out = '',
    last = 0,
    at = 0,
    inTag = false;
  for (const f of scanHidden(html)) {
    for (; at < f.from; at++) if (html[at] === '<' || html[at] === '>') inTag = html[at] === '<';
    if (inTag) continue;
    out += html.slice(last, f.from) + wrap(f);
    last = f.from + f.len;
  }
  return last ? out + html.slice(last) : html;
}
