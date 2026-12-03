import { expect, test, type Page } from '@playwright/test'
import { openLevels } from './title.ts'
import { fastestSpeed, prototype, shiftStartsAt } from './balance.ts'
import { startShift } from './shift.ts'

test.describe.configure({ timeout: 90_000 }) // Algunos juegan un turno entero con el reloj falso.

/** Plays the current shift to the end without dispatching anything (every order gets cancelled). */
async function runShiftToEnd(page: Page) {
  await page.getByRole('button', { name: `${fastestSpeed}x`, exact: true }).click()
  await page.clock.runFor((prototype.shift.durationSec * 1000) / fastestSpeed + 2000)
  await expect(page.getByTestId('results')).toBeVisible()
}

/**
 * Progress saved by an earlier game: the best stars of each level, with money and riders enough for any suggested
 * fleet (the garage has its own tests).
 */
async function withProgress(page: Page, best: Record<string, number>) {
  await page.addInitScript((saved) => {
    if (!localStorage.getItem('despacho-progress')) {
      const state = { best: saved, moneyKr: 100_000, hired: 10 }
      localStorage.setItem('despacho-progress', JSON.stringify({ state, version: 0 }))
    }
  }, best)
}

test('la pantalla de inicio muestra los 3 turnos; el briefing cuenta la flota y arranca el almuerzo', async ({ page }) => {
  await openLevels(page)
  const cards = page.getByTestId('level-card')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(0)).toContainText('Almuerzo')
  await expect(cards.nth(0)).toBeEnabled()
  await expect(cards.nth(1)).toBeDisabled()
  await expect(cards.nth(1)).toContainText('Se abre con 4,0 estrellas en Almuerzo')
  await expect(cards.nth(2)).toBeDisabled()

  await cards.nth(0).click()
  const briefing = page.getByTestId('briefing')
  await expect(briefing.getByRole('heading', { name: 'Almuerzo' })).toBeVisible()
  await expect(briefing.getByTestId('briefing-fleet').getByRole('listitem')).toHaveCount(3)
  await expect(briefing.getByTestId('briefing-orders')).toHaveText(/^Unos \d+$/)

  // "Empezar turno" tiene el foco: Enter arranca.
  await expect(briefing.getByRole('button', { name: 'Empezar turno' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('level-name')).toHaveText('Almuerzo')
  await expect(page.getByTestId('shift-time')).toHaveText(shiftStartsAt)
  await expect(page.getByLabel('3 de 3 repartidores libres')).toBeVisible()
})

test('el resultado de un turno queda guardado al recargar la página', async ({ page }) => {
  await page.clock.install()
  await openLevels(page)
  await page.getByTestId('level-card').first().click()
  await page.getByRole('button', { name: 'Empezar turno' }).click()
  await startShift(page)
  await runShiftToEnd(page)

  // Perdido (1 estrella): no abre la cena, pero queda como mejor resultado del almuerzo.
  await expect(page.getByRole('button', { name: 'Siguiente nivel' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Turnos' }).click()
  await expect(page.getByTestId('level-card').first()).toContainText('Tu mejor: 1,0 estrellas')

  await page.reload()
  await expect(page.getByTestId('level-card').first()).toContainText('Tu mejor: 1,0 estrellas')
  await expect(page.getByTestId('level-card').nth(1)).toBeDisabled()
})

test('con 4 estrellas en el almuerzo se abre la cena, y los resultados ofrecen "Siguiente nivel"', async ({ page }) => {
  await withProgress(page, { lunch: 4.4 })
  await page.clock.install()
  await openLevels(page)
  const cards = page.getByTestId('level-card')
  await expect(cards.nth(1)).toBeEnabled()
  await expect(cards.nth(2)).toBeDisabled()

  await cards.nth(0).click()
  await page.getByRole('button', { name: 'Empezar turno' }).click()
  await startShift(page)
  await runShiftToEnd(page)

  // Un turno peor no borra el mejor: la cena sigue abierta.
  await page.getByRole('button', { name: 'Siguiente nivel' }).click()
  const briefing = page.getByTestId('briefing')
  await expect(briefing.getByRole('heading', { name: 'Cena' })).toBeVisible()
  await expect(briefing.getByTestId('briefing-fleet').getByRole('listitem')).toHaveCount(4)
  await briefing.getByRole('button', { name: 'Empezar turno' }).click()
  await startShift(page)
  await expect(page.getByTestId('level-name')).toHaveText('Cena')
  await expect(page.getByLabel('4 de 4 repartidores libres')).toBeVisible()
})

test('un nivel bloqueado no se abre desde la dirección', async ({ page }) => {
  await page.goto('/?level=friday')
  await expect(page.getByTestId('level-card')).toHaveCount(3)
})

test('el mapa de barrios muestra Vesterbro bloqueado hasta tener 4 estrellas de promedio en Nørrebro', async ({ page }) => {
  await withProgress(page, { lunch: 5, dinner: 5 })
  await openLevels(page)
  const areas = page.getByTestId('neighborhood')
  await expect(areas).toHaveCount(3)
  await expect(areas.nth(0)).toContainText('Nørrebro')
  await expect(areas.nth(0)).toHaveAttribute('aria-pressed', 'true')
  // 5, 5 y el viernes sin jugar: un promedio de 3,3.
  await expect(areas.nth(0)).toContainText('3,3 de promedio')
  await expect(areas.nth(1)).toContainText('Bloqueado')
  await areas.nth(1).click()
  await expect(page.getByRole('heading', { name: 'Vesterbro' })).toBeVisible()
  await expect(page.getByTestId('neighborhood-status')).toContainText('Un turno sin jugar cuenta como cero')
  await expect(page.getByTestId('level-card').first()).toBeDisabled()
  await expect(page.getByTestId('level-card').first()).toContainText('Se abre con 4,0 de promedio en Nørrebro')
})

test('con Nørrebro ganado se abre Vesterbro; se elige con el teclado y el progreso sobrevive a recargar', async ({ page }) => {
  await withProgress(page, { lunch: 5, dinner: 4, friday: 3 })
  await openLevels(page)
  const vesterbro = page.getByRole('button', { name: /^Vesterbro: / })
  await expect(vesterbro).toContainText('Sin jugar')

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Vesterbro' })).toBeVisible()
  // Con el teclado: foco en Nørrebro, Enter lo elige.
  await page.getByRole('button', { name: /^Nørrebro: 4,0 de promedio/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Nørrebro' })).toBeVisible()
  await expect(page.getByTestId('level-card').nth(2)).toContainText('Tu mejor: 3,0 estrellas')
  // El foco pasa al primer turno del barrio; volviendo atrás (pasando el idioma) están los otros barrios.
  await expect(page.getByTestId('level-card').first()).toBeFocused()
  for (let step = 0; step < 6 && !(await vesterbro.evaluate((element) => element === document.activeElement)); step++) {
    await page.keyboard.press('Shift+Tab')
  }
  await expect(vesterbro).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Vesterbro' })).toBeVisible()
  await expect(page.getByTestId('level-card').first()).toBeEnabled()
  await expect(page.getByTestId('level-card').nth(1)).toBeDisabled()
})

test('con Vesterbro abierto, la pantalla de inicio arranca ahí: Kødbyen en el briefing y restaurantes con nombre propio', async ({ page }) => {
  await withProgress(page, { lunch: 4.5, dinner: 4.2, friday: 4.0 })
  await openLevels(page)
  await expect(page.getByRole('heading', { name: 'Vesterbro' })).toBeVisible()
  const cards = page.getByTestId('level-card')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(0)).toBeEnabled()
  await expect(cards.nth(1)).toBeDisabled()

  await cards.nth(0).click()
  const briefing = page.getByTestId('briefing')
  await expect(briefing).toContainText('Vesterbro')
  await expect(briefing.getByTestId('briefing-zone')).toContainText('3 de los 4 restaurantes están juntos en Kødbyen')
  await expect(briefing.getByTestId('briefing-fleet')).toContainText('Rollers')
  await briefing.getByRole('button', { name: 'Empezar turno' }).click()
  await startShift(page)
  await expect(page.getByLabel('4 de 4 repartidores libres')).toBeVisible()
  await expect(page.getByLabel(/^Mapa de Vesterbro/)).toBeAttached()
  await expect(page.getByRole('button', { name: /^A · Grill Slagterhallen/ })).toBeAttached()
})

test('ganando el viernes de Vesterbro se abre Frederiksberg: clientes lejos y la moto en la flota', async ({ page }) => {
  await withProgress(page, { lunch: 5, dinner: 5, friday: 5, vesterbro_lunch: 5, vesterbro_dinner: 5, vesterbro_friday: 4.1 })
  await openLevels(page)
  await expect(page.getByTestId('neighborhood')).toHaveCount(3)
  await expect(page.getByRole('heading', { name: 'Frederiksberg' })).toBeVisible()
  await page.getByTestId('level-card').first().click()
  const briefing = page.getByTestId('briefing')
  await expect(briefing.getByTestId('briefing-far')).toContainText('a 1,1 km o más del restaurante')
  await expect(briefing.getByTestId('briefing-fleet')).toContainText('Moto')
  await briefing.getByRole('button', { name: 'Empezar turno' }).click()
  await startShift(page)
  await expect(page.getByLabel('5 de 5 repartidores libres')).toBeVisible()
  await expect(page.getByLabel(/^Mapa de Frederiksberg/)).toBeAttached()
})
