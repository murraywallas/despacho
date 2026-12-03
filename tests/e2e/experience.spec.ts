import { expect, test } from '@playwright/test'
import { openLevels } from './title.ts'
import { readFileSync } from 'node:fs'
import { startShift } from './shift.ts'

const balance = JSON.parse(readFileSync(new URL('../../data/balance.json', import.meta.url), 'utf8')) as {
  riders: { xpPerLevel: number; trainingKr: number; speedBonusPerLevelPct: number; salaryPerLevelKr: number }
}
const { xpPerLevel, trainingKr, speedBonusPerLevelPct, salaryPerLevelKr } = balance.riders
const kr = (amount: number) => `${Math.abs(amount).toLocaleString('es-AR')} kr`
const MONEY = 1000

test('el garage muestra el nivel de cada repartidor, un curso lo sube y en el turno se ve su nivel', async ({ page }) => {
  await page.addInitScript(
    ({ xp, money }) => {
      if (!localStorage.getItem('despacho-progress')) {
        const state = { best: {}, played: 3, guideDone: true, moneyKr: money, hired: 3, fleets: {}, xp }
        localStorage.setItem('despacho-progress', JSON.stringify({ state, version: 2 }))
      }
    },
    { xp: [xpPerLevel * 2, 0, 0], money: MONEY },
  )
  await openLevels(page)
  await page.locator('[data-level="lunch"]').click()
  await page.getByTestId('briefing').getByRole('button', { name: 'Garage' }).click()

  const garage = page.getByTestId('garage')
  const levels = garage.getByTestId('rider-level')
  await expect(levels.nth(0)).toContainText('Nivel 2')
  await expect(levels.nth(0)).toContainText(`+${Math.round(2 * speedBonusPerLevelPct * 100)} %`)
  await expect(levels.nth(1)).toHaveText('Nivel 0')
  // El de nivel 2 cobra sueldo; los de nivel 0, no.
  const salaries = garage.getByTestId('rider-salary')
  await expect(salaries).toHaveCount(1)
  await expect(salaries.first()).toHaveText(`sueldo ${kr(2 * salaryPerLevelKr)}`)
  const next = garage.getByTestId('rider-next-level')
  await expect(next.nth(1)).toHaveText(`${xpPerLevel} entregas para el nivel 1`)

  // Curso para el repartidor 2: sube un nivel y se paga.
  await garage.getByRole('button', { name: /^Pagar un curso a Repartidor 2/ }).click()
  await expect(levels.nth(1)).toContainText('Nivel 1')
  await expect(next.nth(1)).toHaveText(`${xpPerLevel} entregas para el nivel 2`)
  // Con el curso, el repartidor 2 también cobra.
  await expect(salaries).toHaveCount(2)
  await expect(garage.getByTestId('garage-money')).toHaveText(kr(MONEY - trainingKr))

  // Queda guardado.
  await page.reload()
  await page.locator('[data-level="lunch"]').click()
  await page.getByTestId('briefing').getByRole('button', { name: 'Garage' }).click()
  await expect(garage.getByTestId('rider-level').nth(1)).toContainText('Nivel 1')
  await garage.getByRole('button', { name: 'Listo, volver al briefing' }).click()

  await page.getByRole('button', { name: 'Empezar turno' }).click()

  await startShift(page)
  const riders = page.getByRole('complementary', { name: /Repartidores/ })
  await expect(riders.locator('[data-rider-number="1"]')).toContainText('Nv 2')
  await expect(riders.locator('[data-rider-number="2"]')).toContainText('Nv 1')
  await expect(riders.locator('[data-rider-number="3"]')).not.toContainText('Nv')
})
