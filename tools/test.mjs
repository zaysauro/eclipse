// bundles each tests/*.test.ts with esbuild and runs them in parallel under node:test
import * as esbuild from 'esbuild'; import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), out = path.join(root, 'dist/tests'); fs.rmSync(out, { recursive: true, force: true }); const pick = process.argv[2]; const f = fs.readdirSync(path.join(root, 'tests')).filter(x => x.endsWith('.test.ts') && (!pick || x.includes(pick)));
await esbuild.build({ entryPoints: f.map(x => path.join(root, 'tests', x)), bundle: true, platform: 'node', format: 'esm', outdir: out, outExtension: { '.js': '.mjs' }, loader: { '.bin': 'binary' }, define: { __DEV__: 'true' }, logLevel: 'warning' });
process.exit(spawnSync('node', ['--test', '--test-reporter=spec', ...f.map(x => path.join(out, x.replace('.ts', '.mjs')))], { stdio: 'inherit' }).status ?? 1);
