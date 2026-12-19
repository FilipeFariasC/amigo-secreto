import { describe, expect, it } from 'vitest'

import { formatDateTimeWithZone } from '../../src/lib/format'
import {
  invitationShareMessage,
  isShareableInvitation,
  whatsappInviteShareUrl,
} from '../../src/lib/invitationShare'

const details = {
  eventTitle: 'Natal 2026',
  deadline: '24 de dez. de 2026, 20:00 BRT',
  organizerName: 'Ana Souza',
  inviteUrl: 'https://amigosecreto.example/invite/abc123',
}

describe('invitation share message', () => {
  it('lists title and deadline, organizer, and invite URL on separate lines', () => {
    expect(invitationShareMessage(details)).toBe(
      [
        'Amigo Secreto “Natal 2026” · confirme até 24 de dez. de 2026, 20:00 BRT',
        'Convite de Ana Souza',
        details.inviteUrl,
      ].join('\n'),
    )
  })

  it('builds a WhatsApp click-to-chat URL with only the encoded text parameter', () => {
    const parsed = new URL(whatsappInviteShareUrl(details))

    expect(parsed.origin).toBe('https://wa.me')
    expect(parsed.pathname).toBe('/')
    expect([...parsed.searchParams.keys()]).toEqual(['text'])
    expect(parsed.searchParams.get('text')).toBe(invitationShareMessage(details))
    expect(parsed.searchParams.get('text')?.split('\n')).toHaveLength(3)
  })

  it('keeps special characters inside the text parameter without breaking the URL', () => {
    const tricky = {
      ...details,
      eventTitle: 'Festa & "Caça" #1? 100% 🎁\nsegunda linha',
      organizerName: "João d'Ávila & Cia",
      inviteUrl: 'https://amigosecreto.example/invite/a%20b?c=1&d=2#frag',
    }
    const parsed = new URL(whatsappInviteShareUrl(tricky))
    const text = parsed.searchParams.get('text') ?? ''

    expect([...parsed.searchParams.keys()]).toEqual(['text'])
    expect(text).toContain(tricky.eventTitle)
    expect(text).toContain(tricky.organizerName)
    expect(text.split('\n')).toContain(tricky.inviteUrl)
  })

  it('formats the deadline in the event timezone', () => {
    const deadline = formatDateTimeWithZone('2026-12-24T23:00:00.000Z', 'America/Sao_Paulo')
    const deadlineLine = invitationShareMessage({ ...details, deadline }).split('\n')[0] ?? ''

    expect(deadlineLine).toContain(details.eventTitle)
    expect(deadlineLine).toContain('confirme até')
    expect(deadlineLine).toContain(deadline)
  })
})

describe('shareable invitation state', () => {
  const now = Date.parse('2026-12-17T12:00:00.000Z')
  const future = '2026-12-17T12:00:01.000Z'
  const past = '2026-12-17T11:59:59.000Z'

  it('allows pending invitations before their expiry', () => {
    expect(isShareableInvitation({ status: 'pending', expiresAt: future }, now)).toBe(true)
  })

  it('rejects invitations at or after their expiry', () => {
    expect(isShareableInvitation({ status: 'pending', expiresAt: past }, now)).toBe(false)
    expect(
      isShareableInvitation({ status: 'pending', expiresAt: '2026-12-17T12:00:00.000Z' }, now),
    ).toBe(false)
  })

  it('rejects accepted, revoked, and expired invitations even before the deadline', () => {
    for (const status of ['accepted', 'revoked', 'expired'] as const) {
      expect(isShareableInvitation({ status, expiresAt: future }, now)).toBe(false)
    }
  })

  it('treats an invalid expiry as not shareable', () => {
    expect(isShareableInvitation({ status: 'pending', expiresAt: 'not-a-date' }, now)).toBe(false)
  })
})
