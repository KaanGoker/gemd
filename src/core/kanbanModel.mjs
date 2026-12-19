// @ts-check
// Obsidian Kanban files: front matter with `kanban-plugin:`, `## Lane` headings, `- [ ] card` lines,
// (Gemd also nests lanes by heading level: a `### Lane` sits inside the `## Lane` above it, a `## Lane` inside a
// `# Lane`), an optional `***` + `## Archive` section, and a `%% kanban:settings` JSON block at the end.
// Every edit is a list of {from, to, insert} on the raw text, so nothing outside the touched lines changes.
// Text is `\n` only: the webview normalizes it, and the host writes the file's own line ends back.

// The file as data: card and list patterns, parsing, dates and tags of a card, the settings block.
const CARD = /^- (?:\[([ xX])\] ?)?(.*)$/;
const HEAD = /^(#{1,6}) (.*)$/;
const SUB = /^\s+- \[([ xX])\] ?(.*)$/;

// Card metadata, one definition for the board, the table view and the live preview.
const TAG_BODY = String.raw`#[\p{L}\p{N}_/-]*\p{L}[\p{L}\p{N}_/-]*`;

export const TAG = new RegExp(String.raw`(^|\s)(${TAG_BODY})`, 'gu');
export const META = String.raw`@@?\{[^{}]*\}|${TAG_BODY}`;
/**
 * @param {string} s
 * @returns {string[]}
 */
export const tagsOf = s => [...s.matchAll(TAG)].map(m => m[2]);
/**
 * @param {string} s
 * @returns {string}
 */
export const dateOf = s => (/@\{(\d{4}-\d{2}-\d{2})\}/.exec(s) || [])[1] || '';

/**
 * Like Google Tasks: Today, Tomorrow, `Fri, Dec 4` within a week, else `January 1, 2027`.
 * Dates are read as calendar days (UTC) so no time zone shifts them; `now` is today as YYYY-MM-DD.
 * @param {string} d
 * @param {string} now
 * @returns {string}
 */
export function dueLabel(d, now) {
  const day = s => Date.parse(s + 'T00:00:00Z') / 864e5,
    n = day(d) - day(now),
    at = new Date(d + 'T00:00:00Z');
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  /** @type {Intl.DateTimeFormatOptions} */
  const o =
    n > 1 && n < 7
      ? { weekday: 'short', month: 'short', day: 'numeric' }
      : { month: 'long', day: 'numeric', year: 'numeric' };
  return at.toLocaleDateString('en-US', { ...o, timeZone: 'UTC' });
}

/**
 * @param {string} s
 * @returns {string}
 */
export const withoutDate = s => s.replace(/(?<!\s)\s*@@?\{[^{}]*\}/g, '').trim();
/**
 * @param {string} s
 * @returns {string}
 */
export const timeOf = s => (/@@\{(\d{1,2}:\d{2})\}/.exec(s) || [])[1] || '';

/**
 * A day list title `DD/MM/YY` as `20YY-MM-DD`, else ''.
 * @param {string} title
 * @returns {string}
 */
export const dayOf = title => {
  const m = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(title.trim());
  return m ? `20${m[3]}-${m[2]}-${m[1]}` : '';
};

// The day a list stands for: its own title, or the day list it sits in (`### Morning` under `## 18/12/26`).
/**
 * @param {Lane | null | undefined} lane
 * @returns {string}
 */
export const laneDay = lane => (lane ? dayOf(lane.title) || laneDay(lane.parent) : '');

/**
 * @param {string} text
 * @returns {boolean}
 */
export function isKanban(text) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  return !!m && /^kanban-plugin:/m.test(m[1]);
}

/**
 * @param {string} text
 * @returns {number}
 */
export const settingsAt = text => {
  const i = text.indexOf('\n%% kanban:settings');
  return i === -1 ? text.length : i + 1;
};

/**
 * Lanes in order, flat; lanes after the `***` line have archive: true.
 * lane: {title, level (# count), parent (lane or null), start (heading line), headEnd (after heading),
 *   end (next heading, ***, settings or EOF), treeEnd (end of its last sublane), insertAt, cards}
 * card: {start, lineEnd (end of its first line), end (after its subs), checked, text, marker, subs}
 * @param {string} text
 * @returns {Lane[]}
 */
