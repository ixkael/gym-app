import { cpSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join, extname } from 'node:path'
import { expect, test } from '@playwright/test'
import { beginTraining, btn, checkIn, play, setup } from './help'

const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
function serve(dir: string, port = 0) {
  const s = createServer((q, r) => {
    let f = join(dir, new URL(q.url!, 'http://x').pathname); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html')
    if (!existsSync(f)) return void r.writeHead(404).end()
    r.writeHead(200, { 'content-type': types[extname(f)] ?? 'text/plain', connection: 'close' }).end(readFileSync(f))
  })
  return new Promise<{ port: number; stop: () => Promise<void> }>(ok => s.listen(port, () => ok({ port: (s.address() as AddressInfo).port, stop: () => new Promise(d => { s.close(() => d()); s.closeAllConnections() }) })))
}
test('works with the server gone, and an update waits for the session to end', async ({ page }, info) => {
  const dir = info.outputPath('site'); cpSync('dist', dir, { recursive: true })
  let server = await serve(dir); const url = `http://localhost:${server.port}/`
  await setup(page, url); await expect(page.getByText('Works without signal')).toBeVisible({ timeout: 15000 })
  await server.stop()
  await page.reload(); await checkIn(page); await btn(page, /^Core/).click(); await beginTraining(page); await expect(page.locator('.moving .solid canvas')).toBeVisible({ timeout: 25_000 }); await play(page, 2)
  await page.reload(); await expect(page.getByRole('timer')).toBeVisible()

  // A new release appears in the middle of the session.
  const html = join(dir, 'index.html'), sw = join(dir, 'sw.js')
  writeFileSync(html, readFileSync(html, 'utf8').replace('<title>Gym session</title>', '<title>New release</title>'))
  writeFileSync(sw, readFileSync(sw, 'utf8').replace(/VERSION = '\w+'/, "VERSION = 'newrelease'"))
  server = await serve(dir, server.port)
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update() })
  await expect.poll(() => page.evaluate(() => caches.has('gym-app-newrelease'))).toBe(true)
  await page.waitForTimeout(500); await page.reload()
  await expect(page).toHaveTitle('Gym session'); await expect(page.getByRole('timer')).toBeVisible()
  await btn(page, 'Menu').click(); await btn(page, 'Finish now').click(); await btn(page, 'Finish').click()
  await btn(page, 'Use the new version').click(); await expect(page).toHaveTitle('New release')
  await expect(page.getByText('2 sets logged')).toBeVisible(); await server.stop()
})
