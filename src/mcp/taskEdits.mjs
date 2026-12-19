// @ts-check
// Tasks across the vault: list them, set a card date, add a subtask, append to the daily note.
import * as K from '../core/kanban.mjs';
import * as V from '../core/vault.mjs';
import { dailyNote, fillTemplate } from '../core/dates.mjs';
import { findCard, lanePath, load, write } from './boards.mjs';
import { hiddenLines } from '../core/links.mjs';
import { headingLine } from '../core/headings.mjs';
import { fail, findNote, locate, notes } from './files.mjs';
import { Doc, isDir, open, readRaw, save } from './doc.mjs';
import { join } from 'node:path';
import { sortTasks } from '../core/tasksort.mjs';
import { appendChange, guardNew, lowerIndex, readJson } from './noteEdits.mjs';
import { commit } from './commit.mjs';

// ---- tasks ----

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const goodDate = s => DATE.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

const TASK = /^\s*[-*+]\s+\[([ xX])\]\s?(.*)$/;

/**
 * A due date in the text of a task: Gemd and Obsidian Kanban `@{2026-12-18}`, the Tasks plugin (`📅 2026-12-18`),
 * Dataview (`[due:: 2026-12-18]`), or plain `due 2026-12-18`.
 */
const DUE = /(?:📅\s*|\bdue(?:::?|\s+on)?\s*)(\d{4}-\d{2}-\d{2})\b/iu;
/** @param {string} text */
const dueIn = text => K.dateOf(text) || DUE.exec(text)?.[1] || '';

/**
 * @typedef {object} Task
 * @property {string} path
 * @property {number} line
 * @property {string} text
 * @property {boolean} done
 * @property {string} due
 * @property {string} time
 * @property {string} [list] The list of a card.
 * @property {boolean} [board] True for a card.
 */

/**
 * @param {string} p
 * @param {string} text
 * @returns {Task[]}
 */
function boardTasks(p, text) {
  /** @type {Task[]} */
  const out = [];
  let at = 0,
    line = 1;
  // Cards come in file order, so the lines before them are counted once.
  const lineAt = off => {
    for (let k; (k = text.indexOf('\n', at)) >= 0 && k < off; at = k + 1) line++;
    return line;
  };
  for (const lane of K.parse(text)) {
    if (lane.archive) continue;
    for (const c of lane.cards) {
      if (c.checked === null) continue;
      out.push({
        path: p,
        line: lineAt(c.start),
        text: c.text,
        done: c.checked,
        due: dueIn(c.text) || K.laneDay(lane),
        time: K.timeOf(c.text),
        list: lanePath(lane),
        board: true,
      });
    }
  }
  return out;
}

/**
 * @param {string} p
 * @param {string} text
 * @returns {Task[]}
 */
function noteTasks(p, text) {
  const ls = text.split('\n'),
    hid = hiddenLines(ls),
    stack = [];
  /** @type {Task[]} */
  const out = [];
  let i = 0;
  if (ls[0] === '---') {
    const e = ls.indexOf('---', 1);
    if (e > 0) i = e + 1;
  }
  for (; i < ls.length; i++) {
    if (hid[i]) continue;
    const h = headingLine(ls[i]);
    if (h) {
      while (stack.length && stack.at(-1).level >= h.level) stack.pop();
      stack.push({ level: h.level, day: K.dayOf(h.text) });
      continue;
    }
    const m = TASK.exec(ls[i]);
    if (!m) continue;
    const day =
      [...stack]
        .reverse()
        .map(s => s.day)
        .find(Boolean) || '';
    out.push({
      path: p,
      line: i + 1,
      text: m[2],
      done: m[1] !== ' ',
      due: dueIn(m[2]) || day,
      time: K.timeOf(m[2]),
    });
  }
  return out;
}

/**
 * @param {string} root
 * @param {{ path?: string, tag?: string, due_from?: string, due_to?: string, include_done?: boolean,
 *   limit?: number }} [options]
 * @returns {{ count: number; more: boolean; undated_left_out?: number; tasks: object[]; }}
 */
