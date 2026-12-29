import { describe, expect, it } from 'vitest'

import {
  assertSingleCycle,
  createCryptoRandom,
  createSeededRandom,
  drawAssignments,
  hasParticipantOutsideDraw,
  InsufficientParticipantsError,
  isValidSingleCycle,
  repairCycle,
} from '../../worker/domain/draw'

/** Builds the cyclic pairs n→n+1 for an ordered list, closing the last to the first. */
const cycleOf = <T>(items: readonly T[]): Array<{ giver: T; receiver: T }> =>
  items.map((giver, index) => ({
    giver,
    receiver: items[(index + 1) % items.length] as T,
  }))

describe('drawAssignments', () => {
  it('requires at least three participants', () => {
    expect(() => drawAssignments(['a', 'b'], createSeededRandom(1))).toThrow(
      InsufficientParticipantsError,
    )
  })

  it('rejects duplicate participants', () => {
    expect(() => drawAssignments(['a', 'a', 'b'], createSeededRandom(1))).toThrow(/unique/i)
  })

  it('produces a derangement: everyone gives and receives exactly once', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const people = ['ana', 'bruno', 'carla', 'diego', 'elisa', 'felipe']
      const pairs = drawAssignments(people, createSeededRandom(seed))

      expect(pairs).toHaveLength(people.length)
      expect(new Set(pairs.map((pair) => pair.giver)).size).toBe(people.length)
      expect(new Set(pairs.map((pair) => pair.receiver)).size).toBe(people.length)

      for (const pair of pairs) {
        expect(pair.giver).not.toBe(pair.receiver)
      }
    }
  })

  it('produces a single cycle so no smaller sub-groups form', () => {
    const people = ['a', 'b', 'c', 'd', 'e']
    const pairs = drawAssignments(people, createSeededRandom(42))
    const receiverOf = new Map(pairs.map((pair) => [pair.giver, pair.receiver]))

    const visited = new Set<string>()
    let current = people[0] as string
    for (let step = 0; step < people.length; step += 1) {
      expect(visited.has(current)).toBe(false)
      visited.add(current)
      current = receiverOf.get(current) as string
    }

    expect(current).toBe(people[0])
    expect(visited.size).toBe(people.length)
  })

  it('always produces exactly one cycle across sizes and seeded random sources', () => {
    for (const size of [3, 4, 5, 6, 8, 12, 20]) {
      const people = Array.from({ length: size }, (_, index) => `person-${index}`)
      for (let seed = 1; seed <= 150; seed += 1) {
        const pairs = drawAssignments(people, createSeededRandom(seed))
        const receiverOf = new Map(pairs.map((pair) => [pair.giver, pair.receiver]))
        const visited = new Set<string>()
        let current = people[0] as string

        for (let step = 0; step < people.length; step += 1) {
          expect(visited.has(current)).toBe(false)
          visited.add(current)
          current = receiverOf.get(current) as string
        }

        expect(current).toBe(people[0])
        expect(visited.size).toBe(people.length)
      }
    }
  })

  it('is deterministic for a seeded source', () => {
    const first = drawAssignments(['a', 'b', 'c', 'd'], createSeededRandom(7))
    const second = drawAssignments(['a', 'b', 'c', 'd'], createSeededRandom(7))
    expect(first).toEqual(second)
  })

  it('works with the cryptographic random source', () => {
    const pairs = drawAssignments(['a', 'b', 'c', 'd', 'e'], createCryptoRandom())
    for (const pair of pairs) expect(pair.giver).not.toBe(pair.receiver)
  })

  it('validates the random range', () => {
    const random = createSeededRandom(1)
    expect(() => random.nextInt(0)).toThrow(RangeError)
    expect(() => random.nextInt(1.5)).toThrow(RangeError)
  })
})

