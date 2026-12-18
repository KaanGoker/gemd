// The note editor: CodeMirror with Obsidian-style live preview, tables, KaTeX math, wikilink completion.
import { EditorState, EditorSelection, Annotation, StateField, Compartment } from '@codemirror/state';
import { EditorView, Decoration, ViewPlugin, WidgetType, keymap, drawSelection } from '@codemirror/view';
import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree, ensureSyntaxTree, codeFolding, foldable, foldedRanges, foldEffect, unfoldEffect, foldKeymap } from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { autocompletion } from '@codemirror/autocomplete';
import katex from 'katex';
import { TAG, diffRange } from './kanban.mjs';
import { wrap, link } from './format.mjs';
import { vscode, root, text, setText, follow, inline, esc } from './shared.js';
import { findAnchor } from './links.mjs';
import { outlineChanged } from './outline.js';
import { hiddenMarks } from './hiddenView.js';
import { hasHidden } from './hidden.mjs';
import { reviewExtension, Outside } from './review.js';
import { setBoardText, renderBoard } from './embedboard.js';

const Remote = Annotation.define();
const images = new Map(), requested = new Set(), embeds = new Map();
let names = [], mdLinks = false;

// Reading view (Ctrl+E, like Obsidian): read-only, and every line renders, the cursor's too.
const readingMode = new Compartment();
const READING = [EditorState.readOnly.of(true), EditorView.editable.of(false)];
const reading = state => state.facet(EditorState.readOnly);

const hide = Decoration.replace({});
const IMG = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const CODE = new Set(['FencedCode', 'CodeBlock']);

class Check extends WidgetType {
  constructor(checked, pos) { super(); this.checked = checked; this.pos = pos; }
  eq(o) { return o.checked === this.checked && o.pos === this.pos; }
  toDOM(v) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.checked;
    box.className = 'cm-check';
    box.onmousedown = e => { e.preventDefault(); v.dispatch({ changes: { from: this.pos, to: this.pos + 1, insert: this.checked ? ' ' : 'x' } }); };
    return box;
  }
  ignoreEvent() { return true; }
}
// The arrow left of a heading, like Obsidian: shown on hover, always shown while the section is folded.
class FoldArrow extends WidgetType {
  constructor(pos, folded) { super(); this.pos = pos; this.folded = folded; }
  eq(o) { return o.pos === this.pos && o.folded === this.folded; }
  toDOM(v) {
    const s = document.createElement('span');
    s.className = 'cm-fold-arrow' + (this.folded ? ' folded' : '');
    s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
    s.onmousedown = e => { e.preventDefault(); toggleFold(v, v.state.doc.lineAt(this.pos)); };
    return s;
  }
  ignoreEvent() { return true; }
}

function toggleFold(v, line) {
  const effects = [];
  foldedRanges(v.state).between(line.to, line.to, (from, to) => { if (from === line.to) effects.push(unfoldEffect.of({ from, to })); });
  if (!effects.length) { const r = foldable(v.state, line.from, line.to); if (r) effects.push(foldEffect.of(r)); }
  if (effects.length) v.dispatch({ effects });
}

const foldChanged = tr => tr.effects.some(e => e.is(foldEffect) || e.is(unfoldEffect));

class Text extends WidgetType {
  constructor(text, cls) { super(); this.text = text; this.cls = cls; }
  eq(o) { return o.text === this.text && o.cls === this.cls; }
  toDOM() { const s = document.createElement('span'); s.className = this.cls; s.textContent = this.text; return s; }
}
class Img extends WidgetType {
  constructor(name, width) { super(); this.name = name; this.width = width; }
  eq(o) { return o.name === this.name && o.width === this.width; }
  toDOM() {
    const img = document.createElement('img');
    img.className = 'cm-embed';
    img.dataset.name = this.name;
    if (this.width) img.style.width = this.width + 'px';
    img.alt = img.title = this.name;
    if (images.get(this.name)) img.src = images.get(this.name);
    else if (images.has(this.name)) img.classList.add('missing');
    else if (!requested.has(this.name)) { requested.add(this.name); vscode.postMessage({ type: 'resolve', name: this.name }); }
    return img;
  }
}

function frontMatterEnd(doc) {
  if (doc.line(1).text !== '---') return 0;
  for (let n = 2; n <= doc.lines; n++) if (doc.line(n).text === '---') return doc.line(n).to;
  return 0;
}

