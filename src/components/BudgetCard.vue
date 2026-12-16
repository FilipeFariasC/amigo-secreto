<script setup lang="ts">
import { ref, watch } from 'vue'

import type { EventBudget, EventDetail } from '@shared/types'
import { formatBudgetRange, formatMinorInput, parseBudgetInputs } from '@shared/money'

import { api, ApiError } from '../lib/api'

const props = defineProps<{
  eventId: string
  budget: EventBudget | null
  canEdit: boolean
}>()

const emit = defineEmits<{ updated: [event: EventDetail] }>()

const minInput = ref(props.budget ? formatMinorInput(props.budget.minMinor) : '')
const maxInput = ref(props.budget ? formatMinorInput(props.budget.maxMinor) : '')
const saving = ref(false)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)

watch(
  () => props.budget,
  (budget) => {
    minInput.value = budget ? formatMinorInput(budget.minMinor) : ''
    maxInput.value = budget ? formatMinorInput(budget.maxMinor) : ''
  },
)

const save = async (): Promise<void> => {
  error.value = null
  notice.value = null

  const parsed = parseBudgetInputs(minInput.value, maxInput.value)
  if (!parsed.ok) {
    error.value = parsed.message
    return
  }

  saving.value = true
  try {
    const response = await api.updateSettings(props.eventId, { budget: parsed.budget })
    emit('updated', response.event)
    notice.value = 'Regras guardadas.'
  } catch (problem) {
    error.value =
      problem instanceof ApiError ? problem.message : 'Não foi possível guardar as regras.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="card gift-card budget-card" aria-labelledby="budget-heading">
    <p class="eyebrow">Regras do presente</p>
    <h2 id="budget-heading">Faixa de valores</h2>
    <p v-if="budget" class="budget-range">{{ formatBudgetRange(budget) }}</p>
    <p v-else class="muted">Sem faixa de presente definida pelo organizador.</p>

    <template v-if="canEdit">
      <form class="form budget-form" novalidate @submit.prevent="save">
        <div class="field-grid">
          <div class="field">
            <label for="budget-min">Valor mínimo (R$)</label>
            <input
              id="budget-min"
              v-model="minInput"
              type="text"
              inputmode="decimal"
              placeholder="0,00"
              autocomplete="off"
            />
          </div>
          <div class="field">
            <label for="budget-max">Valor máximo (R$)</label>
            <input
              id="budget-max"
              v-model="maxInput"
              type="text"
              inputmode="decimal"
              placeholder="100,00"
              autocomplete="off"
            />
          </div>
        </div>

        <p v-if="error" class="field-error" role="alert">{{ error }}</p>
        <p v-if="notice" class="gift-notice" role="status">{{ notice }}</p>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary btn-small" :disabled="saving">
            {{ saving ? 'Guardando…' : 'Guardar regras' }}
          </button>
        </div>
      </form>
    </template>
  </section>
</template>
