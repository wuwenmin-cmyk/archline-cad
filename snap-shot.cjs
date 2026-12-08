const { chromium } = require('./node_modules/.pnpm/playwright@1.64.0/node_modules/playwright')

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 1400, height: 850 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto('http://127.0.0.1:4175', { waitUntil: 'networkidle' })
  // Close the welcome window by clicking the veil outside it.
  await page.mouse.click(40, 700)
  await page.waitForTimeout(600)
  const count = await page.locator('.snap-status').count()
  const text = count ? await page.locator('.snap-status').innerText() : ''
  const box = count ? await page.locator('.snap-status').boundingBox() : null
  await page.screenshot({ path: 'snap-status-open.png' })
  if (count) {
    await page.locator('.snap-more').click()
    await page.waitForTimeout(300)
    await page.screenshot({ path: 'snap-status-popup.png' })
  }
  console.log(JSON.stringify({ count, text, box, errors }, null, 2))
  await browser.close()
})()
