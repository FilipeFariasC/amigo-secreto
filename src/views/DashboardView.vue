<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import type { EventSummary } from '@shared/types'

import { api, ApiError } from '../lib/api'
import { formatDateTimeWithZone, viewerTimeZone } from '../lib/format'

const events = ref<EventSummary[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

const statusLabels: Record<EventSummary['status'], string> = {
  collecting: 'Collecting participants',
  drawing: 'Drawing names',
  drawn: 'Names drawn',
  archived: 'Archived',
}

onMounted(async () => {
  try {
    const response = await api.listEvents()
    events.value = response.events
  } catch (problem) {
    error.value = problem instanceof ApiError ? problem.message : 'Events could not be loaded.'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="container page">
    <section class="page-heading">
      <div>
        <p class="eyebrow">Your events</p>
        <h1>Who is giving what?</h1>
        <p class="muted">
          Invite your group, set the deadline, and draw the names when everyone is in.
        </p>
      </div>
      <RouterLink to="/events/new" class="btn btn-primary">Create an event</RouterLink>
    </section>

    <p v-if="loading" class="muted" role="status">Loading events…</p>
    <p v-else-if="error" class="alert alert-danger" role="alert">{{ error }}</p>

    <div v-else-if="events.length === 0" class="empty-state card">
      <span class="empty-icon" aria-hidden="true">🎄</span>
      <h2>No events yet</h2>
      <p class="muted">Create your first Secret Santa and share the invitation links.</p>
      <RouterLink to="/events/new" class="btn btn-primary">Create an event</RouterLink>
    </div>

    <ul v-else class="event-grid">
      <li v-for="event in events" :key="event.id">
        <RouterLink :to="`/events/${event.id}`" class="event-card card">
          <div class="event-card-top">
            <span class="badge" :class="`badge-${event.status}`">{{
              statusLabels[event.status]
            }}</span>
            <span class="badge badge-quiet">{{
              event.role === 'organizer' ? 'Organizer' : 'Participant'
            }}</span>
          </div>
          <h2>{{ event.title }}</h2>
          <p class="event-card-time">
            {{ formatDateTimeWithZone(event.startsAt, event.timezone) }}
          </p>
          <p class="muted small">
            Shown in the event timezone · your time:
            {{ formatDateTimeWithZone(event.startsAt, viewerTimeZone()) }}
          </p>
        </RouterLink>
      </li>
    </ul>
  </div>
</template>
