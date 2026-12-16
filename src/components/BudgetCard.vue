<script setup lang="ts">
import { ref, watch } from 'vue'

import type { EventBudget, EventDetail } from '@shared/types'
import { formatBudgetRange, formatMinorInput, parseBrlToMinor } from '@shared/money'

import { api, ApiError } from '../lib/api'

const props = defineProps<{
  eventId: string
  budget: EventBudget | null
  canEdit: boolean
}>()

const emit = defineEmits<{ updated: [event: EventDetail] }>()

const enabled = ref(props.budget !== null)
const minInput = ref(props.budget ? formatMinorInput(props.budget.minMinor) : '')
const maxInput = ref(props.budget ? formatMinorInput(props.budget.maxMinor) : '')
const saving = ref(false)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)

watch(
  () => props.budget,
  (budget) => {
    enabled.value = budget !== null
    minInput.value = budget ? formatMinorInput(budget.minMinor) : ''
    maxInput.value = budget ? formatMinorInput(budget.maxMinor) : ''
  },
)

const budgetForSubmit = (): { minMinor: number; maxMinor: number } | null | string => {
  if (!enabled.value) return null

  const minMinor = minInput.value.trim() === '' ? 0 : parseBrlToMinor(minInput.value)
  const maxMinor = parseBrlToMinor(maxInput.value)
  if (minMinor === null) return 'Informe um valor mínimo válido, como 50,00.'
  if (maxMinor === null) return 'Informe um valor máximo válido, como 100,00.'
  if (maxMinor < minMinor) return 'O valor máximo precisa ser maior ou igual ao mínimo.'
  return { minMinor, maxMinor }
}

const save = async (): Promise<void> => {
  error.value = null
  notice.value = null

  const budget = budgetForSubmit()
  if (typeof budget === 'string') {
    error.value = budget
    return
  }

  saving.value = true
  try {
    const response = await api.updateSettings(props.eventId, { budget })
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
    <p class="hint">
      Valores em reais (BRL). O combinado é uma sugestão para o grupo, não um pagamento.
    </p>

    <template v-if="canEdit">
      <form class="form budget-form" novalidate @submit.prevent="save">
        <div class="field field-inline">
          <input id="budget-enabled" v-model="enabled" type="checkbox" class="checkbox" />
          <label for="budget-enabled">Combinar uma faixa de presente</label>
        </div>

        <div v-if="enabled" class="field-grid">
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
            <p class="hint">Deixe em branco para começar em zero.</p>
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
          <p class="hint">Só o organizador edita, e fica bloqueado depois do sorteio.</p>
        </div>
      </form>
    </template>
  </section>
</template>
