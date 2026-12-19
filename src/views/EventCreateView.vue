<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { parseBudgetInputs } from '@shared/money'

import BrandArt from '../components/BrandArt.vue'
import { api, ApiError } from '../lib/api'
import { timezoneOptions, viewerTimeZone } from '../lib/format'

const router = useRouter()
const zones = timezoneOptions()

const form = reactive({
  title: '',
  description: '',
  location: '',
  timezone: viewerTimeZone(),
  startsAtLocal: '',
  deadlineLocal: '',
  revealToOrganizer: false,
  showGroupHints: false,
  budgetMin: '',
  budgetMax: '',
})

const fieldErrors = ref<Record<string, string>>({})
const formError = ref<string | null>(null)
const submitting = ref(false)

const zoneSuggestions = computed(() => zones.slice(0, 500))

const pad = (value: number): string => String(value).padStart(2, '0')

const toLocalInput = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`

onMounted(() => {
  const start = new Date()
  start.setDate(start.getDate() + 14)
  start.setHours(19, 0, 0, 0)

  const deadline = new Date(start)
  deadline.setDate(deadline.getDate() - 3)

  form.startsAtLocal = toLocalInput(start)
  form.deadlineLocal = toLocalInput(deadline)
})

const submit = async (): Promise<void> => {
  fieldErrors.value = {}
  formError.value = null

  const parsedBudget = parseBudgetInputs(form.budgetMin, form.budgetMax)
  if (!parsedBudget.ok) {
    fieldErrors.value = {
      [parsedBudget.field === 'min' ? 'budgetMin' : 'budgetMax']: parsedBudget.message,
    }
    return
  }

  submitting.value = true

  try {
    const response = await api.createEvent({
      title: form.title,
      description: form.description || undefined,
      location: form.location,
      timezone: form.timezone,
      startsAtLocal: form.startsAtLocal,
      deadlineLocal: form.deadlineLocal,
      revealToOrganizer: form.revealToOrganizer,
      showGroupHints: form.showGroupHints,
      budget: parsedBudget.budget,
    })

    await router.push(`/events/${response.event.id}`)
  } catch (problem) {
    if (problem instanceof ApiError) {
      formError.value = problem.message
      fieldErrors.value = problem.fields ?? {}
    } else {
      formError.value = 'Não foi possível criar o evento.'
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="container page narrow">
    <RouterLink to="/dashboard" class="back-link">← Todos os eventos</RouterLink>
    <div class="create-heading">
      <div>
        <p class="eyebrow">Novo evento</p>
        <h1>Criar um Amigo Secreto</h1>
      </div>
      <BrandArt variant="tag" size="small" />
    </div>

    <form class="card form" novalidate @submit.prevent="submit">
      <p v-if="formError" class="alert alert-danger" role="alert">{{ formError }}</p>

      <div class="field">
        <label for="title">Título do evento</label>
        <input
          id="title"
          v-model="form.title"
          type="text"
          maxlength="120"
          required
          autocomplete="off"
        />
        <p v-if="fieldErrors.title" class="field-error" role="alert">{{ fieldErrors.title }}</p>
      </div>

      <div class="field">
        <label for="description">Descrição <span class="muted">(opcional)</span></label>
        <textarea id="description" v-model="form.description" rows="3" maxlength="2000"></textarea>
        <p v-if="fieldErrors.description" class="field-error" role="alert">
          {{ fieldErrors.description }}
        </p>
      </div>

      <div class="field">
        <label for="location">Local</label>
        <input id="location" v-model="form.location" type="text" maxlength="200" required />
        <p v-if="fieldErrors.location" class="field-error" role="alert">
          {{ fieldErrors.location }}
        </p>
      </div>

      <div class="field">
        <label for="timezone">Fuso horário do evento</label>
        <input
          id="timezone"
          v-model="form.timezone"
          list="timezone-options"
          type="text"
          required
          autocomplete="off"
        />
        <datalist id="timezone-options">
          <option v-for="zone in zoneSuggestions" :key="zone" :value="zone" />
        </datalist>
        <p v-if="fieldErrors.timezone" class="field-error" role="alert">
          {{ fieldErrors.timezone }}
        </p>
      </div>

      <div class="field-grid">
        <div class="field">
          <label for="starts-at">Data e hora do evento</label>
          <input id="starts-at" v-model="form.startsAtLocal" type="datetime-local" required />
          <p v-if="fieldErrors.startsAtLocal" class="field-error" role="alert">
            {{ fieldErrors.startsAtLocal }}
          </p>
        </div>

        <div class="field">
          <label for="deadline">Prazo para aceitar convites</label>
          <input id="deadline" v-model="form.deadlineLocal" type="datetime-local" required />
          <p v-if="fieldErrors.deadlineLocal" class="field-error" role="alert">
            {{ fieldErrors.deadlineLocal }}
          </p>
        </div>
      </div>

      <div class="field field-inline">
        <input id="reveal" v-model="form.revealToOrganizer" type="checkbox" class="checkbox" />
        <label for="reveal">Ver o mapa completo de atribuições após o sorteio</label>
      </div>

      <div class="field field-inline">
        <input
          id="show-group-hints"
          v-model="form.showGroupHints"
          type="checkbox"
          class="checkbox"
        />
        <label for="show-group-hints">Mostrar as pistas do grupo para os participantes</label>
      </div>

      <section class="gift-card form-section" aria-labelledby="budget-heading">
        <p class="eyebrow">Regras do presente</p>
        <h2 id="budget-heading">Faixa de valores (opcional)</h2>

        <div class="field-grid">
          <div class="field">
            <label for="budget-min">Valor mínimo (R$)</label>
            <input
              id="budget-min"
              v-model="form.budgetMin"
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
              v-model="form.budgetMax"
              type="text"
              inputmode="decimal"
              placeholder="100,00"
              autocomplete="off"
            />
          </div>
        </div>

        <p
          v-if="
            fieldErrors.budgetMax ||
            fieldErrors['budget.maxMinor'] ||
            fieldErrors.budgetMin ||
            fieldErrors['budget.minMinor']
          "
          class="field-error"
          role="alert"
        >
          {{
            fieldErrors.budgetMax ||
            fieldErrors['budget.maxMinor'] ||
            fieldErrors.budgetMin ||
            fieldErrors['budget.minMinor']
          }}
        </p>
      </section>

      <div class="form-actions">
        <button type="submit" class="btn btn-primary" :disabled="submitting">
          {{ submitting ? 'Criando…' : 'Criar evento' }}
        </button>
        <RouterLink to="/dashboard" class="btn btn-ghost">Cancelar</RouterLink>
      </div>
    </form>
  </div>
</template>
