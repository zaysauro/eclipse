// writes site/: what the web server publishes. The same single file as dist/eclipse.html, plus what Kumo puts on each of its games: title and sharing data (tools/kumo/head.html) and a link back to the other games (tools/kumo/back.html)
// The marked blocks are the ones Kumo's own publishing script writes and its monitor looks for, so either can publish this game
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { build } from './build.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'site'), part = n => fs.readFileSync(path.join(root, 'tools/kumo', n), 'utf8'); fs.mkdirSync(out, { recursive: true });
let t = fs.readFileSync(await build(), 'utf8'); const charset = '<meta charset="utf-8">', i = t.indexOf(charset) + charset.length, end = t.lastIndexOf('</body>'); if (i < charset.length || end < 0) throw new Error('page layout changed');
t = t.slice(0, i) + part('head.html') + t.slice(i, end).replace(/<title>.*?<\/title>\n?/, '') + part('back.html') + t.slice(end);
fs.writeFileSync(path.join(out, 'index.html'), t); fs.copyFileSync(path.join(root, 'assets/cover.jpg'), path.join(out, 'og.jpg'));
fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nAllow: /\n');
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ commit: process.env.SITE_COMMIT ?? process.env.VERCEL_GIT_COMMIT_SHA ?? 'local' }) + '\n');
