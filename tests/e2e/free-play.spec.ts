import { expect, test, type Page } from '@playwright/test'
import { fastestSpeed, freePlay } from './balance.ts'
import { startShift } from './shift.ts'
import { openLevels } from './title.ts'

// Dos días enteros de modo libre con el reloj falso de Playwright, a la velocidad más alta: se simulan cuadro por cuadro.
test.describe.configure({ timeout: 300_000 })

/** "1.296 kr", as the screens show it. */
const kr = (amount: number) => `${amount < 0 ? '−' : ''}${Math.abs(amount).toLocaleString('es-AR')} kr`

/** Plays the day already on screen to its end, at the fastest speed, and returns the results. */
async function playDay(page: Page) {
  await startShift(page)
  await page.getByRole('button', { name: `${fastestSpeed}x`, exact: true }).click()
  const dayMs = (freePlay.dayDurationSec * 1000) / fastestSpeed
  await page.clock.runFor(dayMs + 2_000)
  const results = page.getByTestId('results')
  await expect(results).toBeVisible()
  return results
}

/** "Hoy: 3 restaurantes abiertos y un pedido cada 24 s." → [3, 24]. */
async function todayOf(page: Page): Promise<[number, number]> {
  const text = (await page.getByTestId('free-today').textContent()) ?? ''
  const [, restaurants, interval] = /(\d+) restaurantes.*cada (\d+) s/.exec(text) ?? []
  return [Number(restaurants), Number(interval)]
}

test('modo libre: dos días seguidos pasando por el garage; recargar sigue en el mismo día y los niveles no cambian', async ({ page }) => {
  await page.clock.install()
  await openLevels(page)
  const levelsSave = await page.evaluate(() => localStorage.getItem('despacho-progress'))

  await page.getByTestId('free-entry').getByRole('button', { name: 'Jugar el modo libre' }).click()
  const garage = page.getByTestId('free-garage')
  await expect(garage.getByRole('heading', { name: 'Día 1' })).toBeVisible()
  await expect(garage.getByTestId('free-money')).toHaveText(kr(freePlay.startingKr))
  const day1 = await todayOf(page)
  expect(day1).toEqual([freePlay.startRestaurants, freePlay.startSpawnIntervalSec])

  await garage.getByRole('button', { name: 'Salir al día 1' }).click()
  await expect(page.getByTestId('free-day')).toHaveText('Día 1')
  const results = await playDay(page)
  // Nadie despachó: todo se canceló. El día igual se cierra y se pasa al garage del día 2.
  await expect(results.getByTestId('results-rating')).toHaveText('1,0')
  await expect(results.getByRole('button', { name: 'Ir al garage (día 2)' })).toBeFocused()

  // Recargar entre días: el botón ofrece seguir en el día 2, con la misma plata.
  const money = await page.evaluate(() => JSON.parse(localStorage.getItem('despacho-free-play') ?? '{}').state.run.moneyKr as number)
  await page.reload()
  await page.getByTestId('level-card').first().waitFor()
  const entry = page.getByTestId('free-entry')
  await expect(entry.getByRole('button', { name: 'Partida nueva' })).toBeVisible()
  await entry.getByRole('button', { name: 'Continuar (día 2)' }).click()
  await expect(garage.getByRole('heading', { name: 'Día 2' })).toBeVisible()
  await expect(garage.getByTestId('free-money')).toHaveText(kr(money))
  await expect(garage.getByTestId('free-yesterday')).toContainText('Día 1: 1,0 ★')
  await expect(garage.getByTestId('free-bad-days')).toContainText('Días malos seguidos: 1')

  // El día 2 tiene más restaurantes y pedidos más seguidos.
  const day2 = await todayOf(page)
  expect(day2[0]).toBeGreaterThan(day1[0])
  expect(day2[1]).toBeLessThan(day1[1])

  // Se contrata un repartidor y sale con los demás.
  await garage.getByTestId('free-hire').click()
  await expect(garage.getByTestId('free-riders')).toContainText('4 de')
  await garage.getByRole('button', { name: 'Salir al día 2' }).click()
  await expect(page.getByTestId('free-day')).toHaveText('Día 2')
  await expect(page.getByTestId('map').getByRole('button', { name: /^Repartidor 4 · / })).toBeVisible()
  await expect(page.getByTestId('map')).toHaveAttribute('aria-label', new RegExp(`con ${day2[0]} restaurantes, 4 repartidores`))
  const second = await playDay(page)
  await second.getByRole('button', { name: 'Ir al garage (día 3)' }).click()
  await expect(garage.getByRole('heading', { name: 'Día 3' })).toBeVisible()

  // El progreso de los niveles no se tocó.
  expect(await page.evaluate(() => localStorage.getItem('despacho-progress'))).toBe(levelsSave)
})

