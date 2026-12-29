// Checks the built no-server site (web/dist): CSP first in <head>, no inline script/style, no third-party URLs, a 404.html for deep links.
import fs from 'node:fs';
import path from 'node:path';
const dist = path.resolve(process.argv[2] || 'dist');
const problems = [];
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const head = /<head[^>]*>\s*([\s\S]*?)<\/head>/.exec(html)?.[1] ?? '';
if (!/^<meta http-equiv="Content-Security-Policy"/.test(head.trim())) problems.push('the CSP meta is not the first element of <head>');
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) problems.push('inline <script> in index.html');
if (/\sstyle\s*=/i.test(html) || /<style[\s>]/i.test(html)) problems.push('inline style in index.html');
if (/(?:src|href)=["']https?:/i.test(html)) problems.push('external src/href in index.html');
// 'x' is only the dummy base of new URL(path, 'http://x'); no request is ever made to it
const ALLOWED_HOSTS = new Set(['x', 'api.xperteleven.com', 'github.com', 'www.w3.org', 'developercertificate.org', 'www.xperteleven.com', 'xperteleven.com', 'reactjs.org', 'react.dev', 'github.io', 'legacy.reactjs.org', 'fb.me']);
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(dist)) {
  if (!/\.(js|css|html|webmanifest|svg)$/.test(f)) continue;
  const text = fs.readFileSync(f, 'utf8');
  if (f.endsWith('.css') && /url\(\s*["']?https?:/i.test(text)) problems.push(`${path.relative(dist, f)}: external url() in CSS`);
  for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) {
    const host = m[1].toLowerCase();
    if (![...ALLOWED_HOSTS].some((h) => host === h || host.endsWith('.' + h))) problems.push(`${path.relative(dist, f)}: unexpected host ${host}`);
  }
}
if (!fs.existsSync(path.join(dist, '404.html'))) problems.push('404.html (SPA fallback for GitHub Pages) is missing');
const sw = fs.readFileSync(path.join(dist, 'sw.js'), 'utf8');
if (!/api\//.test(sw)) problems.push('the service worker does not mention /api/ (it must ignore it)');
if (problems.length) { console.error('DIST CHECK FAILED:\n- ' + [...new Set(problems)].join('\n- ')); process.exit(1); }
console.log('dist check ok:', dist);
