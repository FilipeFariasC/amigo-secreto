<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import type { EventRescheduleInput } from '@shared/contracts'
import type { CreateInvitationResponse, EventDetail, EventInvitation } from '@shared/types'

import AssignmentReveal from '../components/AssignmentReveal.vue'
import BrandArt from '../components/BrandArt.vue'
import BudgetCard from '../components/BudgetCard.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FirstGifterPicker from '../components/FirstGifterPicker.vue'
import UserAvatar from '../components/UserAvatar.vue'
import WishlistCard from '../components/WishlistCard.vue'
import { api, ApiError } from '../lib/api'
import {
  formatDateTimeWithZone,
  timezoneOptions,
  toDateTimeLocalInput,
  viewerTimeZone,
} from '../lib/format'
import { isShareableInvitation, whatsappInviteShareUrl } from '../lib/invitationShare'
import { canResendInvitationEmail } from '../lib/invitations'
import { currentUser } from '../lib/session'

const route = useRoute()
const router = useRouter()
const eventId = computed(() => String(route.params.eventId ?? ''))
const viewerZone = viewerTimeZone()
const zoneSuggestions = timezoneOptions().slice(0, 500)

const event = ref<EventDetail | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const actionNotice = ref<string | null>(null)
const busy = ref(false)
const inviteEmail = ref('')
const inviteKind = ref<'personal' | 'open'>('personal')
/** `rotated` marks a link obtained after creation, so the copy row stays visible. */
type DisplayedInvite = CreateInvitationResponse & { rotated: boolean }
const lastInvite = ref<DisplayedInvite | null>(null)
const copyLabel = ref('Copiar link')
const confirmDraw = ref(false)
const confirmCancel = ref(false)
const cancelBusy = ref(false)
const confirmRemoval = ref(false)
const removalBusy = ref(false)
const removalStrategy = ref<'none' | 'redraw' | 'repair'>('none')
const selectedParticipantIds = ref<string[]>([])
const confirmDrawDialogOpen = ref(false)
const confirmDrawBusy = ref(false)
const resolveBusy = ref(false)
const clockNow = ref(Date.now())
const resendTarget = ref<EventInvitation | null>(null)
const resendBusy = ref(false)
const rescheduleOpen = ref(false)
const rescheduleBusy = ref(false)
const rescheduleForm = ref<EventRescheduleInput>({
  timezone: '',
  startsAtLocal: '',
  deadlineLocal: '',
})
const rescheduleErrors = ref<Record<string, string>>({})
let clockTimer: ReturnType<typeof setInterval> | undefined

const statusLabels: Record<EventDetail['status'], string> = {
  collecting: 'Recebendo participantes',
  drawing: 'Sorteando nomes',
  drawn: 'Aguardando confirmação',
  confirmed: 'Sorteio confirmado',
  archived: 'Arquivado',
  cancelled: 'Cancelado',
}

const invitationLabels: Record<EventInvitation['status'], string> = {
  pending: 'Pendente',
  accepted: 'Aceito',
  revoked: 'Revogado',
  expired: 'Expirado',
}

const emailLabels: Record<EventInvitation['emailDelivery'], string> = {
  not_requested: 'Só link',
  sent: 'E-mail enviado',
  failed: 'Falha no e-mail',
  disabled: 'Só link',
}

const blockerLabels: Record<NonNullable<EventDetail['drawReadiness']['blockedReason']>, string> = {
  not_enough_participants: 'São necessários pelo menos quatro participantes confirmados.',
  already_drawn: 'Os nomes já foram sorteados.',
  event_not_collecting:
    'O sorteio só pode ser feito enquanto o evento estiver recebendo participantes.',
}

const messageFor = (problem: unknown): string =>
  problem instanceof ApiError ? problem.message : 'Algo deu errado. Tente novamente.'

const applyEvent = (updated: EventDetail): void => {
  event.value = updated
}

const load = async (): Promise<void> => {
  try {
    const response = await api.getEvent(eventId.value)
    event.value = response.event
    loadError.value = null
  } catch (problem) {
    loadError.value = messageFor(problem)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  clockTimer = setInterval(() => {
    clockNow.value = Date.now()
  }, 1000)
})

onBeforeUnmount(() => {
  if (clockTimer) clearInterval(clockTimer)
})

// After the draw, only personal invitations remain available.
watch(
  () => event.value?.status,
  (status) => {
    if (status === 'drawn') inviteKind.value = 'personal'
  },
)

const isOrganizer = computed(() => event.value?.role === 'organizer')
const sameTimezone = computed(() => event.value?.timezone === viewerZone)
const invitations = computed(() => event.value?.invitations ?? [])

const removableParticipants = computed(
  () => event.value?.participants.filter((participant) => participant.role !== 'organizer') ?? [],
)
const remainingAfterRemoval = computed(
  () => (event.value?.participants.length ?? 0) - selectedParticipantIds.value.length,
)
const removalWouldBreakRedraw = computed(
  () => remainingAfterRemoval.value < (event.value?.drawReadiness.minParticipants ?? 4),
)
const removalConfirmationMessage = computed(() => {
  const count = selectedParticipantIds.value.length
  const people = count === 1 ? '1 participante' : `${count} participantes`
  if (event.value?.status !== 'drawn') {
    return `${people} perderão o acesso ao evento e receberão um aviso por e-mail.`
  }
  if (removalStrategy.value === 'redraw') {
    return `${people} perderão o acesso. Os nomes serão sorteados novamente entre quem ficar; os e-mails do resultado serão enviados depois que você confirmar o sorteio.`
  }
  if (removalStrategy.value === 'repair') {
    return `${people} perderão o acesso. A corrente atual será reparada pulando quem for removido; os e-mails do resultado serão enviados depois que você confirmar o sorteio.`
  }
  return `${people} perderão o acesso e receberão um aviso por e-mail. O sorteio ficará pendente: refaça o sorteio antes de confirmar.`
})

