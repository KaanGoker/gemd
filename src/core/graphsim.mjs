// @ts-check
// A small force simulation for the graph view: links pull, nearby nodes push (found through a grid, so a tick is
// linear in the number of nodes), a light pull to the middle keeps separate islands in view. Positions are typed
// arrays.

const REACH = 140,
  LINK = 60,
  PUSH = 150,
  PULL = 0.04,
  DAMP = 0.6;

export class Sim {
  constructor({ nodes, edges }) {
    const n = nodes.length;
    this.n = n;
    this.edges = edges;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    this.fixed = new Uint8Array(n);
    this.deg = new Uint16Array(n);
    /** @type {Int32Array | null} Grid cell links of the push step, made on the first tick. */
    this.next = null;
    for (const [a, b] of edges) {
      this.deg[a]++;
      this.deg[b]++;
    }
    for (let i = 0; i < n; i++) {
      const r = 16 * Math.sqrt(i + 0.5),
        t = i * 2.399963;
      this.x[i] = r * Math.cos(t);
      this.y[i] = r * Math.sin(t);
    }
    this.alpha = 1;
  }
  reheat(a = 0.4) {
    this.alpha = Math.max(this.alpha, a);
  }
  pin(i, x, y) {
    this.fixed[i] = 1;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = this.vy[i] = 0;
  }
  unpin(i) {
    this.fixed[i] = 0;
  }
  nearest(px, py, r) {
    let best = -1,
      bd = r * r;
    for (let i = 0; i < this.n; i++) {
      const d = (this.x[i] - px) ** 2 + (this.y[i] - py) ** 2;
      if (d <= bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  tick() {
    const { n, x, y, vx, vy, fixed, deg, edges } = this,
      a = this.alpha;
    // push: nodes in the same or a neighboring grid cell
    // cells are linked lists through `next`: no arrays are made per tick
    const head = new Map(),
      next = (this.next ??= new Int32Array(n)),
      key = (cx, cy) => cx * 100003 + cy;
    const cx = new Int32Array(n),
      cy = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      cx[i] = Math.floor(x[i] / REACH);
      cy[i] = Math.floor(y[i] / REACH);
      const k = key(cx[i], cy[i]);
      next[i] = head.has(k) ? head.get(k) : -1;
      head.set(k, i);
    }
    for (let i = 0; i < n; i++) {
      for (let gx = cx[i] - 1; gx <= cx[i] + 1; gx++)
        for (let gy = cy[i] - 1; gy <= cy[i] + 1; gy++) {
          let j = head.has(key(gx, gy)) ? head.get(key(gx, gy)) : -1;
          for (; j >= 0; j = next[j]) {
            if (j <= i) continue;
            let dx = x[i] - x[j],
              dy = y[i] - y[j],
              d2 = dx * dx + dy * dy;
            if (d2 > REACH * REACH) continue;
            if (d2 < 1) {
              dx = (i - j) % 2 ? 0.5 : -0.5;
              dy = 0.5;
              d2 = 0.5;
            }
            const w = (PUSH * a) / d2;
            vx[i] += dx * w;
            vy[i] += dy * w;
            vx[j] -= dx * w;
            vy[j] -= dy * w;
          }
        }
    }
    // pull: links toward their length, a hub gives way more than a leaf
    for (const [p, q] of edges) {
      const dx = x[q] - x[p],
        dy = y[q] - y[p],
        d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = ((d - LINK) / d) * 0.6 * a,
        bp = deg[q] / (deg[p] + deg[q]),
        bq = 1 - bp;
      vx[p] += dx * f * bp;
      vy[p] += dy * f * bp;
      vx[q] -= dx * f * bq;
      vy[q] -= dy * f * bq;
    }
    for (let i = 0; i < n; i++) {
      if (fixed[i]) {
        vx[i] = vy[i] = 0;
        continue;
      }
      vx[i] -= x[i] * PULL * a;
      vy[i] -= y[i] * PULL * a;
      vx[i] *= DAMP;
      vy[i] *= DAMP;
      x[i] += vx[i];
      y[i] += vy[i];
    }
    this.alpha *= 0.99;
    return this.alpha;
  }
}