describe('repairCycle', () => {
  it('skips removed participants and keeps every survivor in the original order', () => {
    const people = ['1', '2', '3', '4', '5', '6', '7']
    const repaired = repairCycle(cycleOf(people), ['2', '5'])

    expect(repaired).toEqual([
      { giver: '1', receiver: '3' },
      { giver: '3', receiver: '4' },
      { giver: '4', receiver: '6' },
      { giver: '6', receiver: '7' },
      { giver: '7', receiver: '1' },
    ])
  })

  it('handles adjacent removals and wraparound removals', () => {
    const people = ['a', 'b', 'c', 'd', 'e', 'f']
    expect(repairCycle(cycleOf(people), ['b', 'c'])).toEqual([
      { giver: 'a', receiver: 'd' },
      { giver: 'd', receiver: 'e' },
      { giver: 'e', receiver: 'f' },
      { giver: 'f', receiver: 'a' },
    ])

    // Removing the last and first nodes closes over the boundary.
    expect(repairCycle(cycleOf(people), ['f', 'a'])).toEqual([
      { giver: 'b', receiver: 'c' },
      { giver: 'c', receiver: 'd' },
      { giver: 'd', receiver: 'e' },
      { giver: 'e', receiver: 'b' },
    ])
  })

  it('stays a single cycle for every removal subset of a seven-person draw', () => {
    const people = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']
    const pairs = cycleOf(people)

    for (let mask = 1; mask < 1 << people.length; mask += 1) {
      const removed = people.filter((_, index) => (mask & (1 << index)) !== 0)
      const survivors = people.filter((person) => !removed.includes(person))
      if (survivors.length < 2) continue

      const repaired = repairCycle(pairs, removed)
      expect(() => assertSingleCycle(repaired, survivors)).not.toThrow()
      expect(repaired).toHaveLength(survivors.length)
    }
  })

  it('rejects an unknown removed participant and a non-cycle input', () => {
    expect(() => repairCycle(cycleOf(['a', 'b', 'c']), ['missing'])).toThrow(/not part/i)

    const twoGroups = [
      { giver: 'a', receiver: 'b' },
      { giver: 'b', receiver: 'a' },
      { giver: 'c', receiver: 'd' },
      { giver: 'd', receiver: 'c' },
    ]
    expect(() => repairCycle(twoGroups, ['a'])).toThrow()
  })
})

describe('isValidSingleCycle', () => {
  it('accepts a full single cycle and rejects stale membership', () => {
    const pairs = cycleOf(['a', 'b', 'c', 'd'])
    expect(isValidSingleCycle(pairs, ['a', 'b', 'c', 'd'])).toBe(true)
    expect(isValidSingleCycle(pairs, ['a', 'b', 'c'])).toBe(false)
    expect(isValidSingleCycle(pairs, ['a', 'b', 'c', 'd', 'e'])).toBe(false)
    expect(
      isValidSingleCycle(
        [
          { giver: 'a', receiver: 'b' },
          { giver: 'b', receiver: 'a' },
          { giver: 'c', receiver: 'd' },
          { giver: 'd', receiver: 'c' },
        ],
        ['a', 'b', 'c', 'd'],
      ),
    ).toBe(false)
    expect(isValidSingleCycle([], [])).toBe(false)
  })
})

describe('hasParticipantOutsideDraw', () => {
  it('detects a participant who joined after the draw', () => {
    const pairs = cycleOf(['a', 'b', 'c'])
    expect(hasParticipantOutsideDraw(pairs, ['a', 'b', 'c'])).toBe(false)
    expect(hasParticipantOutsideDraw(pairs, ['a', 'b', 'c', 'd'])).toBe(true)
    expect(hasParticipantOutsideDraw(pairs, ['a', 'b'])).toBe(false)
  })
})

describe('assertSingleCycle', () => {
  it('rejects self-assignment, duplicate givers, duplicate receivers, and sub-groups', () => {
    const people = ['a', 'b', 'c']
    expect(() =>
      assertSingleCycle(
        [
          { giver: 'a', receiver: 'a' },
          { giver: 'b', receiver: 'c' },
          { giver: 'c', receiver: 'b' },
        ],
        people,
      ),
    ).toThrow(/themselves/i)

    expect(() =>
      assertSingleCycle(
        [
          { giver: 'a', receiver: 'b' },
          { giver: 'a', receiver: 'c' },
          { giver: 'b', receiver: 'a' },
        ],
        people,
      ),
    ).toThrow(/more than once/i)

    expect(() =>
      assertSingleCycle(
        [
          { giver: 'a', receiver: 'b' },
          { giver: 'b', receiver: 'a' },
          { giver: 'c', receiver: 'c' },
        ],
        people,
      ),
    ).toThrow()

    expect(() =>
      assertSingleCycle(
        [
          { giver: 'a', receiver: 'b' },
          { giver: 'b', receiver: 'a' },
          { giver: 'c', receiver: 'd' },
          { giver: 'd', receiver: 'c' },
        ],
        ['a', 'b', 'c', 'd'],
      ),
    ).toThrow(/single cycle/i)
  })
})
