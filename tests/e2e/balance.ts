import { readFileSync } from 'node:fs'

/** The numbers from data/balance.json the browser tests need, so they follow the balance sheet. */
interface BalanceData {
  prototype: {
    orders: { spawnIntervalSec: number; deadlineSec: number; cancelAfterSec: number; urgentBelowSec: number }
    kitchen: { cookSec: number }
    shift: { durationSec: number; startHour: number }
    riders: { fleet: string }
    tools: { reassignPenaltySec: number; callsPerShift: number; callExtendSec: number }
  }
  levels: Record<
    string,
    {
      startHour: number
      durationSec: number
      fleet: string[]
      spawnIntervalSec: number
      deadlineSec: number
    }
  >
  vehicles: Record<string, { speedKmh: number; costPerShiftKr: number }>
  economy: { startingKr: number; hireRiderKr: number }
  freePlay: {
    startingKr: number
    startRestaurants: number
    dayDurationSec: number
    startSpawnIntervalSec: number
    neighborhoodBaseKr: number
    neighborhoodStepKr: number
    newNeighborhoodRestaurants: number
  }
  clock: { gameSecondsPerRealSecond: number; speeds: string }
}

const data = JSON.parse(readFileSync(new URL('../../data/balance.json', import.meta.url), 'utf8')) as BalanceData

/** The level the browser tests play: the first one, opened straight from the address. */
export const LEVEL = 'lunch'
export const SHIFT_URL = '/?level=' + LEVEL

const level = data.levels[LEVEL]
/** The rules of that level: the prototype's (Reglas tab), with the level's numbers on top (Niveles tab). */
export const prototype = {
  ...data.prototype,
  shift: { startHour: level.startHour, durationSec: level.durationSec },
  riders: { fleet: level.fleet.join(', ') },
  orders: { ...data.prototype.orders, spawnIntervalSec: level.spawnIntervalSec, deadlineSec: level.deadlineSec },
}

/** The game clock when the shift starts and when it ends: "18:00", "19:40". */
function clockAt(seconds: number): string {
  const minutes = prototype.shift.startHour * 60 + Math.floor((seconds * data.clock.gameSecondsPerRealSecond) / 60)
  return `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
export const shiftStartsAt = clockAt(0)
export const shiftEndsAt = clockAt(prototype.shift.durationSec)

/** The clock speeds of the Reglas tab, as the speed buttons show them (always with 1x). */
export const clockSpeeds = [
  ...new Set([1, ...data.clock.speeds.split(',').map((speed) => Number(speed.trim()))]),
].sort((a, b) => a - b)
/** The fastest of them: the tests that play a whole shift use it, so the fake clock simulates fewer frames. */
export const fastestSpeed = clockSpeeds[clockSpeeds.length - 1]

/** Real seconds the game clock needs to move one minute. */
export const gameMinuteMs = (60 / data.clock.gameSecondsPerRealSecond) * 1000

// The longest bike ride inside the Nørrebro area is about 5 km of streets.
const LONGEST_RIDE_M = 5000
// The slowest vehicle of the fleet sets the longest ride.
const slowestKmh = Math.min(...prototype.riders.fleet.split(',').map((vehicle) => data.vehicles[vehicle.trim()].speedKmh))
const metersPerSec = ((slowestKmh * 1000) / 3600) * data.clock.gameSecondsPerRealSecond
/** Milliseconds of play of the longest ride in the area. */
export const longestRideMs = (LONGEST_RIDE_M / metersPerSec) * 1000

/** Money the player starts with, and what the level's fleet costs per shift. */
export const startingKr = data.economy.startingKr
export const fleetCostKr = level.fleet.reduce((sum, vehicle) => sum + data.vehicles[vehicle].costPerShiftKr, 0)
/** What a vehicle costs per shift (Vehículos tab). */
export const vehicleCostKr = (vehicle: string) => data.vehicles[vehicle].costPerShiftKr

/** Free play (Libre tab): what day 1 starts with and how long a day lasts. */
export const freePlay = data.freePlay
