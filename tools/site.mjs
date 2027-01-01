// writes site/: what the web server publishes. The page is the same single file as dist/eclipse.html, plus the picture used when the link is shared
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { build } from './build.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'site'); fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(await build(), path.join(out, 'index.html')); fs.copyFileSync(path.join(root, 'assets/cover.jpg'), path.join(out, 'cover.jpg'));
fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nAllow: /\n');
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ commit: process.env.SITE_COMMIT ?? process.env.VERCEL_GIT_COMMIT_SHA ?? 'local' }) + '\n');
