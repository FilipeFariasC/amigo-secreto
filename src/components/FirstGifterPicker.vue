<script setup lang="ts">
import { computed, ref } from 'vue'

import type { EventParticipant } from '@shared/types'

import { randomIndex } from '../lib/random'

const props = defineProps<{ participants: EventParticipant[] }>()

const pickedId = ref<string | null>(null)
const picked = computed(
  () => props.participants.find((participant) => participant.id === pickedId.value) ?? null,
)

const pick = (): void => {
  if (props.participants.length === 0) return
  const selected = props.participants[randomIndex(props.participants.length)]
  pickedId.value = selected?.id ?? null
}
</script>

<template>
  <section class="card first-gifter-card gift-tag" aria-labelledby="first-gifter-heading">
    <p class="eyebrow">Para começar</p>
    <h2 id="first-gifter-heading">Quem começa a presentear?</h2>

    <div class="first-gifter-result" role="status" aria-live="polite">
      <template v-if="picked">
        <span class="first-gifter-label">A primeira pessoa a presentear é</span>
        <span class="first-gifter-name">{{ picked.name }}</span>
      </template>
    </div>

    <button
      type="button"
      class="btn btn-secondary btn-block"
      :disabled="participants.length === 0"
      @click="pick"
    >
      {{ picked ? 'Sortear novamente' : 'Escolher a primeira pessoa' }}
    </button>
    <p class="hint">Escolha visual: não fica salva no evento.</p>
  </section>
</template>
