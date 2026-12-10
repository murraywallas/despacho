import { expect, test, type Page } from '@playwright/test'
import { fastestSpeed, freePlay } from './balance.ts'
import { startShift } from './shift.ts'
import { openLevels } from './title.ts'

// Se simula parte de un día con el reloj falso de Playwright hasta que llega un pedido del barrio comprado.
test.describe.configure({ timeout: 240_000 })

/** "1.296 kr", as the screens show it. */
const kr = (amount: number) => `${amount < 0 ? '−' : ''}${Math.abs(amount).toLocaleString('es-AR')} kr`

/** The first two restaurants of Vesterbro (es.json): the ones a newly bought Vesterbro opens with. */
const VESTERBRO = /Grill Slagterhallen|Bao Kridthus/

/** Saves a run on day 2 with these neighborhoods and money before the page loads (only the first time). */
async function seedRun(page: Page, neighborhoods: Record<string, number>, moneyKr: number) {
  await page.addInitScript(
    ({ restaurants, money }) => {
      if (localStorage.getItem('despacho-free-play')) return
      const run = {
        day: 2,
        seed: 11,
        moneyKr: money,
        neighborhoods: Object.keys(restaurants),
        restaurants,
        fleet: ['bike', 'bike', 'skateboard'],
        xp: [0, 0, 0],
        badDays: 0,
        closed: false,
        history: [{ day: 1, average: 4, profitKr: 300, delivered: 10, cancelled: 0 }],
      }
      localStorage.setItem('despacho-free-play', JSON.stringify({ state: { run, bestDays: 1 }, version: 1 }))
    },
    { restaurants: neighborhoods, money: moneyKr },
  )
}

async function openGarage(page: Page) {
  await openLevels(page)
  await page.getByTestId('free-entry').getByRole('button', { name: 'Continuar (día 2)' }).click()
  const garage = page.getByTestId('free-garage')
  await expect(garage).toBeVisible()
  return garage
}

const area = (page: Page, id: string) => page.locator(`[data-testid="free-neighborhood"][data-neighborhood="${id}"]`)

test('sin plata suficiente el botón de compra está apagado y dice cuánto falta; Vesterbro todavía no es vecino', async ({ page }) => {
  const missing = 500
  await seedRun(page, { norrebro: 3 }, freePlay.neighborhoodBaseKr - missing)
  await openGarage(page)

  await expect(area(page, 'norrebro')).toContainText('Abierto')
  const buy = area(page, 'frederiksberg').getByTestId('free-buy')
  await expect(buy).toBeDisabled()
  await expect(buy).toHaveText(`${kr(freePlay.neighborhoodBaseKr)} · faltan ${kr(missing)}`)
  await expect(area(page, 'vesterbro')).toContainText('necesita un barrio vecino abierto')
  await expect(area(page, 'vesterbro').getByTestId('free-buy')).toHaveCount(0)
  await expect(area(page, 'indre_by')).toContainText('Próximamente')
})

test('comprar Vesterbro en el garage: queda guardado al recargar y al día siguiente llegan pedidos de Vesterbro', async ({ page }) => {
  const price = freePlay.neighborhoodBaseKr + freePlay.neighborhoodStepKr
  const money = price + 400
  await seedRun(page, { norrebro: 3, frederiksberg: 2 }, money)
  await page.clock.install()
  let garage = await openGarage(page)

  await expect(area(page, 'frederiksberg')).toContainText('Abierto')
  await area(page, 'vesterbro').getByRole('button', { name: `Vesterbro: Comprar · ${kr(price)}` }).click()
  await expect(area(page, 'vesterbro')).toContainText('Abierto')
  await expect(garage.getByTestId('free-money')).toHaveText(kr(money - price))
  await expect(garage.getByTestId('free-neighborhoods')).toContainText('Nørrebro, Frederiksberg, Vesterbro')
  const restaurants = 3 + 2 + freePlay.newNeighborhoodRestaurants
  await expect(garage.getByTestId('free-today')).toContainText(`${restaurants} restaurantes`)

  // Recargar: la compra sigue ahí.
  await page.reload()
  await page.getByTestId('level-card').first().waitFor()
  garage = await openGarage(page)
  await expect(area(page, 'vesterbro')).toContainText('Abierto')
  await expect(garage.getByTestId('free-money')).toHaveText(kr(money - price))

  // El día se juega en los tres barrios juntos, y llegan pedidos de los restaurantes de Vesterbro.
  await garage.getByRole('button', { name: 'Salir al día 2' }).click()
  await expect(page.getByTestId('map')).toHaveAttribute('aria-label', new RegExp(`con ${restaurants} restaurantes`))
  await startShift(page)
  await page.getByRole('button', { name: `${fastestSpeed}x`, exact: true }).click()
  const fromVesterbro = page.getByTestId('order-card').filter({ hasText: VESTERBRO })
  const dayMs = (freePlay.dayDurationSec * 1000) / fastestSpeed
  for (let waited = 0; waited < dayMs && (await fromVesterbro.count()) === 0; waited += 1_000) {
    await page.clock.runFor(1_000)
  }
  await expect(fromVesterbro.first()).toBeVisible()
})
