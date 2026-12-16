export const EMAIL_FROM_DISPLAY_NAME = 'Amigo Secreto'

const MAX_SUBJECT_LENGTH = 255

/** FMail rejects control characters in subjects; collapse them defensively. */
export const safeSubject = (value: string): string => {
  let cleaned = ''
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    cleaned += code < 0x20 || code === 0x7f ? ' ' : character
  }
  return cleaned.replace(/\s+/g, ' ').trim().slice(0, MAX_SUBJECT_LENGTH)
}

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

export interface InvitationEmailMessage {
  subject: string
  content: string
}

export const buildInvitationEmailMessage = (input: {
  eventTitle: string
  organizerName: string
  inviteUrl: string
  deadline: string
  timezone: string
}): InvitationEmailMessage => ({
  subject: safeSubject(`Convite para o Amigo Secreto: ${input.eventTitle}`),
  content: [
    'Olá!',
    '',
    `${input.organizerName} está organizando o Amigo Secreto "${input.eventTitle}" e convidou você.`,
    '',
    `Confirme sua participação até ${formatDateTime(input.deadline, input.timezone)} (${input.timezone}):`,
    input.inviteUrl,
    '',
    'Entre com o Google para aceitar o convite. O link é único e pode ser usado uma vez.',
  ].join('\n'),
})

export interface AssignmentEmailMessage {
  subject: string
  content: string
}

export const buildAssignmentEmailMessage = (input: {
  giverName: string
  eventTitle: string
  receiverName: string
  eventUrl: string
  startsAt: string
  timezone: string
}): AssignmentEmailMessage => ({
  // The recipient's name stays out of the subject/preheader.
  subject: safeSubject(`Seu amigo secreto no evento "${input.eventTitle}"`),
  content: [
    `Olá, ${input.giverName}!`,
    '',
    `O sorteio do Amigo Secreto "${input.eventTitle}" foi realizado. Você vai presentear:`,
    '',
    input.receiverName,
    '',
    `Data do evento: ${formatDateTime(input.startsAt, input.timezone)} (${input.timezone})`,
    'Veja a pista mais recente e os detalhes do evento:',
    input.eventUrl,
    '',
    'O segredo fica entre a gente.',
  ].join('\n'),
})
