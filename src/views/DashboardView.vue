<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import type { EventSummary } from '@shared/types'

import BrandArt from '../components/BrandArt.vue'
import { api, ApiError } from '../lib/api'
import { filterEvents, type EventRoleFilter, type EventStatusFilter } from '../lib/eventFilters'
import { formatDateTimeWithZone, viewerTimeZone } from '../lib/format'

const events = ref<EventSummary[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const viewerZone = viewerTimeZone()

const statusFilter = ref<EventStatusFilter>('active')
const roleFilter = ref<EventRoleFilter>('all')
/** Captured when events load so one render classifies every event consistently. */
const now = ref(new Date())

const statusOptions: Array<{ value: EventStatusFilter; label: string }> = [
  { value: 'active', label: 'Ativos' },
  { value: 'cancelled', label: 'Cancelados' },
  { value: 'past', label: 'Passados' },
]

const roleOptions: Array<{ value: EventRoleFilter; label: string }> = [
  { value: 'all', label: 'Todos' },
  { value: 'organizer', label: 'Organizador' },
  { value: 'participant', label: 'Participante' },
]

const filteredEvents = computed(() =>
  filterEvents(events.value, { status: statusFilter.value, role: roleFilter.value }, now.value),
)

const statusLabels: Record<EventSummary['status'], string> = {
  collecting: 'Recebendo participantes',
  drawing: 'Sorteando nomes',
  drawn: 'Aguardando confirmação',
  confirmed: 'Sorteio confirmado',
  archived: 'Arquivado',
  cancelled: 'Cancelado',
}

onMounted(async () => {
  try {
    const response = await api.listEvents()
    events.value = response.events
    now.value = new Date()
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

    <template v-else>
      <div class="filter-bar">
        <div class="filter-group" role="group" aria-labelledby="status-filter-label">
          <span id="status-filter-label" class="filter-legend">Situação</span>
          <label v-for="option in statusOptions" :key="option.value" class="filter-option">
            <input v-model="statusFilter" type="radio" name="status-filter" :value="option.value" />
            <span>{{ option.label }}</span>
          </label>
        </div>

        <div class="filter-group" role="group" aria-labelledby="role-filter-label">
          <span id="role-filter-label" class="filter-legend">Seu papel</span>
          <label v-for="option in roleOptions" :key="option.value" class="filter-option">
            <input v-model="roleFilter" type="radio" name="role-filter" :value="option.value" />
            <span>{{ option.label }}</span>
          </label>
        </div>
      </div>

      <div v-if="filteredEvents.length === 0" class="empty-state card">
        <h2>Nenhum evento neste filtro</h2>
        <p class="muted">
          Você tem eventos, mas nenhum combina com a situação e o papel selecionados. Troque os
          filtros acima para vê-los.
        </p>
      </div>

      <ul v-else class="event-grid">
        <li v-for="event in filteredEvents" :key="event.id">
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
    </template>
  </div>
</template>
