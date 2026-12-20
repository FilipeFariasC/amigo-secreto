<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { WISHLIST_MAX_LENGTH } from '@shared/contracts'
import type { EventDetail } from '@shared/types'

import { api, ApiError } from '../lib/api'

const props = defineProps<{
  event: EventDetail
  currentUserId: string
}>()

const emit = defineEmits<{ updated: [event: EventDetail] }>()

const ownWishlist = computed(
  () =>
    props.event.participants.find((participant) => participant.userId === props.currentUserId)
      ?.wishlist ?? null,
)

const otherHints = computed(() =>
  props.event.participants.filter(
    (participant) => participant.userId !== props.currentUserId && participant.wishlist,
  ),
)

const readOnly = computed(() => props.event.status === 'cancelled')
const content = ref(ownWishlist.value ?? '')
const saving = ref(false)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)

watch(ownWishlist, (wishlist) => {
  content.value = wishlist ?? ''
})

const save = async (): Promise<void> => {
  error.value = null
  notice.value = null
  saving.value = true

  try {
    const response = await api.updateWishlist(props.event.id, content.value)
    const saved =
      response.event.participants.find((participant) => participant.userId === props.currentUserId)
        ?.wishlist ?? ''
    content.value = saved
    emit('updated', response.event)
    notice.value = 'Pista guardada.'
  } catch (problem) {
    error.value =
      problem instanceof ApiError ? problem.message : 'Não foi possível guardar sua pista.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="card gift-card wishlist-card" aria-labelledby="wishlist-heading">
    <p class="eyebrow">Pistas do grupo</p>
    <h2 id="wishlist-heading">Deixar uma pista</h2>
    <p class="muted">
      Conte o que combina com você sem estragar a surpresa.
      <template v-if="event.showGroupHints">
        As pistas ficam visíveis só para quem participa do evento.
      </template>
      <template v-else>
        Neste evento, as pistas não são compartilhadas com o grupo: apenas você e a pessoa que tirar
        você no sorteio a verão.
      </template>
    </p>

    <form class="form wishlist-form" novalidate @submit.prevent="save">
      <div class="field">
        <label for="wishlist-content">Sua pista</label>
        <textarea
          id="wishlist-content"
          v-model="content"
          rows="4"
          :maxlength="WISHLIST_MAX_LENGTH"
          placeholder="Ex.: livro de receitas, jogo de tabuleiro, cachecol verde…"
          aria-describedby="wishlist-help"
          :disabled="readOnly"
        ></textarea>
        <p id="wishlist-help" class="hint">
          Até 2.000 caracteres. Evite dados sensíveis ou informações pessoais desnecessárias.
        </p>
        <p class="char-count" aria-hidden="true">{{ content.length }}/{{ WISHLIST_MAX_LENGTH }}</p>
      </div>

      <p v-if="error" class="field-error" role="alert">{{ error }}</p>
      <p v-if="notice" class="gift-notice" role="status">{{ notice }}</p>

      <div class="form-actions">
        <button type="submit" class="btn btn-primary btn-small" :disabled="saving || readOnly">
          {{ saving ? 'Guardando…' : 'Deixar uma pista' }}
        </button>
        <p class="hint">
          {{
            readOnly
              ? 'O evento foi cancelado; sua pista está disponível apenas para consulta.'
              : 'Você pode atualizar sua pista até o evento ser arquivado.'
          }}
        </p>
      </div>
    </form>

    <template v-if="event.showGroupHints">
      <div v-if="otherHints.length > 0" class="wishlist-list-wrap">
        <h3>O que o grupo pediu</h3>
        <ul class="wishlist-list">
          <li v-for="participant in otherHints" :key="participant.id">
            <p class="wishlist-author">{{ participant.name }}</p>
            <p class="wishlist-text">{{ participant.wishlist }}</p>
          </li>
        </ul>
      </div>
      <p v-else class="hint">Ninguém mais deixou uma pista ainda.</p>
    </template>
  </section>
</template>