function build(v) {
  const { state } = v, doc = state.doc;
  const active = new Set();
  if (!reading(state)) for (const r of state.selection.ranges) for (let n = doc.lineAt(r.from).number; n <= doc.lineAt(r.to).number; n++) active.add(n);
  const isActive = (from, to) => { for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) if (active.has(n)) return true; return false; };
  const out = [];
  // Markup that holds a hidden character stays visible, so its red mark shows (a mark inside a hidden range would be covered).
  const add = (from, to, deco) => { if (!(deco.point && to > from && hasHidden(doc.sliceString(from, to)))) out.push(deco.range(from, to)); };
  const line = (pos, cls) => add(doc.lineAt(pos).from, doc.lineAt(pos).from, Decoration.line({ class: cls }));
  const codeLines = new Set();
  const fm = frontMatterEnd(doc);
  const folded = new Set();
  foldedRanges(state).between(0, doc.length, from => { folded.add(doc.lineAt(from).number); });
  for (let n = 1; fm && n <= doc.lineAt(fm).number; n++) line(doc.line(n).from, 'cm-fm');

  for (const { from, to } of v.visibleRanges) {
    syntaxTree(state).iterate({ from, to, enter: node => {
      if (node.to <= fm) return false;
      const name = node.name, on = isActive(node.from, node.to);
      const h = /^ATXHeading(\d)$/.exec(name);
      if (h) {
        const l = doc.lineAt(node.from);
        line(l.from, 'cm-h cm-h' + h[1]);
        if (folded.has(l.number) || foldable(state, l.from, l.to)) add(l.from, l.from, Decoration.widget({ widget: new FoldArrow(l.from, folded.has(l.number)), side: -1 }));
        return;
      }
      if (CODE.has(name)) {
        for (let n = doc.lineAt(node.from).number; n <= doc.lineAt(node.to).number; n++) {
          codeLines.add(n);
          if (name === 'FencedCode') line(doc.line(n).from, 'cm-codeblock');
        }
        return false;
      }
      switch (name) {
        case 'HeaderMark':
          if (!on && node.node.parent.name.startsWith('ATX')) add(node.from, Math.min(node.to + 1, doc.lineAt(node.from).to), hide);
          return;
        case 'StrongEmphasis': add(node.from, node.to, Decoration.mark({ class: 'cm-strong' })); return;
        case 'Emphasis': add(node.from, node.to, Decoration.mark({ class: 'cm-em' })); return;
        case 'Strikethrough': add(node.from, node.to, Decoration.mark({ class: 'cm-strike' })); return;
        case 'InlineCode': add(node.from, node.to, Decoration.mark({ class: 'cm-code' })); return;
        case 'EmphasisMark': case 'StrikethroughMark':
          if (!on) add(node.from, node.to, hide);
          return;
        case 'CodeMark':
          if (!on && node.node.parent.name === 'InlineCode') add(node.from, node.to, hide);
          return;
        case 'Image': {
          const url = node.node.getChild('URL');
          if (on || !url) return false;
          const alt = doc.sliceString(node.from + 2, node.to).split('](')[0];
          const w = /\|(\d+)$/.exec(alt);
          add(node.from, node.to, Decoration.replace({ widget: new Img(doc.sliceString(url.from, url.to).replace(/^<|>$/g, ''), w ? w[1] : '') }));
          return false;
        }
        case 'Link': {
          const url = node.node.getChild('URL');
          const href = url ? doc.sliceString(url.from, url.to) : '';
          add(node.from, node.to, Decoration.mark({ class: 'cm-link', attributes: { 'data-href': href } }));
          if (!on) {
            for (const m of node.node.getChildren('LinkMark')) add(m.from, m.to, hide);
            if (url) add(url.from, url.to, hide);
          }
          return false;
        }
        case 'ListMark': {
          const task = node.node.parent.getChild('Task');
          // Obsidian: "- " turns into a bullet as soon as the space is typed, also on the line being edited.
          const bullet = !task && /^[-*+] $/.test(doc.sliceString(node.from, node.to + 1));
          // Nested lists: the leading spaces get wider and the mark changes per level (filled, hollow, square).
          let depth = 0;
          for (let p = node.node.parent; p; p = p.parent) if (p.name === 'BulletList' || p.name === 'OrderedList') depth++;
          const l = doc.lineAt(node.from);
          if (node.from > l.from && /^\s+$/.test(doc.sliceString(l.from, node.from))) add(l.from, node.from, Decoration.mark({ class: 'cm-indent' }));
          if (bullet) add(node.from, node.to, Decoration.replace({ widget: new Text('', 'cm-bullet cm-b' + ((depth - 1) % 3)) }));
          else if (task && !on) add(node.from, Math.min(node.to + 1, task.from), hide);
          return;
        }
        case 'TaskMarker': {
          const checked = doc.sliceString(node.from + 1, node.from + 2) !== ' ';
          if (checked && node.to + 1 < doc.lineAt(node.to).to) add(node.to + 1, doc.lineAt(node.to).to, Decoration.mark({ class: 'cm-done' }));
          if (!on) add(node.from, node.to, Decoration.replace({ widget: new Check(checked, node.from + 1) }));
          return;
        }
        case 'Blockquote': {
          const first = doc.lineAt(node.from), last = doc.lineAt(node.to);
          const c = /^>\s*\[!(\w+)\][+-]?\s*(.*)$/.exec(first.text);
          for (let n = first.number; n <= last.number; n++) {
            const l = doc.line(n);
            if (!l.text.startsWith('>')) continue;
            line(l.from, c ? `cm-callout cm-callout-${c[1].toLowerCase()}${n === first.number ? ' cm-callout-first' : ''}` : 'cm-quote');
            if (!active.has(n)) add(l.from, l.from + (l.text.startsWith('> ') ? 2 : 1), hide);
          }
          if (c && !on) {
            const s = first.from + first.text.indexOf('[!'), e = first.from + first.text.indexOf(']', s - first.from) + 1;
            const label = c[1][0].toUpperCase() + c[1].slice(1);
            add(s, Math.min(e + (c[2] ? 1 : 0), first.to), Decoration.replace({ widget: new Text(c[2] ? '' : label, 'cm-callout-title') }));
            if (c[2]) add(e, first.to, Decoration.mark({ class: 'cm-callout-title' }));
          }
          return;
        }
        case 'QuoteMark': return;
        case 'HorizontalRule':
          if (!on) { line(node.from, 'cm-hr'); add(node.from, node.to, hide); }
          return;
      }
    } });

    // Obsidian syntax the Markdown parser does not know: wikilinks, embeds, tags.
    for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) {
      if (codeLines.has(n)) continue;
      const l = doc.line(n);
      if (l.to <= fm) continue;
      const on = active.has(n);
      for (const m of l.text.matchAll(/(!?)\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g)) {
        const s = l.from + m.index, e = s + m[0].length, target = m[2].trim();
        if (m[1] && IMG.test(target) && !on) {
          add(s, e, Decoration.replace({ widget: new Img(target, /^\d+$/.test(m[3] || '') ? m[3] : '') }));
        } else if (on) {
          add(s, e, Decoration.mark({ class: 'cm-wikilink', attributes: { 'data-target': target } }));
        } else {
          const shown = m[3] !== undefined ? s + m[0].indexOf('|') + 1 : s + m[1].length + 2;
          add(s, shown, hide);
          add(shown, e - 2, Decoration.mark({ class: 'cm-wikilink', attributes: { 'data-target': target } }));
          add(e - 2, e, hide);
        }
      }
      if (!on && !l.text.trimStart().startsWith('$$')) for (const m of l.text.matchAll(INLINE_MATH)) {
        if ((l.text.slice(0, m.index).match(/`/g) || []).length % 2) continue;
        const s = l.from + m.index;
        add(s, s + m[0].length, Decoration.replace({ widget: new MathWidget(m[1], false, s) }));
      }
      // ==highlight==, not inside inline code.
      for (const m of l.text.matchAll(/==([^=\n]+)==/g)) {
        if ((l.text.slice(0, m.index).match(/`/g) || []).length % 2) continue;
        const s = l.from + m.index, e = s + m[0].length;
        if (on) add(s, e, Decoration.mark({ class: 'cm-highlight' }));
        else { add(s, s + 2, hide); add(s + 2, e - 2, Decoration.mark({ class: 'cm-highlight' })); add(e - 2, e, hide); }
      }
      if (/^#{1,6} /.test(l.text)) continue;
      for (const m of l.text.matchAll(TAG)) {
        const s = l.from + m.index + m[1].length;
        add(s, s + m[2].length, Decoration.mark({ class: 'cm-tag' }));
      }
    }
  }
  return Decoration.set(out, true);
}

