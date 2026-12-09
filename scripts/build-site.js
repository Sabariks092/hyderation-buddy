// Collects the landing page and only the files it uses into .site-public/ for Firebase Hosting.
// The list comes from index.html and site/site.css, so it stays in sync when the page changes.
// usage: node scripts/build-site.js   (or: npm run site:deploy)
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const out = path.join(root, '.site-public');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'site', 'site.css'), 'utf8');

const files = new Set(['index.html', 'site/site.css']);
// local src="…" and href="…" in the page (skips links, anchors and data: URLs)
for (const [, ref] of html.matchAll(/\b(?:src|href)="([^"#?:]+)"/g)) files.add(decodeURI(ref));
// url(…) in the stylesheet, relative to site/
for (const [, ref] of css.matchAll(/url\(["']?([^"')?#:]+)["']?\)/g)) files.add(path.posix.normalize(`site/${ref}`));

fs.rmSync(out, { recursive: true, force: true });
let bytes = 0;
for (const f of [...files].sort()) {
  const src = path.join(root, f);
  if (!fs.existsSync(src) || !fs.statSync(src).isFile()) { console.error(`missing: ${f}`); process.exitCode = 1; continue; }
  fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
  fs.copyFileSync(src, path.join(out, f));
  bytes += fs.statSync(src).size;
}
console.log(`${files.size} files, ${(bytes / 1024 / 1024).toFixed(1)} MB -> .site-public/`);