const activeInvite = computed(() => {
  const created = lastInvite.value
  if (!created) return null

  const current =
    invitations.value.find((invitation) => invitation.id === created.invitation.id) ??
    created.invitation
  if (!isShareableInvitation(current, clockNow.value)) return null

  return { url: created.url, expiresAt: current.expiresAt }
})

const inviteShareUrl = computed(() => {
  const shareable = activeInvite.value
  if (!shareable || !event.value) return null

  return whatsappInviteShareUrl({
    eventTitle: event.value.title,
    deadline: formatDateTimeWithZone(shareable.expiresAt, event.value.timezone),
    organizerName: event.value.organizer.name,
    inviteUrl: shareable.url,
  })
})

const resetMessages = (): void => {
  actionError.value = null
  actionNotice.value = null
}

const openReschedule = (): void => {
  if (!event.value) return
  resetMessages()
  rescheduleErrors.value = {}
  rescheduleForm.value = {
    timezone: event.value.timezone,
    startsAtLocal: toDateTimeLocalInput(event.value.startsAt, event.value.timezone),
    deadlineLocal: toDateTimeLocalInput(event.value.deadline, event.value.timezone),
  }
  rescheduleOpen.value = true
}

const closeReschedule = (): void => {
  rescheduleOpen.value = false
  rescheduleErrors.value = {}
}

const submitReschedule = async (): Promise<void> => {
  if (!event.value) return
  resetMessages()
  rescheduleErrors.value = {}
  rescheduleBusy.value = true

  try {
    const response = await api.rescheduleEvent(event.value.id, {
      timezone: rescheduleForm.value.timezone,
      startsAtLocal: rescheduleForm.value.startsAtLocal,
      deadlineLocal: rescheduleForm.value.deadlineLocal,
    })
    event.value = response.event
    rescheduleOpen.value = false
    actionNotice.value =
      'Datas atualizadas. Os convites pendentes seguem o novo prazo e nenhum e-mail foi enviado.'
  } catch (problem) {
    if (problem instanceof ApiError && problem.fields) {
      rescheduleErrors.value = problem.fields
    }
    actionError.value = messageFor(problem)
  } finally {
    rescheduleBusy.value = false
  }
}

const createInvitation = async (): Promise<void> => {
  if (!event.value) return
  resetMessages()
  busy.value = true

  try {
    const response = await api.createInvitation(
      event.value.id,
      inviteKind.value === 'personal' ? inviteEmail.value.trim() : '',
      inviteKind.value,
    )
    lastInvite.value = { ...response, rotated: false }
    inviteEmail.value = ''
    copyLabel.value = 'Copiar link'
    await load()
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    busy.value = false
  }
}

const copyInvite = async (): Promise<void> => {
  if (!lastInvite.value) return
  try {
    await navigator.clipboard.writeText(lastInvite.value.url)
    copyLabel.value = 'Copiado!'
    setTimeout(() => {
      copyLabel.value = 'Copiar link'
    }, 2000)
  } catch {
    copyLabel.value = 'Selecione e copie'
  }
}

const canResendEmail = (invitation: EventInvitation): boolean =>
  canResendInvitationEmail(invitation)

const canRotateLink = (invitation: EventInvitation): boolean =>
  Boolean(event.value?.permissions.canInvite) && isShareableInvitation(invitation, clockNow.value)

const revealInvitePanel = (): void => {
  requestAnimationFrame(() => {
    document.getElementById('invite-link-result')?.scrollIntoView({ block: 'center' })
  })
}

const rotateLink = async (
  invitation: EventInvitation,
  purpose: 'copy' | 'whatsapp' = 'copy',
): Promise<void> => {
  if (!event.value) return
  const current = lastInvite.value
  if (
    purpose === 'whatsapp' &&
    current?.invitation.id === invitation.id &&
    isShareableInvitation(current.invitation, clockNow.value)
  ) {
    actionNotice.value = 'Use “Compartilhar no WhatsApp” no cartão do convite.'
    revealInvitePanel()
    return
  }
  const question =
    purpose === 'whatsapp'
      ? 'Gerar um novo link para compartilhar no WhatsApp? O link anterior deixará de funcionar.'
      : 'Gerar um novo link? O link enviado por e-mail deixará de funcionar.'
  if (
    (purpose === 'whatsapp' || invitation.emailDelivery === 'sent') &&
    !window.confirm(question)
  ) {
    return
  }

  resetMessages()
  busy.value = true
  try {
    const response = await api.rotateInvitationLink(event.value.id, invitation.id)
    lastInvite.value = {
      invitation: response.invitation,
      token: response.token,
      url: response.url,
      emailDelivery: response.invitation.emailDelivery,
      rotated: true,
    }
    copyLabel.value = 'Copiar link'
    actionNotice.value =
      purpose === 'whatsapp'
        ? 'Novo link gerado. Use “Compartilhar no WhatsApp” no cartão do convite.'
        : 'Novo link gerado. O link anterior deixou de funcionar.'
    revealInvitePanel()
    await load()
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    busy.value = false
  }
}

