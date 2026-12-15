import { createServer } from 'node:http'
import { copyFile, mkdir, readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const boardDir = dirname(fileURLToPath(import.meta.url))
const distDir = join(boardDir, 'dist')

function parseArgs(argv) {
  const out = {}
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index]
    if (!key.startsWith('--')) continue
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) {
      out[key.slice(2)] = 'true'
    } else {
      out[key.slice(2)] = value
      index += 1
    }
  }
  return out
}

const args = parseArgs(process.argv.slice(2))
const personal = Boolean(
  args.name || args.studentId || args.advisor || args.photo || args.scoreQr || args.workQr,
)
const outDir = args.out ? resolve(args.out) : join(boardDir, personal ? 'private' : '.')

try {
  await stat(join(distDir, 'index.html'))
} catch {
  console.error('Missing dist/index.html. Run `pnpm install --ignore-workspace && pnpm build` in this folder first.')
  process.exit(1)
}

const localDir = join(distDir, '__local__')
await mkdir(localDir, { recursive: true })

const params = new URLSearchParams({ export: '1' })
for (const key of ['name', 'studentId', 'advisor', 'photo', 'scoreQr', 'workQr']) {
  if (args[key]) params.set(key, args[key])
}
for (const [key, file] of [
  ['photo', args.photo],
  ['scoreQr', args.scoreQr],
  ['workQr', args.workQr],
]) {
  if (!file) continue
  const extension = extname(file) || '.png'
  const name = `${key}${extension}`
  await copyFile(resolve(file), join(localDir, name))
  params.set(key, `/__local__/${name}`)
}

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    let file = normalize(join(distDir, pathname))
    if (!file.startsWith(distDir)) {
      response.writeHead(403)
      response.end()
      return
    }
    const info = await stat(file).catch(() => null)
    if (!info || info.isDirectory()) file = join(distDir, 'index.html')
    const data = await readFile(file)
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(file).toLowerCase()] || 'application/octet-stream',
    })
    response.end(data)
  } catch (error) {
    response.writeHead(500)
    response.end(String(error))
  }
})

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
const port = server.address().port
const url = `http://127.0.0.1:${port}/?${params.toString()}`

await mkdir(outDir, { recursive: true })
const browser = await chromium.launch({ headless: true })
const pdfPage = await browser.newPage({ viewport: { width: 900, height: 1800 } })
await pdfPage.goto(url, { waitUntil: 'networkidle' })
await pdfPage.evaluate(() => document.fonts.ready)
await pdfPage.waitForFunction(() => [...document.images].every((image) => image.complete))
const pdfPath = join(outDir, 'pioneer-board-900x1800.pdf')
await pdfPage.pdf({
  path: pdfPath,
  width: '900mm',
  height: '1800mm',
  printBackground: true,
  preferCSSPageSize: true,
  margin: { top: '0', right: '0', bottom: '0', left: '0' },
})

const previewPage = await browser.newPage({
  viewport: { width: 900, height: 1800 },
  deviceScaleFactor: 2,
})
await previewPage.goto(url, { waitUntil: 'networkidle' })
await previewPage.evaluate(() => document.fonts.ready)
await previewPage.waitForFunction(() => [...document.images].every((image) => image.complete))
const previewPath = join(outDir, 'pioneer-board-preview.jpg')
await previewPage.locator('.board').screenshot({ path: previewPath, type: 'jpeg', quality: 95 })

await browser.close()
server.close()

console.log(`PDF: ${pdfPath}`)
console.log(`Preview: ${previewPath}`)
