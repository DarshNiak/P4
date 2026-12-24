// Collects the licence text of every library that ships in the game.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'

const seen = new Set()
const out = ['Bean Voyage uses these open-source libraries.\n']
function add(name) {
  if (seen.has(name)) return
  seen.add(name)
  const dir = `node_modules/${name}`
  const pkg = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'))
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f))
  const by = typeof pkg.author === 'object' ? pkg.author.name : pkg.author
  out.push(`${'-'.repeat(60)}\n${name} ${pkg.version} (${pkg.license})\n\n${file ? readFileSync(`${dir}/${file}`, 'utf8').trim() : `Copyright ${by ?? 'the authors'}. Licence: ${pkg.license}.`}\n`)
  Object.keys(pkg.dependencies ?? {}).forEach(add)
}
Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies).forEach(add)
mkdirSync('public', { recursive: true })
writeFileSync('public/licenses.txt', out.join('\n'))