// GitHub tables render as a real table while the cursor is outside; clicking a row puts the cursor on that line.
const cells = r => { let s = r.replace(/^\s*(>\s?)+/, '').trim(); if (s.startsWith('|')) s = s.slice(1); if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1); return s.split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|')); };
class Table extends WidgetType {
  constructor(src, from) { super(); this.src = src; this.from = from; }
  eq(o) { return o.src === this.src && o.from === this.from; }
  toDOM(v) {
    const rows = this.src.split('\n');
    const align = cells(rows[1] || '').map(c => /^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : '');
    const wrap = document.createElement('div');
    wrap.className = 'cm-table-wrap';
    const table = document.createElement('table');
    const head = table.createTHead(), body = table.createTBody();
    rows.forEach((r, i) => {
      if (i === 1 || !r.trim()) return;
      const tr = (i ? body : head).insertRow();
      tr.dataset.line = i;
      cells(r).forEach((c, j) => {
        const td = document.createElement(i ? 'td' : 'th');
        td.innerHTML = withMath(c);
        if (align[j]) td.style.textAlign = align[j];
        tr.append(td);
      });
    });
    wrap.append(table);
    wrap.onmousedown = e => {
      e.preventDefault();
      const a = e.target.closest('[data-target],[data-href]');
      if (a) return follow(a);
      const n = v.state.doc.lineAt(this.from).number + Number(e.target.closest('tr')?.dataset.line || 0);
      v.dispatch({ selection: { anchor: v.state.doc.line(n).to } });
      v.focus();
    };
    return wrap;
  }
  ignoreEvent() { return true; }
}

