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

/**
 * Rejects a mapping that is not a single cycle over exactly `items`: every
 * participant gives once, receives once, and nobody gives to themselves.
 */
export const assertSingleCycle = <T>(pairs: readonly DrawnPair<T>[], items: readonly T[]): void => {
  if (items.length < 2) throw new Error('A cycle needs at least two participants.')
  if (pairs.length !== items.length) throw new Error('Every participant must give exactly once.')

  const known = new Set(items)
  if (known.size !== items.length) throw new Error('Participants must be unique.')

  const receiverByGiver = new Map<T, T>()
  const giversSeen = new Set<T>()
  for (const pair of pairs) {
    if (!known.has(pair.giver) || !known.has(pair.receiver)) {
      throw new Error('An assignment references an unknown participant.')
    }
    if (pair.giver === pair.receiver) throw new Error('Nobody may draw themselves.')
    if (giversSeen.has(pair.giver)) throw new Error('A participant gives more than once.')
    giversSeen.add(pair.giver)
    receiverByGiver.set(pair.giver, pair.receiver)
  }
  if (new Set(receiverByGiver.values()).size !== items.length) {
    throw new Error('A participant receives more than once.')
  }

  // Walking from the first participant must visit every participant exactly
  // once before returning to the start, which proves one cycle rather than
  // several sub-groups (a shorter sub-cycle would repeat too early).
  const start = items[0] as T
  const visited = new Set<T>()
  let current = start
  for (let step = 0; step < items.length; step += 1) {
    if (visited.has(current)) throw new Error('Assignments must form one single cycle.')
    visited.add(current)
    current = receiverByGiver.get(current) as T
  }
  if (current !== start) throw new Error('Assignments must form one single cycle.')
}

/**
 * True when `pairs` is exactly one single cycle over `items`: every item gives
 * once, receives once, nobody gives to themselves, and no pair references
 * someone outside the list.
 */
export const isValidSingleCycle = <T>(
  pairs: readonly DrawnPair<T>[],
  items: readonly T[],
): boolean => {
  try {
    assertSingleCycle(pairs, items)
    return true
  } catch {
    return false
  }
}

/**
 * True when at least one participant in `items` is not part of the existing
 * assignment pairs (for example, someone joined after the draw).
 */
export const hasParticipantOutsideDraw = <T>(
  pairs: readonly DrawnPair<T>[],
  items: readonly T[],
): boolean => {
  const drawn = new Set<T>()
  for (const pair of pairs) {
    drawn.add(pair.giver)
    drawn.add(pair.receiver)
  }
  return items.some((item) => !drawn.has(item))
}

/**
 * Repairs an existing single-cycle exchange after participants left: each
 * survivor gives to the next survivor in the original cycle, skipping every
 * removed participant. The result stays one cycle over all survivors.
 *
 * Example: 1→2→3→4→5→6→7→1 removing 2 and 5 gives 1→3→4→6→7→1.
 */
export const repairCycle = <T>(
  pairs: readonly DrawnPair<T>[],
  removed: readonly T[],
): Array<DrawnPair<T>> => {
  const participants = pairs.map((pair) => pair.giver)
  assertSingleCycle(pairs, participants)

  const removedSet = new Set(removed)
  for (const participant of removedSet) {
    if (!participants.includes(participant)) {
      throw new Error('A removed participant is not part of the draw.')
    }
  }

  const survivors = participants.filter((participant) => !removedSet.has(participant))
  if (survivors.length < 2) throw new Error('A cycle needs at least two survivors.')

  const receiverByGiver = new Map(pairs.map((pair) => [pair.giver, pair.receiver]))
  const repaired = survivors.map((giver) => {
    let receiver = receiverByGiver.get(giver) as T
    while (removedSet.has(receiver)) receiver = receiverByGiver.get(receiver) as T
    return { giver, receiver }
  })

  assertSingleCycle(repaired, survivors)
  return repaired
}
