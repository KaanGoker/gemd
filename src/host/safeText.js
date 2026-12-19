// @ts-check
// Text that comes from a vault or an agent (a link, a path, a setting, an error) on its way into a notification.

// VS Code turns `[label](command:...)` inside a notification into a link that runs the command on a click, so a note or
// a file name must never bring one along. Control and direction characters go too: they can hide or reorder words.
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\x00-\x1F\x7F-\x9F\u200B-\u200F\u2028-\u202E\u2060-\u2069\uFEFF]+/g;

/**
 * @param {unknown} s
 * @param {number} [max=400]
 * @returns {string}
 */
const plain = (s, max = 400) => {
  const t = String(s).slice(0, max * 4).replace(INVISIBLE, ' ').replace(/\](?=\()/g, '] ');
  return t.length > max ? t.slice(0, max) + '...' : t;
};

module.exports = { plain };