test('partida nueva sobre una que sigue pregunta antes, y empezar de cero en los niveles no la borra', async ({ page }) => {
  await openLevels(page)
  await page.getByTestId('free-entry').getByRole('button', { name: 'Jugar el modo libre' }).click()
  await page.getByTestId('free-garage').getByRole('button', { name: 'Volver al inicio' }).click()

  // Empezar de cero borra los niveles, no el modo libre.
  await page.getByTestId('restart-open').click()
  await page.getByTestId('restart-confirm').getByRole('button', { name: 'Sí, borrar todo' }).click()
  const entry = page.getByTestId('free-entry')
  await expect(entry.getByRole('button', { name: 'Continuar (día 1)' })).toBeVisible()

  await entry.getByRole('button', { name: 'Partida nueva' }).click()
  const confirm = entry.getByTestId('free-new-confirm')
  await expect(confirm).toContainText('Se pierde la que va por el día 1')
  await confirm.getByRole('button', { name: 'Seguir con esta' }).click()
  await expect(entry.getByRole('button', { name: 'Continuar (día 1)' })).toBeVisible()
  await entry.getByRole('button', { name: 'Partida nueva' }).click()
  await entry.getByRole('button', { name: 'Sí, empezar de nuevo' }).click()
  await expect(page.getByTestId('free-garage').getByRole('heading', { name: 'Día 1' })).toBeVisible()
})

test('días malos seguidos cierran la central: aviso en el resumen, pantalla de cierre con el récord y solo "Partida nueva"', async ({ page }) => {
  // Una partida en el día 2 que ya tuvo un día malo: dos días más sin despachar la cierran.
  await page.addInitScript(() => {
    if (localStorage.getItem('despacho-free-play')) return
    const run = {
      day: 2,
      seed: 7,
      moneyKr: 900,
      neighborhoods: ['norrebro'],
      restaurants: { norrebro: 4 },
      fleet: ['bike', 'bike', 'skateboard'],
      xp: [0, 0, 0],
      badDays: 1,
      closed: false,
      history: [{ day: 1, average: 2, profitKr: 200, delivered: 2, cancelled: 9 }],
    }
    localStorage.setItem('despacho-free-play', JSON.stringify({ state: { run, bestDays: 1 }, version: 1 }))
  })
  await page.clock.install()
  await openLevels(page)
  const entry = page.getByTestId('free-entry')
  await expect(entry.getByTestId('free-record')).toHaveText('Récord · días aguantados: 1')
  await entry.getByRole('button', { name: 'Continuar (día 2)' }).click()
  const garage = page.getByTestId('free-garage')
  await expect(garage.getByTestId('free-bad-days')).toContainText('Días malos seguidos: 1 de 3')
  await garage.getByRole('button', { name: 'Salir al día 2' }).click()

  // Día 2 sin despachar: malo. El resumen dice cuántos más aguanta la central.
  const day2 = await playDay(page)
  await expect(day2.getByTestId('free-results-status')).toContainText('Días malos que la central aguanta todavía: 1')
  await day2.getByRole('button', { name: 'Ir al garage (día 3)' }).click()
  await garage.getByRole('button', { name: 'Salir al día 3' }).click()

  // Día 3, también malo: la central cierra.
  const day3 = await playDay(page)
  await expect(day3.getByTestId('free-results-status')).toContainText('la central cerró')
  await expect(day3.getByRole('button', { name: /Ir al garage/ })).toHaveCount(0)
  await day3.getByRole('button', { name: 'Ver el cierre' }).click()

  const over = page.getByTestId('free-over')
  await expect(over.getByRole('heading', { name: 'La central cerró' })).toBeVisible()
  await expect(over.getByTestId('free-over-days').locator('dd')).toHaveText('3')
  await expect(over.getByTestId('free-over-delivered').locator('dd')).toHaveText('2')
  await expect(over.getByTestId('free-over-neighborhoods').locator('dd')).toHaveText('1')
  await expect(over.getByTestId('free-over-record')).toHaveText('¡Tu mejor partida! Récord · días aguantados: 3')
  await expect(over.getByRole('button', { name: 'Partida nueva' })).toBeFocused()
  await over.getByRole('button', { name: 'Volver al inicio' }).click()

  // Después del cierre ya no hay "Continuar": solo una partida nueva, y el récord quedó guardado.
  await expect(entry.getByRole('button', { name: /Continuar/ })).toHaveCount(0)
  await expect(entry.getByRole('button', { name: 'Partida nueva' })).toBeVisible()
  await expect(entry.getByTestId('free-record')).toHaveText('Récord · días aguantados: 3')
  await page.reload()
  await expect(entry.getByTestId('free-record')).toHaveText('Récord · días aguantados: 3')
  await expect(entry.getByRole('button', { name: /Continuar/ })).toHaveCount(0)
})
