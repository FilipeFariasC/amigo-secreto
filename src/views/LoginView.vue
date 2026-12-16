<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import BrandMark from '../components/BrandMark.vue'
import { api, ApiError, googleLoginUrl } from '../lib/api'
import { localReturnTo } from '../lib/navigation'
import { config, currentUser, refreshMe } from '../lib/session'

const route = useRoute()
const router = useRouter()

const returnTo = localReturnTo(route.query.returnTo)
const googleHref = googleLoginUrl(returnTo)

const devEmail = ref('organizador@example.com')
const devName = ref('Organizador de teste')
const busy = ref(false)
const error = ref<string | null>(null)

const errorMessage = (): string | null => {
  if (route.query.error === 'google_denied') return 'O login com Google foi cancelado.'
  if (route.query.error) return 'Falha ao entrar. Tente novamente.'
  return null
}

const signInWithDevUser = async (): Promise<void> => {
  busy.value = true
  error.value = null

  try {
    await api.devLogin({ email: devEmail.value, name: devName.value })
    await refreshMe()
    await router.push(returnTo)
  } catch (problem) {
    error.value = problem instanceof ApiError ? problem.message : 'Falha ao entrar.'
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  if (route.query.error) error.value = errorMessage()
  if (currentUser.value) void router.replace(returnTo)
})
</script>

<template>
  <div class="auth-layout">
    <div class="auth-card card">
      <div class="auth-brand">
        <BrandMark size="large" />
        <div>
          <p class="eyebrow">Entre no grupo</p>
          <h1>Amigo Secreto</h1>
        </div>
      </div>
      <p class="muted">
        Seu grupo está esperando. Entre com o Google para abrir o envelope e combinar a surpresa.
      </p>

      <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>

      <a v-if="config?.googleLoginEnabled" :href="googleHref" class="btn btn-primary btn-block">
        Continuar com Google
      </a>
      <p v-else-if="!config?.devLoginEnabled" class="alert alert-warning" role="alert">
        O login não está configurado neste ambiente. Contate o operador.
      </p>
      <p v-else class="hint">
        O login com Google não está configurado localmente. Use o login de desenvolvimento abaixo.
      </p>
      <p class="hint center">
        Seu nome e sua foto do Google são exibidos ao grupo. O e-mail só aparece nos registros de
        convite do organizador.
      </p>

      <template v-if="config?.devLoginEnabled">
        <hr />
        <p class="eyebrow">Desenvolvimento local</p>
        <form class="form" @submit.prevent="signInWithDevUser">
          <div class="field">
            <label for="dev-email">E-mail</label>
            <input id="dev-email" v-model="devEmail" type="email" autocomplete="off" required />
          </div>
          <div class="field">
            <label for="dev-name">Nome de exibição</label>
            <input id="dev-name" v-model="devName" type="text" autocomplete="off" required />
          </div>
          <button type="submit" class="btn btn-secondary btn-block" :disabled="busy">
            {{ busy ? 'Entrando…' : 'Entrar como usuário de teste' }}
          </button>
        </form>
      </template>

      <p class="hint center">
        <RouterLink to="/">Voltar ao início</RouterLink>
      </p>
    </div>
  </div>
</template>