// KaTeX math: `$...$` inline (not `$5 and $10`: no space inside the dollars, no digit after the closing one), `$$...$$` as a block.
class MathWidget extends WidgetType {
  constructor(src, display, from) { super(); this.src = src; this.display = display; this.from = from; }
  eq(o) { return o.src === this.src && o.display === this.display; }
  toDOM(v) {
    const box = document.createElement(this.display ? 'div' : 'span');
    box.className = this.display ? 'cm-math-block' : 'cm-math';
    box.innerHTML = katex.renderToString(this.src, { displayMode: this.display, throwOnError: false });
    box.onmousedown = e => { e.preventDefault(); v.dispatch({ selection: { anchor: this.from } }); v.focus(); };
    return box;
  }
  ignoreEvent() { return true; }
}
const INLINE_MATH = /(?<![\\$\w])\$(?=[^\s$])([^$`\n]*?[^\s\\$`])\$(?![\w$])/g;

// Inline Markdown with `$math$` rendered by KaTeX (table cells).
function withMath(s) {
  let out = '', last = 0;
  for (const m of s.matchAll(INLINE_MATH)) {
    out += inline(s.slice(last, m.index)) + katex.renderToString(m[1], { throwOnError: false });
    last = m.index + m[0].length;
  }
  return out + inline(s.slice(last));
}

