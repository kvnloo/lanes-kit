// Build the committed dist/ (no-build consumers load these straight from a CDN or a git checkout):
//   dist/lanes-kit.js            core: every renderer and mount, both orb adapters registered (thinking-orbs
//                                engine and ice-orb inlined), one ESM file
//   dist/adapters/<name>.js      one orb adapter + its library, standalone (registerOrbAdapter seam)
//   dist/lanes-kit.base.css      layout and components, theme-agnostic
//   dist/themes/<name>.css       one theme: generated tokens from src/themes.js (colours, role and
//                                provider hues, motion) + the theme's hand-written CSS (src/themes/<name>.css)
//   dist/lanes-kit.css           base + every theme
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { THEMES, THEME_NAMES } from '../src/themes.js'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)))
const CREDIT = 'Bundles thinking-orbs/engine (MIT, Jakub Antalik), ice-orb (MIT, Kevin Rajan) and the vector build of the jarvis orb (MIT, cyber1443).'
mkdirSync('dist/adapters', { recursive: true })
mkdirSync('dist/themes', { recursive: true })
const common = { bundle: true, format: 'esm', platform: 'neutral', target: 'es2020', legalComments: 'inline' }
await build({ ...common, entryPoints: ['src/index.js'], outfile: 'dist/lanes-kit.js', banner: { js: `/*! lanes-kit ${pkg.version} | MIT | Kevin Rajan. ${CREDIT} */` } })
for (const name of ['thinking-orbs', 'ice-orb']) {
  await build({ ...common, entryPoints: [`src/adapters/${name}.js`], outfile: `dist/adapters/${name}.js`, banner: { js: `/*! lanes-kit ${pkg.version} adapters/${name} | MIT | Kevin Rajan. ${CREDIT} */` } })
}

// The jarvis-orb adapter draws with three.js, so it is its own bundle (three is inlined and tree-shaken);
// the core above stays dependency-free and carries only the vector build of the same orb.
await build({
  ...common, minify: true, entryPoints: ['src/adapters/jarvis-orb.js'], outfile: 'dist/adapters/jarvis-orb.js',
  banner: { js: `/*! lanes-kit ${pkg.version} adapters/jarvis-orb | MIT | Kevin Rajan. Bundles jarvis-ai-orb-web-animation's orb (MIT, cyber1443) and three (MIT, three.js authors). */` }
})

/** Theme tokens generated from the JS theme (one source of truth for colours and motion). */
function tokens(th) {
  const sel = `.lk-root[data-lk-theme='${th.name}']`
  const m = th.motion
  const lines = [
    `--lk-motion-ease: ${Math.round(m.ease * 1000)}ms;`, `--lk-motion-split: ${Math.round(m.split * 1000)}ms;`,
    `--lk-motion-spring-decay: ${m.decay};`, `--lk-motion-spring-freq: ${m.freq};`,
    `--lk-motion-trail: ${m.trail};`, `--lk-motion-trail-dt: ${Math.round(m.trailDt * 1000)}ms;`, `--lk-motion-pulse: ${m.pulse};`,
    ...Object.entries(th.roles).map(([k, v]) => `--lk-role-${k}: ${v};`),
    ...Object.entries(th.providers).map(([k, v]) => `--lk-provider-${k}: ${v};`)
  ]
  return `/* generated from src/themes.js: motion personality and the hue per role ring / provider */\n${sel} {\n  ${lines.join('\n  ')}\n}\n`
}

const base = readFileSync('src/css/base.css', 'utf8')
const head = `/*! lanes-kit ${pkg.version} | MIT | Kevin Rajan */\n`
writeFileSync('dist/lanes-kit.base.css', head + base)
const themeCss = {}
for (const name of THEME_NAMES) {
  themeCss[name] = tokens(THEMES[name]) + readFileSync(`src/themes/${name}.css`, 'utf8')
  writeFileSync(`dist/themes/${name}.css`, head + themeCss[name])
}
writeFileSync('dist/lanes-kit.css', head + base + '\n' + THEME_NAMES.map(n => themeCss[n]).join('\n'))
for (const f of ['dist/lanes-kit.js', 'dist/adapters/thinking-orbs.js', 'dist/adapters/ice-orb.js', 'dist/adapters/jarvis-orb.js', 'dist/lanes-kit.base.css', 'dist/lanes-kit.css', ...THEME_NAMES.map(n => `dist/themes/${n}.css`)]) console.log(f, statSync(f).size, 'bytes')
