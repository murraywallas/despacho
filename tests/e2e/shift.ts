import type { Page } from '@playwright/test'
import { SHIFT_URL } from './balance.ts'

/** Before the clock starts the player places the riders; "Comenzar turno" starts the shift. */
export async function startShift(page: Page): Promise<void> {
  await page.getByTestId('placement').getByRole('button', { name: /^(Comenzar turno|Start dispatching)$/ }).click()
}

/** Opens a level straight from its link (the test level by default) and starts the shift with the riders as they are. */
export async function openShift(page: Page, url = SHIFT_URL): Promise<void> {
  await page.goto(url)
  await startShift(page)
}