// A small Markdown renderer for embedded notes: headings, tasks, lists, quotes, code, paragraphs.
function miniMarkdown(src) {
  let out = '', code = null;
  for (const l of src.split('\n')) {
    if (/^\s*(```|~~~)/.test(l)) {
      if (code === null) code = [];
      else { out += `<pre>${esc(code.join('\n'))}</pre>`; code = null; }
      continue;
    }
    if (code) { code.push(l); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(l), t = /^(\s*)[-*+]\s+\[([ xX])\]\s?(.*)$/.exec(l), li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l), q = /^>\s?(.*)$/.exec(l);
    const pad = s => `style="padding-left:${s.replace(/\t/g, '  ').length / 2 + 0.2}em"`;
    if (h) out += `<div class="ne-h ne-h${h[1].length}">${inline(h[2])}</div>`;
    else if (t) out += `<div class="ne-li" ${pad(t[1])}><input type="checkbox" disabled${t[2] === ' ' ? '' : ' checked'}> ${inline(t[3])}</div>`;
    else if (li) out += `<div class="ne-li" ${pad(li[1])}>${/\d/.test(li[2]) ? li[2] : '•'} ${inline(li[3])}</div>`;
    else if (q) out += `<blockquote>${inline(q[1])}</blockquote>`;
    else if (l.trim()) out += `<p>${inline(l)}</p>`;
  }
  if (code) out += `<pre>${esc(code.join('\n'))}</pre>`;
  return out;
}

// `![[Note]]` on its own line shows the note (or `#Heading`, `#^block`) in a box; the host sends the text.
class NoteEmbed extends WidgetType {
  constructor(target, from) { super(); this.target = target; this.from = from; }
  eq(o) { return o.target === this.target && o.from === this.from; }
  toDOM(v) {
    const box = document.createElement('div');
    box.className = 'cm-note-embed';
    const head = document.createElement('a');
    head.className = 'cm-wikilink ne-title';
    head.dataset.target = this.target;
    head.textContent = this.target.replace('#', ' > ');
    const body = document.createElement('div');
    body.className = 'ne-body';
    body.dataset.embed = this.target;
    box.append(head, body);
    fillEmbed(body, this.target);
    box.onmousedown = e => {
      const a = e.target.closest('[data-target],[data-href]');
      // A board in a note is live: its checkboxes, buttons and cards take the click themselves.
      if (!a && e.target.closest('.kb-embed')) return;
      e.preventDefault();
      if (a) return follow(a);
      if (reading(v.state)) return;
      v.dispatch({ selection: { anchor: this.from } });
      v.focus();
    };
    return box;
  }
  ignoreEvent() { return true; }
}
function fillEmbed(body, target) {
  if (!embeds.has(target)) { body.textContent = '…'; vscode.postMessage({ type: 'embed', name: target }); return; }
  const t = embeds.get(target);
  if (t?.board) return renderBoard(body, target);
  body.classList.toggle('missing', t == null);
  body.innerHTML = t == null ? `${esc(target)} not found` : miniMarkdown(t);
}
// Shortcut: a note embed shows the note as it was when this note opened; reopen the note to refresh it. A board embed is live.
export function embedded(name, t, board = false) {
  if (board && t != null) { setBoardText(name, t); embeds.set(name, { board: true }); } else embeds.set(name, t);
  for (const b of document.querySelectorAll(`[data-embed="${CSS.escape(name)}"]`)) fillEmbed(b, name);
}

// Block widgets (tables, `$$` math, note embeds) must come from state, not from a view plugin.
function blocks(state) {
  const doc = state.doc, sel = state.selection.ranges, out = [], code = [];
  const outside = (from, to) => reading(state) || !sel.some(r => r.to >= from && r.from <= to);
  syntaxTree(state).iterate({ enter: n => {
    if (CODE.has(n.name)) { code.push([n.from, n.to]); return false; }
    if (n.name !== 'Table') return;
    const from = doc.lineAt(n.from).from, to = doc.lineAt(n.to).to;
    if (outside(from, to)) out.push(Decoration.replace({ widget: new Table(doc.sliceString(from, to), from), block: true }).range(from, to));
    return false;
  } });
  const inCode = pos => code.some(([a, b]) => pos >= a && pos <= b);
  const fm = frontMatterEnd(doc);
  for (let n = 1; n <= doc.lines; n++) {
    const l = doc.line(n);
    const em = /^\s*!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l.text);
    if (em && l.from > fm && !IMG.test(em[1].split('#')[0].trim()) && !inCode(l.from) && outside(l.from, l.to)) {
      out.push(Decoration.replace({ widget: new NoteEmbed(em[1].trim(), l.from), block: true }).range(l.from, l.to));
      continue;
    }
    if (!l.text.trimStart().startsWith('$$') || inCode(l.from)) continue;
    let end = n;
    const one = l.text.trim();
    if (!(one.length > 4 && one.endsWith('$$'))) {
      while (end < doc.lines && !doc.line(end + 1).text.includes('$$')) end++;
      if (end === doc.lines) continue;
      end++;
    }
    const from = l.from, to = doc.line(end).to;
    if (outside(from, to)) {
      const src = doc.sliceString(from, to).trim().replace(/^\$\$|\$\$$/g, '');
      out.push(Decoration.replace({ widget: new MathWidget(src, true, from), block: true }).range(from, to));
    }
    n = end;
  }
  return Decoration.set(out, true);
}

const blockField = StateField.define({
  create: blocks,
  update: (v, tr) => tr.docChanged || tr.selection || tr.reconfigured || syntaxTree(tr.startState) !== syntaxTree(tr.state) ? blocks(tr.state) : v,
  provide: f => EditorView.decorations.from(f),
});

// Ctrl+L like Obsidian: text -> `- [ ] text`, `- text` -> `- [ ] text`, then tick and untick.
function toggleTask(v) {
  const changes = [], seen = new Set();
  for (const r of v.state.selection.ranges) for (let n = v.state.doc.lineAt(r.from).number; n <= v.state.doc.lineAt(r.to).number; n++) {
    if (seen.has(n)) continue;
    seen.add(n);
    const l = v.state.doc.line(n), m = /^(\s*)([-*+] |\d+[.)] )?(\[[ xX]\](?: |$))?/.exec(l.text);
    const at = l.from + m[1].length + (m[2] || '').length;
    if (m[3]) changes.push({ from: at + 1, to: at + 2, insert: m[3][1] === ' ' ? 'x' : ' ' });
    else changes.push({ from: at, insert: m[2] ? '[ ] ' : '- [ ] ' });
  }
  const set = v.state.changes(changes);
  v.dispatch({ changes: set, selection: v.state.selection.map(set, 1) });
  return true;
}

// Apply a format.mjs edit to every selection range.
const format = fn => v => {
  const doc = v.state.doc.toString();
  v.dispatch(v.state.changeByRange(r => {
    const e = fn(doc, r.from, r.to), changes = v.state.changes(e.changes);
    return { changes, range: EditorSelection.range(e.from, e.to) };
  }));
  return true;
};
// Obsidian's default formatting hotkeys (Ctrl+E is in webview.js); VS Code's own use of these keys is turned off in package.json.
const formatKeys = [
  { key: 'Mod-b', run: format((t, f, to) => wrap(t, f, to, '**')) },
  { key: 'Mod-i', run: format((t, f, to) => wrap(t, f, to, '*')) },
  { key: 'Mod-/', run: format((t, f, to) => wrap(t, f, to, '%%')) },
  { key: 'Mod-k', run: format(link) },
];

const livePreview = ViewPlugin.fromClass(class {
  constructor(v) { this.decorations = build(v); }
  update(u) {
    if (u.docChanged || u.viewportChanged || u.selectionSet || u.transactions.some(t => t.reconfigured) || u.transactions.some(foldChanged) || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = build(u.view);
  }
}, { decorations: p => p.decorations });

// A click opens a link unless the cursor is on its line (then it edits); Ctrl+click always opens.
const clicks = EditorView.domEventHandlers({
  mousedown(e, v) {
    const el = e.target.closest('[data-target],[data-href]');
    if (!el) return false;
    const line = v.state.doc.lineAt(v.posAtDOM(el)).number;
    const raw = !reading(v.state) && v.state.selection.ranges.some(r => v.state.doc.lineAt(r.head).number === line);
    if (raw && !(e.ctrlKey || e.metaKey)) return false;
    e.preventDefault();
    follow(el);
    return true;
  },
  // A pasted image goes to the host, which saves it like Obsidian and answers with its name (see `pasted`).
  paste(e, v) {
    const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
    if (!f || reading(v.state)) return false;
    e.preventDefault();
    const ext = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' }[f.type] || f.type.slice(6);
    const r = new FileReader();
    r.onload = () => vscode.postMessage({ type: 'paste', ext, data: String(r.result).split(',')[1] });
    r.readAsDataURL(f);
    return true;
  },
});

export function pasted(view, name, link) {
  if (view) view.dispatch(view.state.replaceSelection(link || `![[${name}]]`));
}

// Scroll to `#Heading` or `#^block` from a link.
export function revealAnchor(view, sub) {
  if (!view) return;
  const i = findAnchor(view.state.doc.toString(), sub);
  if (i < 0) return vscode.postMessage({ type: 'warn', text: `No "${sub}" in this note` });
  const pos = view.state.doc.line(i + 1).from;
  view.dispatch({ selection: reading(view.state) ? undefined : { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 40 }) });
  view.focus();
}

export function toggleReading(view) {
  if (!view) return;
  const on = !reading(view.state);
  view.dispatch({ effects: readingMode.reconfigure(on ? READING : []) });
  root.classList.toggle('reading', on);
  if (!on) view.focus();
}

// `[[` offers every note name in the workspace; picking one closes the link unless `]]` is already there.
function wikiComplete(ctx) {
  const m = ctx.matchBefore(/\[\[[^\]|#\n]*/);
  if (!m || !names.length) return null;
  const apply = (v, c, from, to) => {
    if (mdLinks) { // app.json `useMarkdownLinks`: the `[[` becomes `[Name](path.md)`, like Obsidian
      const end = v.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to;
      const insert = `[${c.label.split('/').pop()}](${c.label.replace(/[\\ ]/g, encodeURIComponent)}.md)`;
      return v.dispatch({ changes: { from: from - 2, to: end, insert }, selection: { anchor: from - 2 + insert.length } });
    }
    const insert = v.state.sliceDoc(to, to + 2) === ']]' ? c.label : c.label + ']]';
    v.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
  };
  return { from: m.from + 2, options: names.map(label => ({ label, apply })), validFor: /^[^\]|#\n]*$/ };
}

// Folded headings go to the host by line number, so they come back when the note opens again.
let foldTimer, lastFolds = '';
const foldsToHost = EditorView.updateListener.of(u => {
  if (u.docChanged) outlineChanged();
  if (foldedRanges(u.startState) === foldedRanges(u.state)) return;
  clearTimeout(foldTimer);
  foldTimer = setTimeout(() => {
    const lines = [];
    foldedRanges(u.view.state).between(0, u.view.state.doc.length, from => { lines.push(u.view.state.doc.lineAt(from).number); });
    const json = JSON.stringify(lines);
    if (json !== lastFolds) { lastFolds = json; vscode.postMessage({ type: 'folds', lines }); }
  }, 300);
});

const toHost = EditorView.updateListener.of(u => {
  if (!u.docChanged || u.transactions.some(t => t.annotation(Remote))) return;
  const changes = [];
  u.changes.iterChanges((fromA, toA, _fb, _tb, ins) => {
    const a = u.startState.doc.lineAt(fromA), b = u.startState.doc.lineAt(toA);
    changes.push({ from: { line: a.number - 1, ch: fromA - a.from }, to: { line: b.number - 1, ch: toA - b.from }, insert: ins.toString() });
  });
  setText(u.state.doc.toString());
  vscode.postMessage({ type: 'edit', changes });
});

export function showEditor(folds = []) {
  root.innerHTML = '';
  root.className = 'editor';
  const view = new EditorView({
    parent: root,
    state: EditorState.create({
      doc: text,
      extensions: [
        drawSelection(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage }),
        // Undo and redo belong to VS Code, which owns the document; swallow the keys so the browser does not undo too.
        codeFolding(),
        keymap.of([{ key: 'Mod-l', run: toggleTask }, ...formatKeys, { key: 'Mod-z', run: () => true }, { key: 'Mod-y', run: () => true }, { key: 'Mod-Shift-z', run: () => true }, indentWithTab, ...searchKeymap, ...foldKeymap, ...defaultKeymap]),
        search({ top: true }),
        autocompletion({ override: [wikiComplete], icons: false }),
        readingMode.of([]),
        livePreview,
        blockField,
        clicks,
        toHost,
        foldsToHost,
        hiddenMarks(),
        reviewExtension,
      ],
    }),
  });
  // Folds saved last time, only where that line still starts a foldable heading.
  ensureSyntaxTree(view.state, view.state.doc.length, 500);
  const effects = [];
  for (const n of folds) {
    if (n > view.state.doc.lines) continue;
    const l = view.state.doc.line(n), r = /^#{1,6}\s/.test(l.text) && foldable(view.state, l.from, l.to);
    if (r) effects.push(foldEffect.of(r));
  }
  lastFolds = JSON.stringify(folds);
  if (effects.length) view.dispatch({ effects });
  view.focus();
  return view;
}

// A change from outside: replace only the differing middle so the cursor stays where it was.
// `own`: VS Code's undo or redo of an edit made here, which does not count as a change from outside.
export function updateEditor(view, next, own = false) {
  const change = diffRange(view.state.doc.toString(), next);
  setText(next);
  view.dispatch({ changes: change, annotations: [Remote.of(true), Outside.of(!own)] });
}

export const setNames = (n, md) => { names = n; mdLinks = !!md; };

export function imageResolved(name, src) {
  images.set(name, src);
  for (const img of document.querySelectorAll(`img[data-name="${CSS.escape(name)}"]`)) {
    if (src) { img.src = src; img.classList.remove('missing'); }
    else img.classList.add('missing');
  }
}
