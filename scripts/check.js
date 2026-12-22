// Static checks for the rules in the spec. Run by CI: node scripts/check.js
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const fail = [];
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1'); // drop comments
const root = new URL('..', import.meta.url).pathname;
const html = readFileSync(join(root, 'index.html'), 'utf8');

// 1. CSP meta tag, strict, no inline script.
const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1];
if (!csp) fail.push('index.html has no Content-Security-Policy meta tag');
else {
  if (!/default-src 'none'/.test(csp)) fail.push("CSP must start from default-src 'none'");
  if (/unsafe-inline|unsafe-eval|\*|https?:/.test(csp)) fail.push('CSP must not allow unsafe-inline, unsafe-eval, wildcards or other hosts');
  if (!/script-src 'self'/.test(csp)) fail.push("CSP needs script-src 'self'");
}
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  if (!/\bsrc=/.test(m[1]) || m[2].trim()) fail.push('inline <script> found');
}
if (/\son[a-z]+\s*=|\sstyle\s*=/i.test(html)) fail.push('inline event handler or style attribute in index.html');

// 2. No third-party URLs in shipped files.
const shipped = ['index.html', 'style.css'];
const walk = (d) => { for (const f of readdirSync(join(root, d))) { const p = join(d, f); statSync(join(root, p)).isDirectory() ? walk(p) : shipped.push(p); } };
walk('src');
for (const f of shipped) {
  const t = readFileSync(join(root, f), 'utf8');
  if (/(src|href)\s*=\s*["']?(https?:)?\/\//i.test(t) || /url\(\s*["']?(https?:)?\/\//i.test(t) || /@import|fetch\(|XMLHttpRequest|WebSocket|eval\(|new Function|import\(\s*["']https?:/.test(t)) fail.push(`${f}: external resource or dynamic code`);
  if (f.startsWith('src/') && /Math\.random/.test(code(t)) && !['src/main.js'].includes(f)) fail.push(`${f}: Math.random is only allowed in main.js (picking a fresh seed)`);
}
// 3. Game logic stays pure: no browser or Node APIs.
for (const f of ['src/logic.js', 'src/biomes.js', 'src/rng.js', 'src/awards.js', 'src/bots.js', 'src/fx.js', 'src/ui.js', 'src/sim.js', 'src/help.js', 'src/critters.js']) {
  const t = readFileSync(join(root, f), 'utf8');
  if (/\b(document|window|canvas|AudioContext|localStorage|Date\.now|performance\.now|require\(|process\.|Math\.random)/.test(code(t))) fail.push(`${f}: pure logic must not touch the DOM, clock or Node`);
}
// 4. Nothing secret-looking in the repo.
for (const f of [...shipped, 'package.json', 'agents.md', 'README.md']) {
  const t = readFileSync(join(root, f), 'utf8');
  if (/(api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{8,}/i.test(t) || /-----BEGIN [A-Z ]*PRIVATE KEY/.test(t)) fail.push(`${f}: looks like it contains a secret`);
}
if (fail.length) { console.error('CHECK FAILED:\n- ' + fail.join('\n- ')); process.exit(1); }
console.log(`Checks passed (${shipped.length} shipped files).`);
