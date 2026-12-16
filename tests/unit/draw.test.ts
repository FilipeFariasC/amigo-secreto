import { describe, expect, it } from 'vitest'

import {
  createCryptoRandom,
  createSeededRandom,
  drawAssignments,
  InsufficientParticipantsError,
} from '../../worker/domain/draw'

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