const resendCooldownLabel = (availableAt: string | null): string => {
  if (!availableAt) return ''
  const remaining = new Date(availableAt).getTime() - clockNow.value
  if (remaining <= 0) return ''

  const totalSeconds = Math.ceil(remaining / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`
  return `${seconds}s`
}

const openResendDialog = (invitation: EventInvitation): void => {
  resetMessages()
  resendTarget.value = invitation
}

const confirmResend = async (): Promise<void> => {
  if (!event.value || !resendTarget.value) return
  const invitationId = resendTarget.value.id
  resendBusy.value = true

  try {
    const response = await api.resendInvitationEmail(event.value.id, invitationId)
    if (lastInvite.value?.invitation.id === invitationId) {
      lastInvite.value = {
        invitation: response.invitation,
        token: response.token,
        url: response.url,
        emailDelivery: response.invitation.emailDelivery,
        rotated: false,
      }
    }
    resendTarget.value = null
    actionNotice.value = 'E-mail reenviado. O link do convite foi renovado.'
    await load()
  } catch (problem) {
    resendTarget.value = null
    actionError.value = messageFor(problem)
  } finally {
    resendBusy.value = false
  }
}

const revokeInvitation = async (invitation: EventInvitation): Promise<void> => {
  if (!event.value) return
  if (!window.confirm('Revogar este link de convite? O destinatário não poderá mais usá-lo.')) {
    return
  }

  resetMessages()
  busy.value = true
  try {
    await api.revokeInvitation(event.value.id, invitation.id)
    await load()
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    busy.value = false
  }
}

const openRemovalDialog = (): void => {
  if (selectedParticipantIds.value.length === 0) return
  resetMessages()
  confirmRemoval.value = true
}

const confirmParticipantRemoval = async (): Promise<void> => {
  if (!event.value) return
  const wasDrawn = event.value.status === 'drawn'
  const strategy = wasDrawn && removalStrategy.value !== 'none' ? removalStrategy.value : undefined
  removalBusy.value = true
  try {
    const response = await api.removeParticipants(
      event.value.id,
      selectedParticipantIds.value,
      strategy,
    )
    event.value = response.event
    selectedParticipantIds.value = []
    confirmRemoval.value = false
    actionNotice.value = !wasDrawn
      ? 'Participantes removidos. Eles receberão um aviso por e-mail.'
      : strategy
        ? 'Participantes removidos e sorteio atualizado. Os e-mails do resultado serão enviados após a confirmação.'
        : 'Participantes removidos. O sorteio ficou pendente: refaça o sorteio antes de confirmar.'
    removalStrategy.value = 'none'
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    removalBusy.value = false
  }
}

const leaveEvent = async (): Promise<void> => {
  if (!event.value) return
  const question =
    event.value.status === 'drawn'
      ? 'Sair deste evento? Você perderá o acesso, o organizador será avisado e o sorteio ficará pendente de refazer.'
      : 'Sair deste evento? Você perderá o acesso e o organizador será avisado.'
  if (!window.confirm(question)) {
    return
  }

  resetMessages()
  busy.value = true
  try {
    await api.leaveEvent(event.value.id)
    await router.replace('/dashboard')
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    busy.value = false
  }
}

const drawNames = async (): Promise<void> => {
  if (!event.value) return
  if (!confirmDraw.value) {
    confirmDraw.value = true
    return
  }

  resetMessages()
  busy.value = true
  try {
    await api.drawNames(event.value.id)
    confirmDraw.value = false
    actionNotice.value =
      'Nomes sorteados. Cada participante já vê o próprio amigo secreto; os e-mails serão enviados depois que você confirmar o sorteio.'
    await load()
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    busy.value = false
  }
}

const confirmDrawnEvent = async (): Promise<void> => {
  if (!event.value) return
  resetMessages()
  confirmDrawBusy.value = true
  try {
    const response = await api.confirmDraw(event.value.id)
    event.value = response.event
    confirmDrawDialogOpen.value = false
    actionNotice.value =
      'Sorteio confirmado. Os e-mails com o amigo secreto de cada participante foram liberados.'
  } catch (problem) {
    actionError.value = messageFor(problem)
    confirmDrawDialogOpen.value = false
  } finally {
    confirmDrawBusy.value = false
  }
}

const resolveDraw = async (strategy: 'redraw' | 'repair'): Promise<void> => {
  if (!event.value) return
  resetMessages()
  resolveBusy.value = true
  try {
    const response = await api.resolveDraw(event.value.id, strategy)
    event.value = response.event
    actionNotice.value =
      strategy === 'redraw'
        ? 'Nomes sorteados novamente. Confirme o sorteio para liberar os e-mails.'
        : 'Corrente reparada. Confirme o sorteio para liberar os e-mails.'
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    resolveBusy.value = false
  }
}

const cancelEvent = async (): Promise<void> => {
  if (!event.value) return
  resetMessages()
  cancelBusy.value = true
  try {
    const response = await api.cancelEvent(event.value.id)
    event.value = response.event
    confirmCancel.value = false
    actionNotice.value = 'Evento cancelado. Os convites ativos deixaram de funcionar.'
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    cancelBusy.value = false
  }
}

const changeReveal = async (next: boolean): Promise<void> => {
  if (!event.value) return
  resetMessages()
  busy.value = true
  try {
    const response = await api.updateSettings(event.value.id, { revealToOrganizer: next })
    event.value = response.event
  } catch (problem) {
    actionError.value = messageFor(problem)
    await load()
  } finally {
    busy.value = false
  }
}

const changeGroupHints = async (next: boolean): Promise<void> => {
  if (!event.value) return
  resetMessages()
  busy.value = true
  try {
    const response = await api.updateSettings(event.value.id, { showGroupHints: next })
    event.value = response.event
  } catch (problem) {
    actionError.value = messageFor(problem)
    await load()
  } finally {
    busy.value = false
  }
}

const emailsNeedRetry = computed(() => {
  const summary = event.value?.assignmentEmails
  if (!summary) return false
  return summary.pending + summary.failed + summary.unknown > 0
})

const retryAssignmentEmails = async (): Promise<void> => {
  if (!event.value) return
  const confirmed = window.confirm(
    'Verificar e, quando necessário, reenviar os e-mails do sorteio? Participantes com envio confirmado não serão reenviados.',
  )
  if (!confirmed) return

  resetMessages()
  busy.value = true
  try {
    const response = await api.retryAssignmentEmails(event.value.id)
    event.value = { ...event.value, assignmentEmails: response.assignmentEmails }
    actionNotice.value = 'Verificação de e-mails concluída.'
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="container page">
    <RouterLink to="/dashboard" class="back-link">← Todos os eventos</RouterLink>

    <p v-if="loading" class="muted" role="status">Carregando evento…</p>

    <div v-else-if="loadError" class="card empty-state">
      <BrandArt variant="tag" size="medium" />
      <h1>Evento indisponível</h1>
      <p class="muted">{{ loadError }}</p>
      <RouterLink to="/dashboard" class="btn btn-primary">Voltar aos seus eventos</RouterLink>
    </div>

    <template v-else-if="event">
      <header class="event-header">
        <div>
          <div class="badge-row">
            <span class="badge" :class="`badge-${event.status}`">{{
              statusLabels[event.status]
            }}</span>
            <span class="badge badge-quiet">{{
              isOrganizer ? 'Organizador' : 'Participante'
            }}</span>
          </div>
          <h1>{{ event.title }}</h1>
          <p class="event-organizer">
            <UserAvatar
              :name="event.organizer.name"
              :picture-url="event.organizer.pictureUrl"
              size="small"
            />
            <span>Organizado por {{ event.organizer.name }}</span>
          </p>
        </div>
      </header>

      <p v-if="actionError" class="alert alert-danger" role="alert">{{ actionError }}</p>
      <p v-if="actionNotice" class="alert alert-success" role="status">{{ actionNotice }}</p>

      <p v-if="event.status === 'cancelled'" class="alert alert-warning" role="status">
        Este evento foi cancelado. O conteúdo continua disponível para consulta, mas não é mais
        possível alterar nada nem usar os convites.
      </p>

      <p v-if="event.status === 'confirmed'" class="alert alert-success" role="status">
        O sorteio foi confirmado. As datas, os participantes, os convites e o sorteio ficaram
        bloqueados; o cancelamento do evento continua disponível.
      </p>

      <div
        class="event-layout"
        :class="{ 'draw-complete': event.status === 'drawn' || event.status === 'confirmed' }"
      >
        <div class="event-main">
          <AssignmentReveal
            v-if="(event.status === 'drawn' || event.status === 'confirmed') && event.myAssignment"
            :assignment="event.myAssignment"
          />

          <section class="card" aria-labelledby="details-heading">
            <h2 id="details-heading">Detalhes do evento</h2>
            <dl class="detail-list">
              <div>
                <dt>Quando</dt>
                <dd>
                  {{ formatDateTimeWithZone(event.startsAt, event.timezone) }}
                  <span v-if="!sameTimezone" class="muted block small">
                    Seu horário: {{ formatDateTimeWithZone(event.startsAt, viewerZone) }}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Prazo para aceitar convites</dt>
                <dd>
                  {{ formatDateTimeWithZone(event.deadline, event.timezone) }}
                  <span v-if="!sameTimezone" class="muted block small">
                    Seu horário: {{ formatDateTimeWithZone(event.deadline, viewerZone) }}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Local</dt>
                <dd>{{ event.location }}</dd>
              </div>
              <div v-if="event.description">
                <dt>Observações</dt>
                <dd class="preserve-lines">{{ event.description }}</dd>
              </div>
            </dl>

            <div v-if="event.permissions.canReschedule" class="reschedule-panel">
              <button
                v-if="!rescheduleOpen"
                type="button"
                class="btn btn-ghost btn-small"
                :disabled="busy || rescheduleBusy"
                @click="openReschedule"
              >
                Alterar data e prazo
              </button>
              <form v-else class="reschedule-form" novalidate @submit.prevent="submitReschedule">
                <h3>Alterar data e prazo</h3>
                <div class="field">
                  <label for="reschedule-timezone">Fuso horário do evento</label>
                  <input
                    id="reschedule-timezone"
                    v-model="rescheduleForm.timezone"
                    list="reschedule-timezone-options"
                    type="text"
                    autocomplete="off"
                    :disabled="rescheduleBusy"
                  />
                  <datalist id="reschedule-timezone-options">
                    <option v-for="zone in zoneSuggestions" :key="zone" :value="zone" />
                  </datalist>
                  <p v-if="rescheduleErrors.timezone" class="field-error" role="alert">
                    {{ rescheduleErrors.timezone }}
                  </p>
                </div>
                <div class="field-grid">
                  <div class="field">
                    <label for="reschedule-starts-at">Data e hora do evento</label>
                    <input
                      id="reschedule-starts-at"
                      v-model="rescheduleForm.startsAtLocal"
                      type="datetime-local"
                      :disabled="rescheduleBusy"
                    />
                    <p v-if="rescheduleErrors.startsAtLocal" class="field-error" role="alert">
                      {{ rescheduleErrors.startsAtLocal }}
                    </p>
                  </div>
                  <div class="field">
                    <label for="reschedule-deadline">Prazo para aceitar convites</label>
                    <input
                      id="reschedule-deadline"
                      v-model="rescheduleForm.deadlineLocal"
                      type="datetime-local"
                      :disabled="rescheduleBusy"
                    />
                    <p v-if="rescheduleErrors.deadlineLocal" class="field-error" role="alert">
                      {{ rescheduleErrors.deadlineLocal }}
                    </p>
                  </div>
                </div>
                <p class="muted small">
                  Os horários são interpretados no fuso do evento. Os convites pendentes (não
                  aceitos nem revogados) passam a expirar no novo prazo, inclusive os que já haviam
                  expirado por tempo; aceitos e revogados não mudam. Nenhum e-mail é enviado aos
                  participantes.
                </p>
                <div class="form-actions">
                  <button type="submit" class="btn btn-primary" :disabled="busy || rescheduleBusy">
                    {{ rescheduleBusy ? 'Salvando…' : 'Salvar nova data' }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost"
                    :disabled="rescheduleBusy"
                    @click="closeReschedule"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          </section>

          <BudgetCard
            :event-id="event.id"
            :budget="event.budget"
            :can-edit="event.permissions.canChangeSettings"
            @updated="applyEvent"
          />

          <WishlistCard
            :event="event"
            :current-user-id="currentUser?.id ?? ''"
            @updated="applyEvent"
          />

          <section class="card" aria-labelledby="participants-heading">
            <div class="section-heading">
              <h2 id="participants-heading">Participantes</h2>
              <span class="badge badge-quiet">
                {{ event.participants.length }} confirmados · mín.
                {{ event.drawReadiness.minParticipants }}
              </span>
            </div>

            <ul class="participant-list">
              <li v-for="participant in event.participants" :key="participant.id">
                <input
                  v-if="
                    isOrganizer &&
                    event.permissions.canRemoveParticipants &&
                    participant.role !== 'organizer'
                  "
                  v-model="selectedParticipantIds"
                  type="checkbox"
                  class="checkbox"
                  :value="participant.id"
                  :disabled="busy || removalBusy"
                  :aria-label="`Selecionar ${participant.name}`"
                />
                <UserAvatar :name="participant.name" :picture-url="participant.pictureUrl" />
                <span class="participant-name">
                  {{ participant.name }}
                  <span v-if="participant.role === 'organizer'" class="badge badge-quiet"
                    >Organizador</span
                  >
                </span>
              </li>
            </ul>

            <div
              v-if="
                isOrganizer &&
                event.permissions.canRemoveParticipants &&
                removableParticipants.length > 0
              "
              class="removal-panel"
            >
              <div
                v-if="event.status === 'drawn' && selectedParticipantIds.length > 0"
                class="removal-strategy"
                role="group"
                aria-label="Estratégia do sorteio"
              >
                <p class="small"><strong>Depois de remover, o que fazer com o sorteio?</strong></p>
                <label>
                  <input
                    v-model="removalStrategy"
                    type="radio"
                    name="removal-strategy"
                    value="none"
                    :disabled="removalBusy"
                  />
                  Apenas remover (o sorteio fica pendente de refazer)
                </label>
                <label>
                  <input
                    v-model="removalStrategy"
                    type="radio"
                    name="removal-strategy"
                    value="redraw"
                    :disabled="removalBusy || removalWouldBreakRedraw"
                  />
                  Remover e sortear novamente todos os nomes
                </label>
                <label>
                  <input
                    v-model="removalStrategy"
                    type="radio"
                    name="removal-strategy"
                    value="repair"
                    :disabled="removalBusy || !event.permissions.canRepairAssignments"
                  />
                  Remover e reparar a corrente atual
                </label>
                <p v-if="removalWouldBreakRedraw" class="muted small">
                  Restariam menos de {{ event.drawReadiness.minParticipants }} participantes: não é
                  possível sortear novamente agora, mas a remoção continua disponível.
                </p>
              </div>

              <button
                type="button"
                class="btn btn-ghost btn-small"
                :disabled="busy || removalBusy || selectedParticipantIds.length === 0"
                @click="openRemovalDialog"
              >
                Remover selecionados ({{ selectedParticipantIds.length }})
              </button>
            </div>
            <p v-if="event.participants.length < event.drawReadiness.minParticipants" class="muted">
              São necessários pelo menos {{ event.drawReadiness.minParticipants }} participantes
              confirmados para realizar o sorteio.
            </p>
          </section>

          <section v-if="isOrganizer" class="card" aria-labelledby="invitations-heading">
            <h2 id="invitations-heading">Convites</h2>
            <p class="muted">
              Convites individuais são de uso único. O link aberto pode ser usado por várias pessoas
              até o prazo, mas não readmite participantes removidos. Todos exigem login com Google.
            </p>
            <p v-if="event.status === 'drawn'" class="muted small">
              O sorteio já foi feito, mas ainda não foi confirmado: você pode criar convites
              individuais para incluir mais alguém. Eles expiram na data do evento; ao entrar, a
              pessoa deixa o sorteio pendente de refazer ou reparar. Depois da confirmação, os
              convites são encerrados.
            </p>

            <form class="invite-form" @submit.prevent="createInvitation">
              <fieldset class="invite-kind">
                <legend>Tipo de convite</legend>
                <label>
                  <input
                    v-model="inviteKind"
                    type="radio"
                    name="invite-kind"
                    value="personal"
                    :disabled="!event.permissions.canInvite"
                  />
                  Individual
                </label>
                <label>
                  <input
                    v-model="inviteKind"
                    type="radio"
                    name="invite-kind"
                    value="open"
                    :disabled="!event.permissions.canInvite || event.status === 'drawn'"
                  />
                  Link aberto
                </label>
              </fieldset>
              <div v-if="inviteKind === 'personal'" class="field">
                <label for="invite-email">E-mail <span class="muted">(opcional)</span></label>
                <input
                  id="invite-email"
                  v-model="inviteEmail"
                  type="email"
                  autocomplete="off"
                  placeholder="amigo@example.com"
                  :disabled="!event.permissions.canInvite"
                />
              </div>
              <button
                type="submit"
                class="btn btn-primary"
                :disabled="busy || !event.permissions.canInvite"
              >
                {{ inviteKind === 'open' ? 'Criar link aberto' : 'Criar convite' }}
              </button>
            </form>

            <p v-if="!event.permissions.canInvite" class="muted small">
              Os convites foram encerrados porque o prazo passou, o sorteio foi confirmado ou o
              evento não está mais recebendo participantes.
            </p>

            <div v-if="lastInvite" id="invite-link-result" class="invite-link" role="status">
              <p v-if="lastInvite.invitation.kind === 'open'">
                Link aberto · expira em
                {{ formatDateTimeWithZone(lastInvite.invitation.expiresAt, viewerZone) }}
              </p>
              <p v-else>
                {{ lastInvite.emailDelivery === 'sent' ? 'Convite para' : 'Link para' }}
                {{ lastInvite.invitation.email ?? 'o próximo participante' }} · expira em
                {{ formatDateTimeWithZone(lastInvite.invitation.expiresAt, viewerZone) }}
              </p>
              <p
                v-if="lastInvite.emailDelivery === 'sent' && !lastInvite.rotated"
                class="invite-sent"
              >
                <svg
                  class="invite-sent-check"
                  viewBox="0 0 20 16"
                  fill="none"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    d="M1.5 8.5l4 4 8-9M7.5 12.5l8-9"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
                <span>Enviado por e-mail</span>
              </p>
              <template v-if="lastInvite.emailDelivery !== 'sent' || lastInvite.rotated">
                <div class="invite-link-row">
                  <input
                    :value="lastInvite.url"
                    type="text"
                    readonly
                    aria-label="Link do convite"
                  />
                  <button type="button" class="btn btn-secondary" @click="copyInvite">
                    {{ copyLabel }}
                  </button>
                </div>
                <p v-if="lastInvite.rotated" class="small muted">
                  Este link substitui o anterior. O e-mail não foi reenviado.
                </p>
                <p v-else-if="lastInvite.emailDelivery === 'disabled'" class="small muted">
                  Só link — o envio de e-mail está desativado neste ambiente. Compartilhe o link
                  diretamente.
                </p>
                <p v-else-if="lastInvite.emailDelivery === 'failed'" class="small muted">
                  O e-mail não foi enviado. Compartilhe este link diretamente.
                </p>
                <p v-else class="small muted">Compartilhe este link diretamente.</p>
              </template>
              <div v-if="inviteShareUrl" class="invite-share">
                <a
                  :href="inviteShareUrl"
                  class="btn btn-secondary"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Compartilhar no WhatsApp
                </a>
              </div>
            </div>

            <ul v-if="invitations.length > 0" class="invitation-list">
              <li v-for="invitation in invitations" :key="invitation.id">
                <div>
                  <p class="invitation-email">
                    {{
                      invitation.kind === 'open'
                        ? 'Link aberto (reutilizável)'
                        : (invitation.email ?? 'Link compartilhável')
                    }}
                  </p>
                  <p class="small muted">
                    {{
                      invitation.kind === 'open'
                        ? 'Várias pessoas podem entrar'
                        : emailLabels[invitation.emailDelivery]
                    }}
                    · expira em {{ formatDateTimeWithZone(invitation.expiresAt, viewerZone) }}
                  </p>
                </div>
                <span v-if="invitation.kind === 'open'" class="badge badge-quiet">Aberto</span>
                <span class="badge" :class="`badge-invite-${invitation.status}`">
                  {{ invitationLabels[invitation.status] }}
                </span>
                <button
                  v-if="canResendEmail(invitation)"
                  type="button"
                  class="btn btn-ghost btn-small"
                  :disabled="
                    busy || Boolean(resendCooldownLabel(invitation.emailResendAvailableAt))
                  "
                  @click="openResendDialog(invitation)"
                >
                  {{
                    resendCooldownLabel(invitation.emailResendAvailableAt)
                      ? `Reenviar em ${resendCooldownLabel(invitation.emailResendAvailableAt)}`
                      : 'Reenviar e-mail'
                  }}
                </button>
                <button
                  v-if="canRotateLink(invitation)"
                  type="button"
                  class="btn btn-ghost btn-small"
                  :disabled="busy"
                  @click="rotateLink(invitation)"
                >
                  Gerar novo link
                </button>
                <button
                  v-if="canRotateLink(invitation)"
                  type="button"
                  class="btn btn-ghost btn-small"
                  :disabled="busy"
                  @click="rotateLink(invitation, 'whatsapp')"
                >
                  WhatsApp
                </button>
                <button
                  v-if="invitation.status === 'pending'"
                  type="button"
                  class="btn btn-ghost btn-small"
                  :disabled="busy"
                  @click="revokeInvitation(invitation)"
                >
                  Revogar
                </button>
              </li>
            </ul>
          </section>

          <section
            v-if="isOrganizer && event.assignments"
            class="card"
            aria-labelledby="map-heading"
          >
            <h2 id="map-heading">Mapa de atribuições</h2>
            <p class="muted small">
              Visível porque você habilitou “mostrar o mapa de atribuições” antes do sorteio.
            </p>
            <ul class="assignment-map">
              <li v-for="assignment in event.assignments" :key="assignment.giverName">
                <span class="assignment-map-person">
                  <UserAvatar
                    :name="assignment.giverName"
                    :picture-url="assignment.giverPictureUrl"
                    size="small"
                  />
                  {{ assignment.giverName }}
                </span>
                <span class="assignment-arrow" aria-hidden="true">→</span>
                <span class="assignment-map-person">
                  <UserAvatar
                    :name="assignment.receiverName"
                    :picture-url="assignment.receiverPictureUrl"
                    size="small"
                  />
                  {{ assignment.receiverName }}
                </span>
              </li>
            </ul>
          </section>
          <section
            v-if="event.permissions.canCancel"
            class="card danger-zone"
            aria-labelledby="cancel-heading"
          >
            <h2 id="cancel-heading">Cancelar evento</h2>
            <p class="muted">
              Cancela o evento para todos os participantes e invalida os convites ativos. O
              histórico continua disponível para consulta até ser arquivado.
            </p>
            <button
              type="button"
              class="btn btn-danger btn-small"
              :disabled="busy"
              @click="confirmCancel = true"
            >
              Cancelar evento
            </button>
          </section>
        </div>

        <aside class="event-side">
          <FirstGifterPicker
            v-if="event.status === 'drawn' || event.status === 'confirmed'"
            :participants="event.participants"
          />

          <section v-if="isOrganizer && event.status === 'collecting'" class="card draw-card">
            <h2>Sortear nomes</h2>
            <ul class="readiness-list">
              <li
                :class="{
                  done: event.drawReadiness.acceptedCount >= event.drawReadiness.minParticipants,
                }"
              >
                {{ event.drawReadiness.acceptedCount }} de
                {{ event.drawReadiness.minParticipants }} participantes confirmados
              </li>
              <li :class="{ done: event.drawReadiness.deadlinePassed }">
                {{
                  event.drawReadiness.deadlinePassed
                    ? 'Prazo de convites encerrado'
                    : 'Convites abertos até o prazo'
                }}
              </li>
            </ul>

            <p v-if="event.drawReadiness.blockedReason" class="muted small">
              {{ blockerLabels[event.drawReadiness.blockedReason] }}
            </p>

            <div class="field field-inline">
              <input
                id="reveal-toggle"
                type="checkbox"
                class="checkbox"
                :checked="event.revealToOrganizer"
                :disabled="busy || !event.permissions.canChangeSettings"
                @change="changeReveal(($event.target as HTMLInputElement).checked)"
              />
              <label for="reveal-toggle" class="reveal-toggle-label"
                >Mostrar o mapa de atribuições após o sorteio</label
              >
            </div>

            <div class="field field-inline">
              <input
                id="group-hints-toggle"
                type="checkbox"
                class="checkbox"
                :checked="event.showGroupHints"
                :disabled="busy || !event.permissions.canChangeSettings"
                @change="changeGroupHints(($event.target as HTMLInputElement).checked)"
              />
              <label for="group-hints-toggle" class="reveal-toggle-label"
                >Mostrar as pistas do grupo para os participantes</label
              >
            </div>

            <button
              type="button"
              class="btn btn-primary btn-block"
              :disabled="busy || !event.permissions.canDraw"
              @click="drawNames"
            >
              {{ confirmDraw ? 'Confirmar sorteio' : 'Sortear nomes' }}
            </button>
            <button
              v-if="confirmDraw"
              type="button"
              class="btn btn-ghost btn-block"
              @click="confirmDraw = false"
            >
              Cancelar
            </button>
            <p v-if="confirmDraw" class="alert alert-warning small" role="alert">
              Esta ação encerra os convites pendentes atuais e gera o sorteio. Cada participante já
              passa a ver o próprio amigo secreto; os e-mails só são enviados depois que você
              confirmar o sorteio.
            </p>
          </section>

          <section v-if="isOrganizer && event.status === 'drawn'" class="card">
            <h2>Sorteio aguardando confirmação</h2>
            <p v-if="event.draw && event.draw.revision > 1" class="muted small">
              Sorteio atualizado (revisão {{ event.draw.revision }}).
            </p>
            <p class="muted">
              {{ event.draw?.participantCount }} participantes sortearam nomes. As atribuições são
              privadas; cada pessoa já vê apenas o próprio amigo secreto nesta página.
            </p>
            <p class="muted small">
              Os e-mails com o resultado só são enviados quando você confirmar o sorteio. Depois da
              confirmação, datas, participantes, convites e o sorteio ficam bloqueados.
            </p>
            <p v-if="!event.revealToOrganizer" class="muted small">
              Você optou por não ver o mapa de atribuições. Ele permanece oculto para você também.
            </p>
            <p v-if="event.assignmentsStale" class="alert alert-warning small" role="alert">
              Participantes mudaram depois do sorteio. Refaça o sorteio ou repare a corrente antes
              de confirmar.
            </p>

            <div class="confirmation-actions">
              <div v-if="event.permissions.canResolveAssignments" class="resolve-actions">
                <button
                  type="button"
                  class="btn btn-secondary btn-block"
                  :disabled="
                    busy ||
                    resolveBusy ||
                    event.drawReadiness.acceptedCount < event.drawReadiness.minParticipants
                  "
                  @click="resolveDraw('redraw')"
                >
                  Sortear novamente
                </button>
                <button
                  v-if="event.permissions.canRepairAssignments && event.assignmentsStale"
                  type="button"
                  class="btn btn-ghost btn-block"
                  :disabled="busy || resolveBusy"
                  @click="resolveDraw('repair')"
                >
                  Reparar corrente
                </button>
                <p
                  v-if="event.drawReadiness.acceptedCount < event.drawReadiness.minParticipants"
                  class="muted small"
                >
                  São necessários pelo menos {{ event.drawReadiness.minParticipants }} participantes
                  confirmados para refazer o sorteio.
                </p>
              </div>

              <button
                type="button"
                class="btn btn-primary btn-block"
                :disabled="busy || !event.permissions.canConfirm"
                @click="confirmDrawDialogOpen = true"
              >
                Confirmar sorteio
              </button>
            </div>
          </section>

          <section v-if="isOrganizer && event.status === 'confirmed'" class="card">
            <h2>Sorteio confirmado</h2>
            <p v-if="event.draw && event.draw.revision > 1" class="muted small">
              Sorteio atualizado (revisão {{ event.draw.revision }}).
            </p>
            <p class="muted">
              {{ event.draw?.participantCount }} participantes sortearam nomes. As atribuições são
              privadas; cada pessoa vê apenas o próprio amigo secreto.
            </p>
            <p v-if="!event.revealToOrganizer" class="muted small">
              Você optou por não ver o mapa de atribuições. Ele permanece oculto para você também.
            </p>

            <div v-if="event.assignmentEmails" class="email-summary">
              <h3>E-mails do sorteio</h3>
              <p class="small">
                {{ event.assignmentEmails.sent }} de {{ event.assignmentEmails.total }} enviados
              </p>
              <p
                v-if="
                  event.assignmentEmails.pending > 0 ||
                  event.assignmentEmails.failed > 0 ||
                  event.assignmentEmails.unknown > 0
                "
                class="small muted"
              >
                <span v-if="event.assignmentEmails.pending > 0">
                  {{ event.assignmentEmails.pending }} pendentes
                </span>
                <span v-if="event.assignmentEmails.failed > 0">
                  · {{ event.assignmentEmails.failed }} falharam
                </span>
                <span v-if="event.assignmentEmails.unknown > 0">
                  · {{ event.assignmentEmails.unknown }} sem confirmação
                </span>
              </p>
              <button
                v-if="emailsNeedRetry"
                type="button"
                class="btn btn-secondary btn-small"
                :disabled="busy"
                @click="retryAssignmentEmails"
              >
                Verificar e reenviar e-mails
              </button>
            </div>
          </section>

          <section v-if="!isOrganizer" class="card">
            <h2>Seu status</h2>
            <p v-if="event.status === 'cancelled'" class="muted">
              O organizador cancelou este evento. Você pode consultar o conteúdo, mas não há mais
              sorteio nem troca de presentes.
            </p>
            <p v-else-if="event.status === 'confirmed'" class="muted">
              O sorteio foi confirmado. Seu amigo secreto está nesta página.
            </p>
            <p v-else-if="event.status === 'drawn'" class="muted">
              Os nomes foram sorteados. Seu amigo secreto já está nesta página; os e-mails serão
              enviados depois que o organizador confirmar o sorteio.
            </p>
            <p v-else class="muted">
              Você está confirmado. O organizador pode sortear os nomes quando houver participantes
              suficientes.
            </p>
            <p class="muted small">
              Prazo: {{ formatDateTimeWithZone(event.deadline, viewerZone) }}
            </p>
            <button
              v-if="event.permissions.canLeave"
              type="button"
              class="btn btn-ghost btn-small"
              :disabled="busy"
              @click="leaveEvent"
            >
              Sair do evento
            </button>
          </section>
        </aside>
      </div>
    </template>

    <ConfirmDialog
      :open="resendTarget !== null"
      title="Reenviar convite por e-mail?"
      message="Um novo link será gerado e o link anterior deixará de funcionar. O destinatário receberá o convite novamente."
      confirm-label="Reenviar e-mail"
      :busy="resendBusy"
      @confirm="confirmResend"
      @cancel="resendTarget = null"
    />

    <ConfirmDialog
      :open="confirmRemoval"
      title="Remover participantes?"
      :message="removalConfirmationMessage"
      confirm-label="Remover"
      :busy="removalBusy"
      @confirm="confirmParticipantRemoval"
      @cancel="confirmRemoval = false"
    />

    <ConfirmDialog
      :open="confirmCancel"
      title="Cancelar evento?"
      message="O evento será cancelado para todos os participantes, os convites ativos deixarão de funcionar e um aviso será enviado por e-mail. O histórico fica disponível para leitura até ser arquivado. Esta ação não pode ser desfeita."
      confirm-label="Cancelar evento"
      :busy="cancelBusy"
      @confirm="cancelEvent"
      @cancel="confirmCancel = false"
    />

    <ConfirmDialog
      :open="confirmDrawDialogOpen"
      title="Confirmar sorteio?"
      message="Cada participante receberá por e-mail o nome do seu amigo secreto. Depois da confirmação, datas, participantes, convites e o sorteio ficam bloqueados. O cancelamento do evento continua disponível."
      confirm-label="Confirmar sorteio"
      :busy="confirmDrawBusy"
      @confirm="confirmDrawnEvent"
      @cancel="confirmDrawDialogOpen = false"
    />
  </div>
</template>
