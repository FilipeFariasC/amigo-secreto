import { describe, expect, it } from 'vitest'

import {
  buildAssignmentEmailMessage,
  buildInvitationEmailMessage,
  escapeHtml,
  safeSubject,
} from '../../worker/email/messages'

describe('email messages', () => {
  it('builds a branded HTML invitation with the event, organizer, deadline, and link', () => {
    const message = buildInvitationEmailMessage({
      eventTitle: 'Natal 2030',
      organizerName: 'Olga',
      inviteUrl: 'https://amigosecreto.example/invite/token',
      deadline: '2030-12-20T23:00:00.000Z',
      timezone: 'America/Sao_Paulo',
    })

    expect(message.contentType).toBe('text/html')
    expect(message.subject).toBe('Convite para o Amigo Secreto: Natal 2030')
    expect(message.content).toContain('<!doctype html>')
    expect(message.content).toContain('lang="pt-BR"')
    expect(message.content).toContain('#242429')
    expect(message.content).toContain('#F7F5F0')
    expect(message.content).toContain('#B5361F')
    expect(message.content).toContain('amigo secreto')
    expect(message.content).toContain('Olga')
    expect(message.content).toContain('Natal 2030')
    expect(message.content).toContain('https://amigosecreto.example/invite/token')
    expect(message.content).toContain('20/12/2030')
    expect(message.content).toContain('Confirmar participação')
  })

  it('keeps the recipient name out of the assignment subject and in the HTML body only', () => {
    const message = buildAssignmentEmailMessage({
      giverName: 'Ana',
      eventTitle: 'Natal 2030',
      receiverName: 'Bruno',
      eventUrl: 'https://amigosecreto.example/events/event-1',
      startsAt: '2030-12-24T23:00:00.000Z',
      timezone: 'America/Sao_Paulo',
    })

    expect(message.contentType).toBe('text/html')
    expect(message.subject).not.toContain('Bruno')
    expect(message.subject).toContain('Natal 2030')
    expect(message.content).toContain('Olá, <strong>Ana</strong>!')
    expect(message.content).toContain('Bruno')
    expect(message.content).toContain('Você vai presentear')
    expect(message.content).toContain('https://amigosecreto.example/events/event-1')
    expect(message.content).not.toContain('Pista')
  })

  it('escapes user-controlled values before inserting them into HTML', () => {
    const message = buildAssignmentEmailMessage({
      giverName: '<img src=x onerror=alert(1)>',
      eventTitle: 'Natal & "Cia" <b>',
      receiverName: 'Bruno <script>alert(1)</script>',
      eventUrl: 'https://amigosecreto.example/events/1?a=1&b="x"',
      startsAt: '2030-12-24T23:00:00.000Z',
      timezone: 'America/Sao_Paulo',
    })

    expect(message.content).not.toContain('<script>')
    expect(message.content).not.toContain('<img')
    expect(message.content).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(message.content).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(message.content).toContain('Natal &amp; &quot;Cia&quot; &lt;b&gt;')
    expect(message.content).toContain('a=1&amp;b=&quot;x&quot;')
    expect(escapeHtml(`<&>"'`)).toBe('&lt;&amp;&gt;&quot;&#39;')
  })

  it('sanitizes control characters and bounds subject length', () => {
    expect(safeSubject('  Ola\r\nMundo\t!  ')).toBe('Ola Mundo !')
    expect(safeSubject('x'.repeat(300)).length).toBe(255)
  })
})
