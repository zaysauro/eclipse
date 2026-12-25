import * as esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'dist'); fs.mkdirSync(out, { recursive: true });
export async function build(entry = 'src/main.ts', name = 'eclipse', dev = false) {
  const worker = (await esbuild.build({ entryPoints: [path.join(root, 'src/render/sculptor.ts')], bundle: true, format: 'iife', target: 'es2022', minify: true, write: false, legalComments: 'none', logLevel: 'warning', loader: { '.bin': 'empty', '.woff2': 'empty', '.css': 'empty' }, define: { __DEV__: 'false', __WORKER__: '""' } })).outputFiles[0].text;
  const r = await esbuild.build({ entryPoints: [path.join(root, entry)], bundle: true, format: 'iife', target: 'es2022', minify: !dev, write: false, loader: { '.bin': 'binary', '.woff2': 'dataurl', '.css': 'text' }, define: { __DEV__: String(dev), __WORKER__: JSON.stringify(worker) }, legalComments: 'none', logLevel: 'warning' });
  const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'), html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace('<!--SCRIPT-->', () => `<script>${js}</script>`); const f = path.join(out, name + '.html'); fs.writeFileSync(f, html); console.log(`${path.relative(root, f)}  ${(html.length / 1e6).toFixed(1)} MB`); return f;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--showcase')) { await build('tools/showcase.ts', 'Eclipse-figuras'); process.exit(0); }
  await build(); if (process.argv.includes('--serve')) http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(fs.readFileSync(path.join(out, 'eclipse.html'))); }).listen(5173, () => console.log('http://localhost:5173'));
}
