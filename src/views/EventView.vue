<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import type {
  CreateInvitationResponse,
  EventDetail,
  EventInvitation,
  EventParticipant,
} from '@shared/types'

import UserAvatar from '../components/UserAvatar.vue'
import { api, ApiError } from '../lib/api'
import { formatDateTimeWithZone, viewerTimeZone } from '../lib/format'

const route = useRoute()
const eventId = computed(() => String(route.params.eventId ?? ''))
const viewerZone = viewerTimeZone()

const event = ref<EventDetail | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const actionNotice = ref<string | null>(null)
const busy = ref(false)
const inviteEmail = ref('')
const lastInvite = ref<CreateInvitationResponse | null>(null)
const copyLabel = ref('Copy link')
const confirmDraw = ref(false)

const statusLabels: Record<EventDetail['status'], string> = {
  collecting: 'Collecting participants',
  drawing: 'Drawing names',
  drawn: 'Names drawn',
  archived: 'Archived',
}

const invitationLabels: Record<EventInvitation['status'], string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  revoked: 'Revoked',
  expired: 'Expired',
}

const emailLabels: Record<EventInvitation['emailDelivery'], string> = {
  not_requested: 'Link only',
  sent: 'Emailed',
  failed: 'Email failed',
}

const blockerLabels: Record<NonNullable<EventDetail['drawReadiness']['blockedReason']>, string> = {
  deadline_not_reached: 'The invitation deadline has not passed yet.',
  not_enough_participants: 'At least three accepted participants are needed.',
  already_drawn: 'Names were already drawn.',
  event_not_collecting: 'The event is no longer collecting participants.',
}

const messageFor = (problem: unknown): string =>
  problem instanceof ApiError ? problem.message : 'Something went wrong. Please try again.'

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

onMounted(load)

const isOrganizer = computed(() => event.value?.role === 'organizer')
const sameTimezone = computed(() => event.value?.timezone === viewerZone)
const invitations = computed(() => event.value?.invitations ?? [])

const resetMessages = (): void => {
  actionError.value = null
  actionNotice.value = null
}

const createInvitation = async (): Promise<void> => {
  if (!event.value) return
  resetMessages()
  busy.value = true

  try {
    const response = await api.createInvitation(event.value.id, inviteEmail.value.trim())
    lastInvite.value = response
    inviteEmail.value = ''
    actionNotice.value =
      response.emailDelivery === 'sent'
        ? 'Invitation created and emailed.'
        : 'Invitation created. Copy the link and share it directly.'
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
    copyLabel.value = 'Copied!'
    setTimeout(() => {
      copyLabel.value = 'Copy link'
    }, 2000)
  } catch {
    copyLabel.value = 'Select and copy'
  }
}

