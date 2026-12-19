// @ts-check
// The graph webview: a canvas drawing of the vault's link graph with the force simulation of graphsim.mjs.
import { Sim } from '../core/graphsim.mjs';
import { localGraph, withoutOrphans } from '../core/graph.mjs';

const api = acquireVsCodeApi();
const cv = /** @type {HTMLCanvasElement} */ (document.getElementById('cv')),
  ctx = cv.getContext('2d');
const $ = id => /** @type {HTMLElement} */ (document.getElementById(id));
const $input = id => /** @type {HTMLInputElement} */ (document.getElementById(id));
const css = n => getComputedStyle(document.body).getPropertyValue(n).trim();

let full = { nodes: [], edges: [] },
  graph = full,
  sim = null,
  adj = [],
  current = '',
  hover = -1,
  query = '',
  matches = null;
let view = { k: 1, x: 0, y: 0 },
  touched = false,
  dirty = true,
  drag = null,
  colors = {};
const saved = new Map();

// Node size in screen pixels grows with the square root of the zoom, so dots stay readable far out and do not balloon
// far in.
const radius = d => 3 + Math.sqrt(d) * 1.9;
const world = d => radius(d) / Math.sqrt(view.k);
const palette = () => ({
  bg: css('--vscode-editor-background') || '#1e1e1e',
  fg: css('--vscode-foreground') || '#ccc',
  dim: css('--vscode-descriptionForeground') || '#888',
  accent: css('--vscode-textLink-foreground') || '#4fc1ff',
  node: css('--vscode-descriptionForeground') || '#999',
  orphan: css('--vscode-disabledForeground') || '#777',
  font: css('--vscode-font-family') || 'sans-serif',
  hit: css('--vscode-charts-yellow') || '#ddb100',
  line: css('--vscode-editorWidget-border') || css('--vscode-panel-border') || '#555',
  tip: css('--vscode-editorHoverWidget-background') || '#252526',
  tipFg: css('--vscode-editorHoverWidget-foreground') || '#ccc',
});

function rebuild() {
  if (sim) graph.nodes.forEach((n, i) => saved.set(n.id, [sim.x[i], sim.y[i]]));
  let g = full;
  if ($input('local').checked) g = current ? localGraph(g, current, 2) : { nodes: [], edges: [] };
  if (!$input('orphans').checked) g = withoutOrphans(g);
  graph = g;
  sim = new Sim(g);
  g.nodes.forEach((n, i) => {
    const p = saved.get(n.id);
    if (p) {
      sim.x[i] = p[0];
      sim.y[i] = p[1];
    }
  });
  sim.alpha = saved.size ? 0.5 : 1;
  adj = g.nodes.map(() => []);
  for (const [a, b] of g.edges) {
    adj[a].push(b);
    adj[b].push(a);
  }
  hover = -1;
  touched = false;
  $('count').textContent = `${g.nodes.length} notes, ${g.edges.length} links`;
  $('empty').hidden = g.nodes.length > 0;
  $('empty').textContent = $input('local').checked && !current ? 'Open a note to see its local graph.' : 'No notes to show.';
  matchSearch();
  dirty = true;
}

function matchSearch() {
  const q = query.trim().toLowerCase();
  matches = q
    ? new Set(
        graph.nodes
          .map((n, i) => (n.title.toLowerCase().includes(q) || n.id.toLowerCase().includes(q) ? i : -1))
          .filter(i => i >= 0),
      )
    : null;
  dirty = true;
}

function fit() {
  if (!graph.nodes.length) return;
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (let i = 0; i < sim.n; i++) {
    x0 = Math.min(x0, sim.x[i]);
    x1 = Math.max(x1, sim.x[i]);
    y0 = Math.min(y0, sim.y[i]);
    y1 = Math.max(y1, sim.y[i]);
  }
  const w = cv.clientWidth,
    h = cv.clientHeight,
    pad = 50;
  const k = Math.min(
    2,
    Math.max(0.05, Math.min((w - pad * 2) / Math.max(x1 - x0, 1), (h - pad * 2 - 40) / Math.max(y1 - y0, 1))),
  );
  view = { k, x: w / 2 - ((x0 + x1) / 2) * k, y: h / 2 + 18 - ((y0 + y1) / 2) * k };
}

const toWorld = (px, py) => [(px - view.x) / view.k, (py - view.y) / view.k];

function resize() {
  const r = window.devicePixelRatio || 1;
  cv.width = Math.floor(cv.clientWidth * r);
  cv.height = Math.floor(cv.clientHeight * r);
  dirty = true;
}

