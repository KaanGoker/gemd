// @ts-check
// A note's text as the edits see it: `\n` text, offsets mapped back to the raw file (BOM, `\r\n`).
import * as K from './kanban.mjs';

export class Doc {
  constructor(raw) {
    this.raw = raw;
    this.bom = raw.startsWith('\uFEFF') ? 1 : 0;
    const body = raw.slice(this.bom);
    this.text = body.replace(/\r\n/g, '\n');
    this.crs = [];
    for (let i = 0, n = 0; i < body.length; i++) if (body[i] === '\r' && body[i + 1] === '\n') this.crs.push(i - n++);
    this.eol = this.crs.length * 2 > (this.text.match(/\n/g) || []).length ? '\r\n' : '\n';
    this.ls = this.text === '' ? [] : this.text.split('\n');
    if (this.text.endsWith('\n')) this.ls.pop();
    this.starts = [];
    for (let p = 0, i = 0; i < this.ls.length; i++) {
      this.starts.push(p);
      p += this.ls[i].length + 1;
    }
  }
  at(n) {
    let lo = 0,
      hi = this.crs.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.crs[m] < n) lo = m + 1;
      else hi = m;
    }
    return n + this.bom + lo;
  }
  // The raw file with `changes` applied (new `\n` become the file's own line end).
  apply(changes) {
    return K.apply(
      this.raw,
      changes.map(c => ({ from: this.at(c.from), to: this.at(c.to), insert: c.insert.replace(/\n/g, this.eol) })),
    );
  }
  // Offset after line i's line break (the end of the text for a last line without one).
  next(i) {
    return Math.min(this.starts[i] + this.ls[i].length + 1, this.text.length);
  }
  hasBreak(i) {
    return this.starts[i] + this.ls[i].length < this.text.length;
  }
}
