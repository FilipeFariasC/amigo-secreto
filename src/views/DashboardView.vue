<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import type { EventSummary } from '@shared/types'

import BrandArt from '../components/BrandArt.vue'
import { api, ApiError } from '../lib/api'
import { formatDateTimeWithZone, viewerTimeZone } from '../lib/format'

const events = ref<EventSummary[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const viewerZone = viewerTimeZone()

const statusLabels: Record<EventSummary['status'], string> = {
  collecting: 'Recebendo participantes',
  drawing: 'Sorteando nomes',
  drawn: 'Sorteio concluído',
  archived: 'Arquivado',
}

onMounted(async () => {
  try {
    const response = await api.listEvents()
    events.value = response.events
  } catch (problem) {
    error.value =
      problem instanceof ApiError ? problem.message : 'Não foi possível carregar os eventos.'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="container page">
    <section class="page-heading dashboard-heading" :class="{ compact: events.length > 0 }">
      <div>
        <p class="eyebrow">Seus eventos</p>
        <h1>Quem vai presentear quem?</h1>
        <p class="muted">
          Convide seu grupo, combine pistas e valor, defina o prazo e sorteie os nomes quando todos
          confirmarem.
        </p>
      </div>
      <div class="dashboard-heading-actions">
        <BrandArt v-if="events.length === 0" variant="gift" size="small" />
        <RouterLink to="/events/new" class="btn btn-primary">Criar um Amigo Secreto</RouterLink>
      </div>
    </section>

    <p v-if="loading" class="muted" role="status">Carregando eventos…</p>
    <p v-else-if="error" class="alert alert-danger" role="alert">{{ error }}</p>

    <div v-else-if="events.length === 0" class="empty-state card gift-tag">
      <BrandArt variant="gift" size="medium" />
      <h2>Nenhum evento ainda</h2>
      <p class="muted">Crie seu primeiro Amigo Secreto e compartilhe os links de convite.</p>
      <RouterLink to="/events/new" class="btn btn-primary">Começar um Amigo Secreto</RouterLink>
    </div>

    <ul v-else class="event-grid">
      <li v-for="event in events" :key="event.id">
        <RouterLink :to="`/events/${event.id}`" class="event-card card">
          <div class="event-card-top">
            <span class="badge" :class="`badge-${event.status}`">{{
              statusLabels[event.status]
            }}</span>
            <span class="badge badge-quiet">{{
              event.role === 'organizer' ? 'Organizador' : 'Participante'
            }}</span>
          </div>
          <h2>{{ event.title }}</h2>
          <p class="event-card-time">
            {{ formatDateTimeWithZone(event.startsAt, event.timezone) }}
          </p>
          <p v-if="event.timezone !== viewerZone" class="muted small">
            No fuso do evento · seu horário:
            {{ formatDateTimeWithZone(event.startsAt, viewerZone) }}
          </p>
        </RouterLink>
      </li>
    </ul>
  </div>
</template>