export function listTasks(root, { path, tag, due_from, due_to, include_done = false, limit } = {}) {
  for (const [k, v] of [
    ['due_from', due_from],
    ['due_to', due_to],
  ])
    if (v != null && !goodDate(v)) fail(`${k} must be a date like 2026-12-18.`);
  let files = notes(root);
  if (path) {
    const p = String(path).replace(/\/+$/, ''),
      abs = locate(root, p);
    if (isDir(abs)) {
      const pre = V.inVault(p) + '/';
      files = files.filter(f => f.startsWith(pre));
    } else files = [findNote(root, p).path];
  }
  const want = tag ? '#' + String(tag).replace(/^#/, '').toLowerCase() : '';
  const tagOk = t =>
    !want ||
    K.tagsOf(t).some(x => {
      x = x.toLowerCase();
      return x === want || x.startsWith(want + '/');
    });
  let tasks = [],
    undated = 0;
  for (const f of files) {
    let text;
    try {
      text = readRaw(join(root, f)).replace(/\r\n/g, '\n');
    } catch {
      continue;
    }
    for (const t of K.isKanban(text) ? boardTasks(f, text) : noteTasks(f, text)) {
      if ((t.done && !include_done) || !tagOk(t.text)) continue;
      if ((due_from || due_to) && !t.due) undated++;
      else if ((!due_from || t.due >= due_from) && (!due_to || t.due <= due_to))
        tasks.push({ ...t, tags: K.tagsOf(t.text) });
    }
  }
  tasks = sortTasks(
    tasks,
    'soon',
    t => t.due,
    t => t.text,
  );
  const max = Math.min(Math.max(1, Math.floor(Number(limit)) || 200), 1000);
  return {
    count: tasks.length,
    more: tasks.length > max,
    // So an agent knows that a date filter hides tasks without a date it could read.
    undated_left_out: undated || undefined,
    tasks: tasks.slice(0, max).map(t => ({
      ...t,
      due: t.due || undefined,
      time: t.time || undefined,
      board: t.board || undefined,
      list: t.list,
    })),
  };
}

/**
 * @param {string} root
 * @param {CardArgs} [args]
 * @returns {{ board: string; card: string; date: string | null; time: string | undefined;
 *   moved_to: string | undefined; changed: boolean }}
 */
export function setCardDate(root, args = {}) {
  const date = args.date ?? null;
  if (date !== null && (typeof date !== 'string' || !goodDate(date)))
    fail('date must be YYYY-MM-DD, or null to clear the date.');
  if (args.time != null && !/^\d{1,2}:\d{2}$/.test(args.time)) fail('time must be like 14:30.');
  if (date === null && args.time) fail('time needs a date.');
  const b = load(root, args.board),
    lanes = K.parse(b.text),
    { card, lane } = findCard(lanes, args);
  const time = date === null ? '' : 'time' in args ? args.time || '' : K.timeOf(card.text);
  let changed = write(b, K.setWhen(b.text, card, date || '', time));
  // Like the tasks view: a card in a day list, or in a list that holds day lists, goes to the day list of its new date.
  const b2 = load(root, args.board),
    all = K.parse(b2.text),
    moved = all.flatMap(l => l.cards).find(c => c.start === card.start);
  const own = all.find(l => l.start === lane.start),
    isDay = !!K.dayOf(own.title);
  const under = l => !!l.parent && (l.parent.start === own.start || under(l.parent));
  const target = date ? all.find(l => K.dayOf(l.title) === date && (isDay || under(l))) : isDay && own.parent;
  let to;
  if (target && target.start !== own.start) {
    changed = write(b2, K.moveCard(b2.text, moved, target, null)) || changed;
    to = lanePath(target);
  }
  const fin = K.parse(load(root, args.board).text)
    .flatMap(l => l.cards)
    .find(c => K.withoutDate(c.text) === K.withoutDate(card.text));
  return { board: b.path, card: fin ? fin.text : card.text, date, time: time || undefined, moved_to: to, changed };
}

/**
 * @param {string} root
 * @param {CardArgs} [args]
 * @returns {{ board: string; list: string; card: string; index: number; line: number; }}
 */
export function addSubtask(root, args = {}) {
  if (typeof args.text !== 'string' || !args.text.trim()) fail('text is required.');
  const b = load(root, args.board),
    lanes = K.parse(b.text),
    { card, lane } = findCard(lanes, args);
  const ch = K.addSub(b.text, card, args.text);
  write(b, ch);
  return {
    board: b.path,
    list: lanePath(lane),
    card: card.text,
    index: card.subs.length,
    line: b.text.slice(0, ch[0].from).split('\n').length + (ch[0].insert.startsWith('\n') ? 1 : 0),
  };
}

// ---- daily note ----

/**
 * @param {string} root
 * @param {{ text?: string, date?: unknown, heading?: string }} [options]
 * @returns {{ path: string; created: boolean; line: number; }}
 */
export function appendToDailyNote(root, { text, date, heading } = {}) {
  let now = new Date();
  if (date != null) {
    if (typeof date !== 'string' || !goodDate(date)) fail('date must be YYYY-MM-DD (default: today).');
    const [y, m, dd] = date.split('-').map(Number);
    now = new Date(y, m - 1, dd, now.getHours(), now.getMinutes(), now.getSeconds());
  }
  const daily = readJson(root, '.obsidian/daily-notes.json'),
    app = readJson(root, '.obsidian/app.json');
  const day = dailyNote(daily, app, now);
  if (!day) fail('The daily note settings in .obsidian/daily-notes.json point outside the vault.');
  const folder = day.folders.find(f => isDir(join(root, f))) ?? day.folders[0];
  const p = (folder ? folder + '/' : '') + day.name + '.md',
    idx = lowerIndex(root);
  const found = idx.get(p.toLowerCase()),
    target = found || p,
    abs = locate(root, target);
  guardNew(root, abs);
  if (found) {
    const n = open(root, target),
      { change, line } = appendChange(n.doc, text, heading);
    save(n, [change]);
    return { path: target, created: false, line };
  }
  let body = '';
  if (day.template) {
    const t = idx.get(day.template.toLowerCase());
    if (!t)
      fail(
        `Daily note template "${day.template}" was not found. Fix the template in .obsidian/daily-notes.json or create that note.`,
      );
    body = fillTemplate(readRaw(join(root, t)), { title: day.name }, {}, now);
  }
  const doc = new Doc(body),
    { change, line } = appendChange(doc, text, heading);
  commit([{ path: target, abs, root, before: null, after: doc.apply([change]) }]);
  return { path: target, created: true, line };
}