export function parse(text) {
  /** @type {Lane[]} */
  const lanes = [];
  let lane = null,
    card = null,
    pos = 0,
    archive = false,
    stack = [];
  const lines = text.split('\n');
  const stop = settingsAt(text);
  // Front matter is YAML: a `# comment` there is no lane and a `- item` no card.
  const body = (/^---\n[\s\S]*?\n---(?:\n|$)/.exec(text) || [''])[0].length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const start = pos;
    pos += line.length + (i < lines.length - 1 ? 1 : 0);
    if (start >= stop) break;
    if (start < body) continue;
    if (line === '***') {
      if (lane) lane.end = start;
      lane = card = null;
      archive = true;
      stack = [];
      continue;
    }
    const h = HEAD.exec(line);
    if (h) {
      if (lane) lane.end = start;
      const level = h[1].length;
      while (stack.length && stack.at(-1).level >= level) stack.pop();
      lane = {
        title: h[2].trim(),
        level,
        parent: stack.at(-1) || null,
        start,
        headEnd: pos,
        end: pos,
        cards: [],
        insertAt: pos,
        archive,
      };
      stack.push(lane);
      // An empty lane keeps one blank line under its heading; a single blank line before the next
      // heading belongs below the card (its only card was moved out from there).
      if (lines[i + 1] === '' && lines[i + 2] === '') lane.insertAt = pos + 1;
      lanes.push(lane);
      card = null;
      continue;
    }
    if (!lane) continue;
    lane.end = pos;
    let m;
    if ((m = CARD.exec(line))) {
      // A hand-written `- text` line is a card too, just without a checkbox (checked null).
      card = {
        start,
        lineEnd: start + line.length,
        end: pos,
        checked: m[1] === undefined ? null : m[1] !== ' ',
        text: m[2],
        marker: m[1] === undefined ? -1 : start + 3,
        subs: [],
      };
      lane.cards.push(card);
      lane.insertAt = pos;
    } else if (card && line.trim() !== '' && /^\s/.test(line)) {
      if ((m = SUB.exec(line)))
        card.subs.push({ checked: m[1] !== ' ', text: m[2], marker: start + line.indexOf('[') + 1 });
      else card.subs.push({ checked: null, text: line.trim(), marker: -1 });
      card.end = pos;
      lane.insertAt = pos;
    } else {
      card = null;
    }
  }
  if (lane && lane.end > stop) lane.end = stop;
  lanes.forEach((l, i) => {
    l.treeEnd = lanes[i + subtreeSize(lanes, i) - 1].end;
  });
  return lanes;
}

/**
 * How many lanes from `i` on make up lane i's subtree, itself included.
 * @param {Lane[]} lanes
 * @param {number} i
 * @returns {number}
 */
export function subtreeSize(lanes, i) {
  let n = 1;
  while (i + n < lanes.length && lanes[i + n].archive === lanes[i].archive && lanes[i + n].level > lanes[i].level) n++;
  return n;
}

/**
 * The JSON in the `%% kanban:settings` block at the end, or {}.
 * @param {string} text
 * @returns {KanbanSettings}
 */
export function settings(text) {
  const s = readSettings(text) || {};
  // The file is untrusted: a setting of the wrong type is as good as none.
  const only = (key, ok) => {
    if (Array.isArray(s[key])) s[key] = s[key].filter(ok);
    else delete s[key];
  };
  only('complete-lists', t => typeof t === 'string');
  only('tag-colors', c => !!c && typeof c === 'object');
  only('list-collapse', () => true);
  return s;
}

// Where the settings JSON stands, without the blanks around it, or null.
function settingsSpan(text) {
  const m = /%% kanban:settings\s*```/.exec(text);
  if (!m) return null;
  const at = m.index + m[0].length,
    end = text.indexOf('```', at);
  if (end < 0) return null;
  const inner = text.slice(at, end),
    json = inner.trim();
  return { from: at + (inner.length - inner.trimStart().length), json };
}

// The settings object as it is in the file, or null when there is none.
function readSettings(text) {
  const at = settingsSpan(text);
  try {
    const s = at && JSON.parse(at.json);
    return s && typeof s === 'object' && !Array.isArray(s) ? s : null;
  } catch {
    return null;
  }
}

/**
 * Rewrite one key in the settings JSON (Obsidian writes it as one compact line); add the block when missing.
 * @param {string} text
 * @param {string} key
 * @param {unknown} value
 * @returns {Change[]}
 */
export function setSetting(text, key, value) {
  const at = settingsSpan(text),
    s = readSettings(text) || {};
  // A block that does not parse is left alone rather than replaced by one key.
  if (at) {
    try {
      JSON.parse(at.json);
    } catch {
      return [];
    }
  }
  if (value === undefined) delete s[key];
  else s[key] = value;
  const json = JSON.stringify(s);
  if (at) return [{ from: at.from, to: at.from + at.json.length, insert: json }];
  const pre = text.endsWith('\n') ? '\n' : '\n\n';
  return [{ from: text.length, to: text.length, insert: `${pre}%% kanban:settings\n\`\`\`\n${json}\n\`\`\`\n%%` }];
}
