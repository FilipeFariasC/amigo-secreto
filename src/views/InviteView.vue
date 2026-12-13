<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import type { InvitationPreview } from '@shared/types'

import UserAvatar from '../components/UserAvatar.vue'
import { api, ApiError } from '../lib/api'
import { formatDateTimeWithZone, viewerTimeZone } from '../lib/format'
import { currentUser } from '../lib/session'

const route = useRoute()
const router = useRouter()
const token = computed(() => String(route.params.token ?? ''))
const viewerZone = viewerTimeZone()

const preview = ref<InvitationPreview | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)
const accepting = ref(false)

const messageFor = (problem: unknown): string =>
  problem instanceof ApiError ? problem.message : 'Something went wrong. Please try again.'

const load = async (): Promise<void> => {
  try {
    preview.value = await api.previewInvitation(token.value)
    error.value = null
  } catch (problem) {
    error.value = messageFor(problem)
  } finally {
    loading.value = false
  }
}

onMounted(load)

const accept = async (): Promise<void> => {
  accepting.value = true
  error.value = null

  try {
    const response = await api.acceptInvitation(token.value)
    await router.push(`/events/${response.eventId}`)
  } catch (problem) {
    error.value = messageFor(problem)
    await load()
  } finally {
    accepting.value = false
  }
}

const canAccept = computed(
  () => preview.value?.status === 'open' || preview.value?.status === 'removed',
)
</script>

<template>
  <div class="container page narrow">
    <p v-if="loading" class="muted" role="status">Checking your invitation…</p>

    <div v-else-if="error && !preview" class="card empty-state">
      <span class="empty-icon" aria-hidden="true">✉️</span>
      <h1>Invitation unavailable</h1>
      <p class="muted">{{ error }}</p>
      <RouterLink to="/" class="btn btn-primary">Go to your events</RouterLink>
    </div>

    <template v-else-if="preview">
      <div class="invite-hero card">
        <p class="eyebrow">You are invited</p>
        <h1>{{ preview.eventTitle }}</h1>
        <p class="muted">
          Organized by {{ preview.organizerName }}. Times are shown in the event timezone and in
          your own timezone.
        </p>

        <dl class="detail-list compact">
          <div>
            <dt>When</dt>
            <dd>
              {{ formatDateTimeWithZone(preview.startsAt, preview.timezone) }}
              <span class="muted block small">
                Your time: {{ formatDateTimeWithZone(preview.startsAt, viewerZone) }}
              </span>
            </dd>
          </div>
          <div>
            <dt>Accept by</dt>
            <dd>
              {{ formatDateTimeWithZone(preview.deadline, preview.timezone) }}
              <span class="muted block small">
                Your time: {{ formatDateTimeWithZone(preview.deadline, viewerZone) }}
              </span>
            </dd>
          </div>
        </dl>

        <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>

        <div v-if="preview.status === 'removed'" class="alert alert-warning" role="status">
          <p>
            You were removed from this event earlier. The organizer created a new invitation, so you
            can confirm below to rejoin.
          </p>
        </div>

        <div v-if="canAccept" class="invite-actions">
          <button type="button" class="btn btn-primary" :disabled="accepting" @click="accept">
            {{ accepting ? 'Confirming…' : 'Confirm participation' }}
          </button>
          <p class="hint">
            The link works once. After confirming, the organizer will draw names after the deadline.
          </p>
        </div>

        <div
          v-else-if="preview.status === 'already_participant'"
          class="alert alert-warning"
          role="alert"
        >
          <p>You are already participating in this event. The invitation link was expired.</p>
          <RouterLink :to="`/events/${preview.eventId}`" class="btn btn-secondary btn-small">
            Open the event
          </RouterLink>
        </div>

        <div v-else-if="preview.status === 'expired'" class="alert alert-warning" role="status">
          <p>The invitation deadline has passed. Ask the organizer to extend the event.</p>
        </div>

        <div v-else-if="preview.status === 'revoked'" class="alert alert-warning" role="status">
          <p>This invitation was revoked by the organizer.</p>
        </div>

        <div v-else-if="preview.status === 'consumed'" class="alert alert-warning" role="status">
          <p>This invitation has already been used.</p>
        </div>

        <div v-else-if="preview.status === 'closed'" class="alert alert-warning" role="status">
          <p>This event is no longer accepting participants.</p>
        </div>
      </div>

      <p v-if="currentUser" class="signed-in-note small muted">
        <UserAvatar :name="currentUser.name" :picture-url="currentUser.pictureUrl" size="small" />
        Signed in as {{ currentUser.name }}
      </p>
    </template>
  </div>
</template>
