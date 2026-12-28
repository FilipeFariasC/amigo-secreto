<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import type { InvitationPreview } from '@shared/types'
import { formatBudgetRange } from '@shared/money'

import BrandArt from '../components/BrandArt.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { api, ApiError } from '../lib/api'
import { formatDateTimeWithZone, viewerTimeZone } from '../lib/format'
import { currentUser } from '../lib/session'

const route = useRoute()
const router = useRouter()
const token = computed(() => String(route.params.token ?? ''))
const viewerZone = viewerTimeZone()
const sameTimezone = computed(() => preview.value?.timezone === viewerZone)

const preview = ref<InvitationPreview | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)
const accepting = ref(false)

const messageFor = (problem: unknown): string =>
  problem instanceof ApiError ? problem.message : 'Algo deu errado. Tente novamente.'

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
    <p v-if="loading" class="muted" role="status">Verificando seu convite…</p>

    <div v-else-if="error && !preview" class="card empty-state">
      <BrandArt variant="envelope" size="medium" />
      <h1>Convite indisponível</h1>
      <p class="muted">{{ error }}</p>
      <RouterLink to="/dashboard" class="btn btn-primary">Ir para seus eventos</RouterLink>
    </div>

    <template v-else-if="preview">
      <div class="invite-hero card">
        <p class="eyebrow">Você foi convidado</p>
        <h1>{{ preview.eventTitle }}</h1>
        <p class="muted">
          Organizado por {{ preview.organizerName }}.
          <template v-if="sameTimezone">Os horários aparecem no fuso do evento.</template>
          <template v-else>Os horários aparecem no fuso do evento e no seu fuso.</template>
        </p>

        <dl class="detail-list compact">
          <div>
            <dt>Quando</dt>
            <dd>
              {{ formatDateTimeWithZone(preview.startsAt, preview.timezone) }}
              <span v-if="!sameTimezone" class="muted block small">
                Seu horário: {{ formatDateTimeWithZone(preview.startsAt, viewerZone) }}
              </span>
            </dd>
          </div>
          <div>
            <dt>Confirmar até</dt>
            <dd>
              {{ formatDateTimeWithZone(preview.deadline, preview.timezone) }}
              <span v-if="!sameTimezone" class="muted block small">
                Seu horário: {{ formatDateTimeWithZone(preview.deadline, viewerZone) }}
              </span>
            </dd>
          </div>
        </dl>

        <section
          v-if="preview.budget"
          class="gift-card budget-summary"
          aria-labelledby="invite-budget-heading"
        >
          <p class="eyebrow">Regras do presente</p>
          <h2 id="invite-budget-heading">Faixa de valores</h2>
          <p class="budget-range">{{ formatBudgetRange(preview.budget) }}</p>
          <p class="hint">Sugestão combinada pelo organizador para o grupo.</p>
        </section>

        <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>

        <div v-if="preview.status === 'removed'" class="alert alert-warning" role="status">
          <p>
            Você foi removido deste evento anteriormente. O organizador criou um novo convite;
            confirme abaixo para voltar.
          </p>
        </div>

        <div v-if="canAccept" class="invite-actions">
          <p v-if="preview.eventStatus === 'drawn'" class="alert alert-warning small" role="status">
            O sorteio já foi iniciado: ao entrar, o organizador precisará refazer ou reparar o
            sorteio antes de confirmar o resultado.
          </p>
          <button type="button" class="btn btn-primary" :disabled="accepting" @click="accept">
            {{ accepting ? 'Confirmando…' : 'Confirmar participação' }}
          </button>
          <p class="hint">
            O link pode ser usado uma vez. Você verá seu amigo secreto aqui e também por e-mail
            depois que o organizador confirmar o sorteio.
          </p>
        </div>

        <div v-else-if="preview.status === 'cancelled'" class="alert alert-warning" role="status">
          <p>Este evento foi cancelado. Este convite não pode mais ser usado.</p>
        </div>

        <div
          v-else-if="preview.status === 'already_participant'"
          class="alert alert-warning"
          role="alert"
        >
          <p>Você já participa deste evento. O link de convite foi expirado.</p>
          <RouterLink :to="`/events/${preview.eventId}`" class="btn btn-secondary btn-small">
            Abrir o evento
          </RouterLink>
        </div>

        <div v-else-if="preview.status === 'expired'" class="alert alert-warning" role="status">
          <p>O prazo do convite passou. Peça ao organizador para estender o evento.</p>
        </div>

        <div v-else-if="preview.status === 'revoked'" class="alert alert-warning" role="status">
          <p>Este convite foi revogado pelo organizador.</p>
        </div>

        <div v-else-if="preview.status === 'consumed'" class="alert alert-warning" role="status">
          <p>Este convite já foi usado.</p>
        </div>

        <div v-else-if="preview.status === 'closed'" class="alert alert-warning" role="status">
          <p>Este evento não está mais recebendo participantes.</p>
        </div>
      </div>

      <p v-if="currentUser" class="signed-in-note small muted">
        <UserAvatar :name="currentUser.name" :picture-url="currentUser.pictureUrl" size="small" />
        Conectado como {{ currentUser.name }}
      </p>
    </template>
  </div>
</template>
