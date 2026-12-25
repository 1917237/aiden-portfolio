import { cp, copyFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const dist = path.join(root, 'dist')
const staticSite = path.join(root, 'static-site')
const spaIndex = path.join(dist, 'index.html')

if (!existsSync(spaIndex)) {
  throw new Error('dist/index.html is missing. Run npm run build first.')
}
if (!existsSync(path.join(staticSite, 'index.html'))) {
  throw new Error('static-site/index.html is missing.')
}

await copyFile(spaIndex, path.join(dist, '404.html'))
await mkdir(path.join(dist, 'privacy'), { recursive: true })
await copyFile(spaIndex, path.join(dist, 'privacy', 'index.html'))
await cp(staticSite, dist, { recursive: true })
