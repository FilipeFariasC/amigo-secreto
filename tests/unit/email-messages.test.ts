import { describe, expect, it } from 'vitest'

import {
  buildAssignmentEmailMessage,
  buildInvitationEmailMessage,
  safeSubject,
} from '../../worker/email/messages'

describe('email messages', () => {
  it('builds a plain-text invitation with the event, organizer, deadline, and link', () => {
    const message = buildInvitationEmailMessage({
      eventTitle: 'Natal 2030',
      organizerName: 'Olga',
      inviteUrl: 'https://amigosecreto.example/invite/token',
      deadline: '2030-12-20T23:00:00.000Z',
      timezone: 'America/Sao_Paulo',
    })

    expect(message.subject).toBe('Convite para o Amigo Secreto: Natal 2030')
    expect(message.content).toContain('Olga')
    expect(message.content).toContain('Natal 2030')
    expect(message.content).toContain('https://amigosecreto.example/invite/token')
    expect(message.content).toContain('20/12/2030')
  })

  it('keeps the recipient name out of the assignment subject and in the body only', () => {
    const message = buildAssignmentEmailMessage({
      giverName: 'Ana',
      eventTitle: 'Natal 2030',
      receiverName: 'Bruno',
      eventUrl: 'https://amigosecreto.example/events/event-1',
      startsAt: '2030-12-24T23:00:00.000Z',
      timezone: 'America/Sao_Paulo',
    })

    expect(message.subject).not.toContain('Bruno')
    expect(message.subject).toContain('Natal 2030')
    expect(message.content).toContain('Olá, Ana!')
    expect(message.content).toContain('Bruno')
    expect(message.content).toContain('https://amigosecreto.example/events/event-1')
    expect(message.content).not.toContain('Pista')
  })

  it('sanitizes control characters and bounds subject length', () => {
    expect(safeSubject('  Ola\r\nMundo\t!  ')).toBe('Ola Mundo !')
    expect(safeSubject('x'.repeat(300)).length).toBe(255)
  })
})
