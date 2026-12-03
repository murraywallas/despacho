import { expect, test } from '@playwright/test'
import { openLevels } from './title.ts'
import { startShift } from './shift.ts'

test.describe.configure({ timeout: 90_000 })

const WIND_FROM_SEC = 42

test('el almuerzo de Frederiksberg avisa el viento del oeste, y en el turno una flecha muestra hacia dónde sopla', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('despacho-progress')) {
      const best = { lunch: 5, dinner: 5, friday: 5, vesterbro_lunch: 5, vesterbro_dinner: 5, vesterbro_friday: 5 }
      const state = { best, moneyKr: 100_000, hired: 10, played: 5, guideDone: true }
      localStorage.setItem('despacho-progress', JSON.stringify({ state, version: 0 }))
    }
  })
  await page.clock.install()
  await openLevels(page)
  await page.getByTestId('neighborhood').filter({ hasText: 'Frederiksberg' }).click()
  await page.locator('[data-level="frederiksberg_lunch"]').click()

  const briefing = page.getByTestId('briefing')
  const wind = briefing.getByTestId('briefing-event').filter({ hasText: 'Viento' })
  await expect(wind).toContainText('Viento de 12:07 a 12:43')
  await expect(wind).toContainText('Sopla del oeste')
  await briefing.getByRole('button', { name: 'Empezar turno' }).click()
  await startShift(page)

  await expect(page.getByTestId('shift-time')).toBeVisible()
  await expect(page.getByTestId('wind-arrow')).toHaveCount(0)

  await page.clock.runFor(WIND_FROM_SEC * 1000 + 1000)
  await expect(page.getByTestId('event-notice').filter({ hasText: 'Viento' })).toBeVisible()
  const arrow = page.getByTestId('wind-arrow')
  await expect(arrow).toBeVisible()
  await expect(arrow).toHaveAttribute('aria-label', /Viento del oeste/)
})
