// Writes THIRD_PARTY_NOTICES.md: every package that ends up in a bundle, with its license text.
// Run it after a dependency changes: npm run notices
import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const manifest = dir => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
const entries = [...manifest('.').scripts.build.matchAll(/esbuild (\S+)/g)].map(m => m[1]);
const found = new Map();

for (const entry of entries) {
  const { metafile } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    metafile: true,
    outdir: 'dist',
    logLevel: 'error',
    platform: entry.includes('webview') ? 'browser' : 'node',
    external: ['vscode'],
  });
  for (const out of Object.values(metafile.outputs))
    for (const [file, { bytesInOutput }] of Object.entries(out.inputs)) {
      const dir = /^.*node_modules\/(?:@[^/]+\/)?[^/]+/.exec(file)?.[0];
      if (dir && bytesInOutput) found.set(dir, manifest(dir));
    }
}
// Its stylesheet and fonts are copied, not bundled.
found.set('node_modules/katex', manifest('node_modules/katex'));

const license = (dir, pkg) => {
  const file = readdirSync(dir).find(f => /^(licen[sc]e|copying)/i.test(f));
  if (file) return readFileSync(join(dir, file), 'utf8').trim();
  const who = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
  return `No license file in the package. Its manifest says: ${pkg.license}${who ? `, ${who}` : ''}.`;
};
// Code a package took over from others, with the notices it keeps for them.
const inner = dir => {
  const file = readdirSync(dir).find(f => /^third[_-]?party/i.test(f));
  return file ? `\n\`\`\`\n${readFileSync(join(dir, file), 'utf8').trim()}\n\`\`\`\n` : '';
};
const seen = new Set();
const parts = [...found]
  .map(([dir, pkg]) => ({ dir, pkg, id: `${pkg.name} ${pkg.version}` }))
  .sort((a, b) => a.id.localeCompare(b.id))
  .filter(({ id }) => !seen.has(id) && seen.add(id))
  .map(({ dir, pkg, id }) => `## ${id} (${pkg.license})\n\n\`\`\`\n${license(dir, pkg)}\n\`\`\`\n${inner(dir)}`);

writeFileSync(
  'THIRD_PARTY_NOTICES.md',
  '# Third-party notices\n\n' +
    'Gemd bundles the following open source packages. Their licenses are reproduced below.\n\n' +
    parts.join('\n'),
);
console.log(`${parts.length} packages`);
