import { t } from '../i18n'
import { VEHICLE_TEXT } from './VehicleIcon'

/** "Bici"; the id itself when es.json has no name for it. */
export function vehicleName(vehicle: string): string {
  const key = VEHICLE_TEXT[vehicle]
  return key ? t(key) : vehicle
}
