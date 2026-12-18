// @ts-check
// The page of a `.base` file: the base shown full size, from the file the host reads.
import { vscode, root } from './shared.js';
import { mountBase, baseResult } from './bases/mount.js';

mountBase(root);
window.addEventListener('message', ({ data: m }) => {
  if (m.type === 'baseResult') baseResult(m);
  else if (m.type === 'font') document.documentElement.style.setProperty('--size', m.fontSize + 'px');
});
vscode.postMessage({ type: 'ready' });
