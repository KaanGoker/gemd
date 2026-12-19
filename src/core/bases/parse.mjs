// @ts-check
// A `.base` file (or a ```base block): YAML in, a plain checked structure out. Never throws.
import yaml from 'js-yaml';

/**
 * @typedef {{ property: string, direction: 'ASC' | 'DESC' }} SortSpec
 * @typedef {{ type: string, name: string, filters: unknown, order: string[] | null, sort: SortSpec[],
 *   limit: number | null, groupBy: SortSpec | null, image: string | null, cardSize: number | null,
 *   imageFit: string | null, imageAspectRatio: number | null }} BaseView
 * @typedef {{ filters: unknown, formulas: Record<string, string>,
 *   properties: Record<string, { displayName?: unknown }>,
 *   views: BaseView[] }} Base
 */

const asDir = d => (String(d || 'ASC').toUpperCase() === 'DESC' ? 'DESC' : 'ASC');
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

function sortSpec(s) {
  if (typeof s === 'string') return { property: s, direction: 'ASC' };
  const o = obj(s);
  return o && typeof o.property === 'string' ? { property: o.property, direction: asDir(o.direction) } : null;
}

function view(v, i) {
  const o = obj(v) || {};
  const sort = (Array.isArray(o.sort) ? o.sort : o.sort ? [o.sort] : []).map(sortSpec).filter(Boolean);
  const num = x => (typeof x === 'number' && Number.isFinite(x) ? x : null);
  return {
    type: typeof o.type === 'string' ? o.type : 'table',
    name: typeof o.name === 'string' && o.name ? o.name : `View ${i + 1}`,
    filters: o.filters ?? null,
    order: Array.isArray(o.order) ? o.order.filter(x => typeof x === 'string') : null,
    sort,
    limit: num(o.limit),
    groupBy: sortSpec(o.groupBy),
    image: typeof o.image === 'string' ? o.image : null,
    cardSize: num(o.cardSize),
    imageFit: typeof o.imageFit === 'string' ? o.imageFit : null,
    imageAspectRatio: num(o.imageAspectRatio),
  };
}

/**
 * The base in `text`, or `{ error }` when it is not valid YAML or not a mapping.
 * @param {string} text
 * @returns {{ base: Base, error?: undefined } | { base?: undefined, error: string }}
 */
export function parseBase(text) {
  let doc;
  try {
    doc = yaml.load(text, { schema: yaml.JSON_SCHEMA });
  } catch (e) {
    return { error: String(e?.reason || e?.message || e).split('\n')[0] };
  }
  if (doc === undefined || doc === null) doc = {};
  const o = obj(doc);
  if (!o) return { error: 'A base must be a YAML mapping with filters, formulas, properties and views.' };
  /** @type {Record<string, string>} */
  const formulas = {};
  for (const [k, v] of Object.entries(obj(o.formulas) || {})) formulas[k] = String(v);
  const views = (Array.isArray(o.views) ? o.views : []).map(view);
  return {
    base: {
      filters: o.filters ?? null,
      formulas,
      properties: obj(o.properties) || {},
      views: views.length ? views : [view({ type: 'table', name: 'Table' }, 0)],
    },
  };
}
