export interface RandomSource {
  /** Uniform integer in [0, maxExclusive). */
  nextInt(maxExclusive: number): number
}

export class InsufficientParticipantsError extends Error {
  constructor() {
    super('At least three accepted participants are required to draw names.')
    this.name = 'InsufficientParticipantsError'
  }
}

/** Cryptographically secure uniform integers using rejection sampling. */
export const createCryptoRandom = (): RandomSource => ({
  nextInt(maxExclusive: number): number {
    if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
      throw new RangeError('maxExclusive must be a positive integer')
    }

    const range = 0x1_0000_0000
    const limit = Math.floor(range / maxExclusive) * maxExclusive
    const buffer = new Uint32Array(1)

    for (;;) {
      crypto.getRandomValues(buffer)
      const value = buffer[0] ?? 0
      if (value < limit) return value % maxExclusive
    }
  },
})

/**
 * Deterministic PRNG for tests only. Not for production draws.
 */
export const createSeededRandom = (seed: number): RandomSource => {
  let state = seed >>> 0
  return {
    nextInt(maxExclusive: number): number {
      if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
        throw new RangeError('maxExclusive must be a positive integer')
      }
      state = (state + 0x6d2b79f5) >>> 0
      let value = state
      value = Math.imul(value ^ (value >>> 15), value | 1)
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
      return ((((value ^ (value >>> 14)) >>> 0) / 0x1_0000_0000) * maxExclusive) | 0
    },
  }
}

export interface DrawnPair<T> {
  giver: T
  receiver: T
}

/**
 * Sattolo's algorithm produces a uniformly random single cycle over the
 * participant indexes. Interpreting that cycle as "give to the next person in
 * the cycle" yields a derangement: every participant gives exactly once,
 * receives exactly once, and never draws themselves.
 */
export const drawAssignments = <T>(
  items: readonly T[],
  random: RandomSource,
): Array<DrawnPair<T>> => {
  if (items.length < 3) throw new InsufficientParticipantsError()
  if (new Set(items).size !== items.length) throw new Error('Participants must be unique.')

  const positions = items.map((_, index) => index)
  for (let index = positions.length - 1; index > 0; index -= 1) {
    const swapWith = random.nextInt(index)
    const current = positions[index]
    positions[index] = positions[swapWith] as number
    positions[swapWith] = current as number
  }

  // `positions` is one cyclic order: each participant gives to the next
  // participant in that same cycle, so separate sub-groups cannot form.
  return positions.map((giverIndex, position) => ({
    giver: items[giverIndex] as T,
    receiver: items[positions[(position + 1) % positions.length] as number] as T,
  }))
}
