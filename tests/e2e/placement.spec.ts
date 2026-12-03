import { expect, test } from '@playwright/test'
import { gameMinuteMs, SHIFT_URL, shiftStartsAt } from './balance.ts'
import { startShift } from './shift.ts'

test.describe.configure({ timeout: 60_000 }) // Espera un minuto de juego con el reloj real.

test('antes del turno se arrastra a un repartidor por el mapa, y el reloj arranca con "Comenzar turno"', async ({ page }) => {
  await page.goto(SHIFT_URL)
  const placement = page.getByTestId('placement')
  await expect(placement).toContainText('Ubicá a tus repartidores')
  const time = page.getByTestId('shift-time')
  await expect(time).toHaveText(shiftStartsAt)

  // Arrastrar al repartidor 1 un buen trecho: queda en la calle más cercana a donde se lo suelta.
  const rider = page.getByTestId('map').getByRole('button', { name: /^Repartidor 1 ·/ })
  const map = page.getByTestId('map').locator('.maplibregl-canvas')
  const before = await rider.boundingBox()
  const area = await map.boundingBox()
  if (!before || !area) throw new Error('Sin repartidor o sin mapa')
  const target = { x: area.x + area.width / 2, y: area.y + area.height * 0.7 }
  if (Math.abs(target.y - (before.y + before.height)) < 80) target.y = area.y + area.height * 0.3
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await page.mouse.move(target.x, target.y, { steps: 8 })
  await page.mouse.up()
  const after = await rider.boundingBox()
  expect(Math.hypot((after?.x ?? 0) - before.x, (after?.y ?? 0) - before.y)).toBeGreaterThan(60)
  // Soltarlo no lo elige, y el mapa no se movió: los restaurantes siguen donde estaban.
  await expect(rider).toHaveAttribute('aria-pressed', 'false')

  // Mientras se ubica, el reloj no corre.
  await page.waitForTimeout(1500)
  await expect(time).toHaveText(shiftStartsAt)

  await startShift(page)
  await expect(placement).toHaveCount(0)
  await expect(time).not.toHaveText(shiftStartsAt, { timeout: gameMinuteMs + 2000 })
})

test('la barra espaciadora también comienza el turno', async ({ page }) => {
  await page.goto(SHIFT_URL)
  await expect(page.getByTestId('placement')).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('placement')).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveCount(0)
})