const revokeInvitation = async (invitation: EventInvitation): Promise<void> => {
  if (!event.value) return
  if (
    !window.confirm('Revoke this invitation link? The recipient will no longer be able to use it.')
  ) {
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

const removeParticipant = async (participant: EventParticipant): Promise<void> => {
  if (!event.value) return
  if (!window.confirm(`Remove ${participant.name} from this event?`)) return

  resetMessages()
  busy.value = true
  try {
    await api.removeParticipant(event.value.id, participant.id)
    await load()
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
    actionNotice.value = 'Names drawn. Each participant now sees only their own assignment.'
    await load()
  } catch (problem) {
    actionError.value = messageFor(problem)
  } finally {
    busy.value = false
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
</script>

<template>
  <div class="container page">
    <RouterLink to="/" class="back-link">← All events</RouterLink>

    <p v-if="loading" class="muted" role="status">Loading event…</p>

    <div v-else-if="loadError" class="card empty-state">
      <span class="empty-icon" aria-hidden="true">📭</span>
      <h1>Event unavailable</h1>
      <p class="muted">{{ loadError }}</p>
      <RouterLink to="/" class="btn btn-primary">Back to your events</RouterLink>
    </div>

    <template v-else-if="event">
      <header class="event-header">
        <div>
          <div class="badge-row">
            <span class="badge" :class="`badge-${event.status}`">{{
              statusLabels[event.status]
            }}</span>
            <span class="badge badge-quiet">{{ isOrganizer ? 'Organizer' : 'Participant' }}</span>
          </div>
          <h1>{{ event.title }}</h1>
          <p class="event-organizer">
            <UserAvatar
              :name="event.organizer.name"
              :picture-url="event.organizer.pictureUrl"
              size="small"
            />
            <span>Organized by {{ event.organizer.name }}</span>
          </p>
        </div>
      </header>

      <p v-if="actionError" class="alert alert-danger" role="alert">{{ actionError }}</p>
      <p v-if="actionNotice" class="alert alert-success" role="status">{{ actionNotice }}</p>

      <div class="event-layout">
        <div class="event-main">
          <section class="card" aria-labelledby="details-heading">
            <h2 id="details-heading">Event details</h2>
            <dl class="detail-list">
              <div>
                <dt>When</dt>
                <dd>
                  {{ formatDateTimeWithZone(event.startsAt, event.timezone) }}
                  <span v-if="!sameTimezone" class="muted block small">
                    Your time: {{ formatDateTimeWithZone(event.startsAt, viewerZone) }}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Invitation deadline</dt>
                <dd>
                  {{ formatDateTimeWithZone(event.deadline, event.timezone) }}
                  <span v-if="!sameTimezone" class="muted block small">
                    Your time: {{ formatDateTimeWithZone(event.deadline, viewerZone) }}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Location</dt>
                <dd>{{ event.location }}</dd>
              </div>
              <div v-if="event.description">
                <dt>Notes</dt>
                <dd class="preserve-lines">{{ event.description }}</dd>
              </div>
            </dl>
          </section>

          <section class="card" aria-labelledby="participants-heading">
            <div class="section-heading">
              <h2 id="participants-heading">Participants</h2>
              <span class="badge badge-quiet">
                {{ event.participants.length }} accepted · min
                {{ event.drawReadiness.minParticipants }}
              </span>
            </div>

            <ul class="participant-list">
              <li v-for="participant in event.participants" :key="participant.id">
                <UserAvatar :name="participant.name" :picture-url="participant.pictureUrl" />
                <span class="participant-name">
                  {{ participant.name }}
                  <span v-if="participant.role === 'organizer'" class="badge badge-quiet"
                    >Organizer</span
                  >
                </span>
                <button
                  v-if="
                    event.permissions.canRemoveParticipants &&
                    participant.role !== 'organizer' &&
                    isOrganizer
                  "
                  type="button"
                  class="btn btn-ghost btn-small"
                  :disabled="busy"
                  @click="removeParticipant(participant)"
                >
                  Remove
                </button>
              </li>
            </ul>
            <p v-if="event.participants.length === 1" class="muted">
              Invite at least two more people to draw names.
            </p>
          </section>

          <section v-if="isOrganizer" class="card" aria-labelledby="invitations-heading">
            <h2 id="invitations-heading">Invitations</h2>
            <p class="muted">
              Each link is unique, works once, and expires at the invitation deadline. Recipients
              must sign in with Google before they can confirm.
            </p>

            <form class="invite-form" @submit.prevent="createInvitation">
              <div class="field">
                <label for="invite-email">Email <span class="muted">(optional)</span></label>
                <input
                  id="invite-email"
                  v-model="inviteEmail"
                  type="email"
                  autocomplete="off"
                  placeholder="friend@example.com"
                  :disabled="!event.permissions.canInvite"
                />
                <p class="hint">
                  If provided, the email Worker is asked to send the link. Otherwise share it
                  yourself.
                </p>
              </div>
              <button
                type="submit"
                class="btn btn-primary"
                :disabled="busy || !event.permissions.canInvite"
              >
                Create invitation
              </button>
            </form>

            <p v-if="!event.permissions.canInvite" class="muted small">
              Invitations are closed because the deadline has passed or the event is no longer
              collecting.
            </p>

            <div v-if="lastInvite" class="invite-link" role="status">
              <p>
                Link for
                {{ lastInvite.invitation.email ?? 'the next participant' }} · expires
                {{ formatDateTimeWithZone(lastInvite.invitation.expiresAt, viewerZone) }}
              </p>
              <div class="invite-link-row">
                <input :value="lastInvite.url" type="text" readonly aria-label="Invitation link" />
                <button type="button" class="btn btn-secondary" @click="copyInvite">
                  {{ copyLabel }}
                </button>
              </div>
              <p class="small muted">
                {{
                  lastInvite.emailDelivery === 'sent'
                    ? 'The email Worker accepted the message.'
                    : 'Email was not sent. Share this link directly.'
                }}
              </p>
            </div>

            <ul v-if="invitations.length > 0" class="invitation-list">
              <li v-for="invitation in invitations" :key="invitation.id">
                <div>
                  <p class="invitation-email">{{ invitation.email ?? 'Shareable link' }}</p>
                  <p class="small muted">
                    {{ emailLabels[invitation.emailDelivery] }} · expires
                    {{ formatDateTimeWithZone(invitation.expiresAt, viewerZone) }}
                  </p>
                </div>
                <span class="badge" :class="`badge-invite-${invitation.status}`">
                  {{ invitationLabels[invitation.status] }}
                </span>
                <button
                  v-if="invitation.status === 'pending'"
                  type="button"
                  class="btn btn-ghost btn-small"
                  :disabled="busy"
                  @click="revokeInvitation(invitation)"
                >
                  Revoke
                </button>
              </li>
            </ul>
          </section>

          <section
            v-if="event.status === 'drawn'"
            class="card assignment-card"
            aria-labelledby="assignment-heading"
          >
            <h2 id="assignment-heading">Your assignment</h2>
            <div v-if="event.myAssignment" class="assignment-reveal">
              <p class="muted">You are the Secret Santa for</p>
              <div class="assignment-person">
                <UserAvatar
                  :name="event.myAssignment.receiverName"
                  :picture-url="event.myAssignment.receiverPictureUrl"
                  size="large"
                />
                <p class="assignment-name">{{ event.myAssignment.receiverName }}</p>
              </div>
              <p class="muted small">
                Keep it secret. Other participants can only see their own assignment.
              </p>
            </div>
          </section>

          <section
            v-if="isOrganizer && event.assignments"
            class="card"
            aria-labelledby="map-heading"
          >
            <h2 id="map-heading">Assignment map</h2>
            <p class="muted small">
              Visible because you enabled “show the assignment map” before the draw.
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
        </div>

        <aside class="event-side">
          <section v-if="isOrganizer && event.status === 'collecting'" class="card">
            <h2>Draw names</h2>
            <ul class="readiness-list">
              <li
                :class="{
                  done: event.drawReadiness.acceptedCount >= event.drawReadiness.minParticipants,
                }"
              >
                {{ event.drawReadiness.acceptedCount }} of
                {{ event.drawReadiness.minParticipants }} accepted participants
              </li>
              <li :class="{ done: event.drawReadiness.deadlinePassed }">
                {{
                  event.drawReadiness.deadlinePassed
                    ? 'Deadline passed'
                    : 'Waiting for the deadline'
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
              <label for="reveal-toggle">
                Show me the assignment map after the draw
                <span class="hint block">Locked once names are drawn.</span>
              </label>
            </div>

            <button
              type="button"
              class="btn btn-primary btn-block"
              :disabled="busy || !event.permissions.canDraw"
              @click="drawNames"
            >
              {{ confirmDraw ? 'Confirm draw' : 'Draw names' }}
            </button>
            <button
              v-if="confirmDraw"
              type="button"
              class="btn btn-ghost btn-block"
              @click="confirmDraw = false"
            >
              Cancel
            </button>
            <p v-if="confirmDraw" class="alert alert-warning small" role="alert">
              This is final. Each participant receives one recipient and no one draws themselves.
            </p>
          </section>

          <section v-if="isOrganizer && event.status === 'drawn'" class="card">
            <h2>Draw complete</h2>
            <p class="muted">
              {{ event.draw?.participantCount }} participants drew names. Assignments are private;
              each person sees only their own recipient.
            </p>
            <p v-if="!event.revealToOrganizer" class="muted small">
              You chose not to see the assignment map. It stays hidden from you too.
            </p>
          </section>

          <section v-if="!isOrganizer" class="card">
            <h2>Your status</h2>
            <p v-if="event.status === 'drawn'" class="muted">
              Names are drawn. Your assignment is shown on this page.
            </p>
            <p v-else class="muted">
              You are in. The organizer will draw names after the invitation deadline.
            </p>
            <p class="muted small">
              Deadline: {{ formatDateTimeWithZone(event.deadline, viewerZone) }}
            </p>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>