function draw() {
  const r = window.devicePixelRatio || 1,
    w = cv.clientWidth,
    h = cv.clientHeight;
  ctx.setTransform(r, 0, 0, r, 0, 0);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, w, h);
  const { x, y } = sim,
    { k } = view;
  ctx.setTransform(r * k, 0, 0, r * k, r * view.x, r * view.y);
  const near = hover >= 0 ? new Set([hover, ...adj[hover]]) : null;
  const focus = near || matches;
  // edges
  ctx.lineWidth = 1 / k;
  ctx.strokeStyle = colors.dim;
  ctx.globalAlpha = focus ? 0.12 : 0.4;
  ctx.beginPath();
  for (const [a, b] of graph.edges)
    if (!near || (a !== hover && b !== hover)) {
      ctx.moveTo(x[a], y[a]);
      ctx.lineTo(x[b], y[b]);
    }
  ctx.stroke();
  if (near) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = colors.accent;
    ctx.beginPath();
    for (const [a, b] of graph.edges)
      if (a === hover || b === hover) {
        ctx.moveTo(x[a], y[a]);
        ctx.lineTo(x[b], y[b]);
      }
    ctx.stroke();
  }
  // nodes
  const cur = graph.nodes.findIndex(n => n.id === current);
  graph.nodes.forEach((n, i) => {
    const on = !focus || focus.has(i);
    ctx.globalAlpha = on ? 1 : 0.08;
    ctx.fillStyle =
      i === cur ? colors.accent : matches && matches.has(i) ? colors.hit : n.degree ? colors.node : colors.orphan;
    ctx.beginPath();
    ctx.arc(x[i], y[i], world(n.degree), 0, 6.2832);
    ctx.fill();
  });
  // labels: hovered, matched, the current note, and the big hubs once zoomed in
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const size = 11 / Math.max(k, 0.6);
  ctx.font = `${size}px ${colors.font}`;
  ctx.fillStyle = colors.fg;
  graph.nodes.forEach((n, i) => {
    const show =
      i === hover ||
      i === cur ||
      (matches
        ? matches.has(i) && matches.size < 40
        : near
          ? near.has(i)
          : graph.nodes.length < 60 || n.degree * k >= 16);
    if (show) ctx.fillText(n.title, x[i], y[i] + world(n.degree) + 2 / k);
  });
  ctx.setTransform(r, 0, 0, r, 0, 0);
  if (hover >= 0) tip(graph.nodes[hover], r);
}

function tip(n, r) {
  const px = sim.x[hover] * view.k + view.x,
    py = sim.y[hover] * view.k + view.y;
  ctx.font = `12px ${colors.font}`;
  const label = `${n.title}  (${n.degree} link${n.degree === 1 ? '' : 's'})`,
    tw = ctx.measureText(label).width + 14;
  const bx = Math.min(Math.max(px - tw / 2, 4), cv.clientWidth - tw - 4),
    by = Math.max(py - radius(n.degree) * Math.sqrt(view.k) - 30, 4);
  ctx.fillStyle = colors.tip;
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, tw, 22, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = colors.tipFg;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 7, by + 11);
}

function frame() {
  if (sim && sim.alpha > 0.015) {
    const t0 = performance.now();
    do {
      sim.tick();
    } while (performance.now() - t0 < 6 && sim.alpha > 0.015);
    if (!touched) fit();
    dirty = true;
  }
  if (dirty && sim) {
    dirty = false;
    draw();
  }
  requestAnimationFrame(frame);
}

// pointer: drag a node, drag the background to pan, wheel to zoom, click a node to open it
const pick = e => {
  const [wx, wy] = toWorld(e.offsetX, e.offsetY);
  return sim ? sim.nearest(wx, wy, 10 / view.k + 3) : -1;
};
let down = null;
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  const i = pick(e);
  down = { x: e.offsetX, y: e.offsetY, node: i, moved: false, vx: view.x, vy: view.y };
  if (i >= 0) {
    drag = i;
    sim.pin(i, sim.x[i], sim.y[i]);
  }
});
cv.addEventListener('pointermove', e => {
  if (down) {
    const dx = e.offsetX - down.x,
      dy = e.offsetY - down.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) down.moved = true;
    if (down.moved && drag != null) {
      const [wx, wy] = toWorld(e.offsetX, e.offsetY);
      sim.pin(drag, wx, wy);
      sim.reheat(0.3);
    } else if (down.moved) {
      view.x = down.vx + dx;
      view.y = down.vy + dy;
      touched = true;
      dirty = true;
    }
    return;
  }
  const i = pick(e);
  if (i !== hover) {
    hover = i;
    cv.style.cursor = i >= 0 ? 'pointer' : 'grab';
    dirty = true;
  }
});
cv.addEventListener('pointerup', e => {
  if (!down) return;
  if (drag != null) {
    sim.unpin(drag);
    drag = null;
  }
  if (!down.moved && down.node >= 0) api.postMessage({ type: 'open', id: graph.nodes[down.node].id });
  down = null;
});
cv.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    const f = Math.exp(-e.deltaY * 0.0015),
      k = Math.min(8, Math.max(0.03, view.k * f)),
      s = k / view.k;
    view.x = e.offsetX - (e.offsetX - view.x) * s;
    view.y = e.offsetY - (e.offsetY - view.y) * s;
    view.k = k;
    touched = true;
    dirty = true;
  },
  { passive: false },
);
cv.addEventListener('pointerleave', () => {
  if (!down && hover >= 0) {
    hover = -1;
    dirty = true;
  }
});

$input('q').addEventListener('input', e => {
  query = /** @type {HTMLInputElement} */ (e.target).value;
  matchSearch();
});
$input('local').addEventListener('change', () => {
  saved.clear();
  rebuild();
});
$input('orphans').addEventListener('change', rebuild);
$('fit').addEventListener('click', () => {
  touched = false;
  fit();
  dirty = true;
});
window.addEventListener('resize', () => {
  resize();
  if (!touched && sim) fit();
});
new MutationObserver(() => {
  colors = palette();
  dirty = true;
}).observe(document.body, { attributes: true, attributeFilter: ['class'] });

window.addEventListener('message', ({ data: m }) => {
  if (m.type === 'data') {
    full = { nodes: m.nodes, edges: m.edges };
    current = m.current || current;
    rebuild();
  } else if (m.type === 'current') {
    current = m.id || '';
    if ($input('local').checked) {
      saved.clear();
      rebuild();
    } else dirty = true;
  }
});
colors = palette();
resize();
frame();
api.postMessage({ type: 'ready' });
