// Build dist/lanes-kit.js (one ESM file, thinking-orbs' engine inlined) and dist/lanes-kit.css.
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { build } from 'esbuild'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
mkdirSync('dist', { recursive: true })
await build({
  entryPoints: ['src/index.js'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2020',
  outfile: 'dist/lanes-kit.js',
  legalComments: 'inline',
  banner: { js: `/*! lanes-kit ${pkg.version} | MIT | Kevin Rajan. Bundles thinking-orbs/engine (MIT, Jakub Antalik). */` }
})
copyFileSync('src/lanes-kit.css', 'dist/lanes-kit.css')
for (const f of ['dist/lanes-kit.js', 'dist/lanes-kit.css']) console.log(f, statSync(f).size, 'bytes')
