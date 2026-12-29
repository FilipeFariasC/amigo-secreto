import type { NotificationEmailKind } from '../../shared/types'

export const EMAIL_FROM_DISPLAY_NAME = 'Amigo Secreto'
const MAX_SUBJECT_LENGTH = 255

const COLORS = {
  paper: '#F7F5F0',
  paperSoft: '#F1EEE6',
  paperBorder: '#E9E5DB',
  forest: '#242429',
  forestMuted: '#66666B',
  textOnForest: '#D9D6CD',
  wax: '#B5361F',
  waxInk: '#FFFFFF',
} as const

const FONT_DISPLAY = "Georgia, 'Times New Roman', serif"
const FONT_BODY = 'Arial, Helvetica, sans-serif'

/** FMail rejects control characters in subjects; collapse them defensively. */
export const safeSubject = (value: string): string => {
  let cleaned = ''
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    cleaned += code < 0x20 || code === 0x7f ? ' ' : character
  }
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, MAX_SUBJECT_LENGTH)
}

export const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const formatDateTime = (iso: string, timezone: string): string => {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: timezone,
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

const paragraph = (html: string): string =>
  `<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:${COLORS.forest};">${html}</p>`

interface EmailShellInput {
  title: string
  preheader: string
  heading: string
  bodyHtml: string
  actionUrl: string
  actionLabel: string
  footerNote: string
}

const renderEmailShell = (input: EmailShellInput): string => {
  const safeUrl = escapeHtml(input.actionUrl)
  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light" />
    <title>${escapeHtml(input.title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:${COLORS.paper};color:${COLORS.forest};font-family:${FONT_BODY};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(input.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:${COLORS.paper};">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:${COLORS.paper};border:1px solid ${COLORS.paperBorder};border-radius:12px;overflow:hidden;">
            <tr>
              <td style="background-color:${COLORS.forest};padding:24px 28px;border-bottom:4px solid ${COLORS.wax};">
                <div style="font-family:${FONT_DISPLAY};font-size:26px;font-weight:700;line-height:1.1;color:${COLORS.paper};letter-spacing:-0.02em;">amigo secreto</div>
                <div style="padding-top:4px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:${COLORS.textOnForest};">amizade é tudo</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                <h1 style="margin:0 0 16px;font-family:${FONT_DISPLAY};font-size:28px;line-height:1.15;color:${COLORS.forest};">${escapeHtml(input.heading)}</h1>
                ${input.bodyHtml}
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 14px;">
                  <tr>
                    <td style="background-color:${COLORS.wax};border-radius:4px;">
                      <a href="${safeUrl}" style="display:inline-block;padding:12px 20px;font-family:${FONT_BODY};font-size:15px;font-weight:700;color:${COLORS.waxInk};text-decoration:none;">${escapeHtml(input.actionLabel)}</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:${COLORS.forestMuted};word-break:break-all;">Se o botão não funcionar, copie e cole este link: <a href="${safeUrl}" style="color:${COLORS.forest};">${safeUrl}</a></p>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;border-top:1px solid ${COLORS.paperBorder};font-size:12px;line-height:1.5;color:${COLORS.forestMuted};">
                ${escapeHtml(input.footerNote)}<br />
                Amigo Secreto · amizade é tudo · © 2026 Filipe Farias Chagas
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

export interface InvitationEmailMessage {
  subject: string
  content: string
  contentType: 'text/html'
}

export const buildInvitationEmailMessage = (input: {
  eventTitle: string
  organizerName: string
  inviteUrl: string
  deadline: string
  timezone: string
}): InvitationEmailMessage => {
  const title = escapeHtml(input.eventTitle)
  const organizer = escapeHtml(input.organizerName)
  const when = escapeHtml(formatDateTime(input.deadline, input.timezone))
  const timezone = escapeHtml(input.timezone)

  const bodyHtml = [
    paragraph(`Olá!`),
    paragraph(
      `<strong>${organizer}</strong> está organizando o Amigo Secreto <strong>&ldquo;${title}&rdquo;</strong> e convidou você.`,
    ),
    paragraph(`Confirme sua participação até <strong>${when}</strong> (${timezone}).`),
    `<div style="margin:0 0 14px;padding:16px;border:1px solid rgba(36,36,41,0.32);border-radius:4px;background-color:${COLORS.paperSoft};font-size:14px;line-height:1.5;color:${COLORS.forest};">O link é único, pode ser usado uma vez e exige login com o Google para confirmar.</div>`,
  ].join('')

  return {
    subject: safeSubject(`Convite para o Amigo Secreto: ${input.eventTitle}`),
    content: renderEmailShell({
      title: `Convite para o Amigo Secreto: ${input.eventTitle}`,
      preheader: `Você foi convidado para o Amigo Secreto de ${input.eventTitle}`,
      heading: 'Vamos brincar de Amigo Secreto?',
      bodyHtml,
      actionUrl: input.inviteUrl,
      actionLabel: 'Confirmar participação',
      footerNote: 'O segredo fica entre a gente.',
    }),
    contentType: 'text/html',
  }
}

export interface AssignmentEmailMessage {
  subject: string
  content: string
  contentType: 'text/html'
}

export const buildAssignmentEmailMessage = (input: {
  giverName: string
  eventTitle: string
  receiverName: string
  eventUrl: string
  startsAt: string
  timezone: string
}): AssignmentEmailMessage => {
  const giver = escapeHtml(input.giverName)
  const title = escapeHtml(input.eventTitle)
  const receiver = escapeHtml(input.receiverName)
  const when = escapeHtml(formatDateTime(input.startsAt, input.timezone))
  const timezone = escapeHtml(input.timezone)

  const bodyHtml = [
    paragraph(`Olá, <strong>${giver}</strong>!`),
    paragraph(`O sorteio do Amigo Secreto <strong>&ldquo;${title}&rdquo;</strong> foi realizado.`),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 16px;border:1px solid rgba(36,36,41,0.32);border-radius:4px;background-color:${COLORS.paperSoft};">
      <tr>
        <td align="center" style="padding:18px 16px;">
          <div style="font-family:${FONT_BODY};font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${COLORS.wax};">Você vai presentear</div>
          <div style="padding-top:8px;font-family:${FONT_DISPLAY};font-size:28px;font-weight:700;line-height:1.2;color:${COLORS.forest};">${receiver}</div>
        </td>
      </tr>
    </table>`,
    paragraph(`Data do evento: <strong>${when}</strong> (${timezone}).`),
    paragraph('Veja a pista mais recente e os detalhes do evento:'),
  ].join('')

  return {
    // The recipient's name stays out of the subject/preheader.
    subject: safeSubject(`Seu amigo secreto no evento "${input.eventTitle}"`),
    content: renderEmailShell({
      title: `Seu amigo secreto no evento "${input.eventTitle}"`,
      preheader: `O sorteio do Amigo Secreto de ${input.eventTitle} foi realizado.`,
      heading: 'Seu amigo secreto está definido',
      bodyHtml,
      actionUrl: input.eventUrl,
      actionLabel: 'Ver evento e pistas',
      footerNote:
        'O segredo fica entre a gente. Os outros participantes veem apenas o próprio amigo secreto.',
    }),
    contentType: 'text/html',
  }
}

export interface NotificationEmailMessage {
  subject: string
  content: string
  contentType: 'text/html'
}

/**
 * Lifecycle notices (exit, removal, cancellation). They never mention anyone's
 * drawn recipient, and every dynamic value is escaped like the other emails.
 */
export const buildNotificationEmailMessage = (input: {
  kind: NotificationEmailKind
  recipientName: string
  subjectName: string | null
  eventTitle: string
  actionUrl: string
  startsAt: string
  timezone: string
}): NotificationEmailMessage => {
  const recipient = escapeHtml(input.recipientName)
  const title = escapeHtml(input.eventTitle)
  const subjectName = escapeHtml(input.subjectName ?? 'Um participante')
  const when = escapeHtml(formatDateTime(input.startsAt, input.timezone))
  const timezone = escapeHtml(input.timezone)

  const greeting = paragraph(`Olá, <strong>${recipient}</strong>!`)
  const dateLine = paragraph(`Data do evento: <strong>${when}</strong> (${timezone}).`)

  const build = (
    heading: string,
    subject: string,
    preheader: string,
    bodyHtml: string,
    actionLabel: string,
    footerNote: string,
  ): NotificationEmailMessage => ({
    subject: safeSubject(subject),
    content: renderEmailShell({
      title: subject,
      preheader,
      heading,
      bodyHtml,
      actionUrl: input.actionUrl,
      actionLabel,
      footerNote,
    }),
    contentType: 'text/html',
  })

  switch (input.kind) {
    case 'participant_left':
      return build(
        'Um participante saiu',
        `Um participante saiu do Amigo Secreto "${input.eventTitle}"`,
        `Uma pessoa saiu do evento ${input.eventTitle}`,
        [
          greeting,
          paragraph(
            `<strong>${subjectName}</strong> saiu do evento <strong>&ldquo;${title}&rdquo;</strong>.`,
          ),
          paragraph(
            'Se o sorteio ainda não foi feito, você pode convidar outra pessoa ou sortear com quem ficou. Se os nomes já foram sorteados, refaça ou repare o sorteio antes de confirmar.',
          ),
          dateLine,
        ].join(''),
        'Ver evento',
        'O segredo fica entre a gente.',
      )

    case 'participant_removed':
      return build(
        'Sua participação foi encerrada',
        `Você foi removido do Amigo Secreto "${input.eventTitle}"`,
        `Sua participação no evento ${input.eventTitle} foi encerrada`,
        [
          greeting,
          paragraph(
            `O organizador removeu você do evento <strong>&ldquo;${title}&rdquo;</strong>.`,
          ),
          paragraph(
            'Você não tem mais acesso a este evento. Se isso foi um engano, fale com o organizador.',
          ),
          dateLine,
        ].join(''),
        'Ir para meus eventos',
        'O segredo fica entre a gente.',
      )

    case 'event_cancelled':
      return build(
        'O evento foi cancelado',
        `O Amigo Secreto "${input.eventTitle}" foi cancelado`,
        `O evento ${input.eventTitle} foi cancelado pelo organizador`,
        [
          greeting,
          paragraph(`O organizador cancelou o evento <strong>&ldquo;${title}&rdquo;</strong>.`),
          paragraph(
            'Os convites ativos deixaram de funcionar e o evento ficou disponível somente para consulta. Não haverá troca de presentes.',
          ),
          dateLine,
        ].join(''),
        'Ver evento',
        'O segredo fica entre a gente.',
      )
  }
}
