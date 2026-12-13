<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { api, ApiError, googleLoginUrl } from '../lib/api'
import { config, currentUser, localReturnTo, refreshMe } from '../lib/session'

const route = useRoute()
const router = useRouter()

const returnTo = localReturnTo(route.query.returnTo)
const googleHref = googleLoginUrl(returnTo)

const devEmail = ref('organizer@example.com')
const devName = ref('Test Organizer')
const busy = ref(false)
const error = ref<string | null>(null)

const errorMessage = (): string | null => {
  if (route.query.error === 'google_denied') return 'Google sign-in was cancelled.'
  if (route.query.error) return 'Sign-in failed. Please try again.'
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
    error.value = problem instanceof ApiError ? problem.message : 'Sign-in failed.'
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
        <span class="auth-mark" aria-hidden="true">🎅</span>
        <h1>Secret Santa</h1>
      </div>
      <p class="muted">
        Organize your group's gift exchange without spoiling the surprise. Sign in with Google to
        continue.
      </p>

      <p v-if="error" class="alert alert-danger" role="alert">{{ error }}</p>

      <a v-if="config?.googleLoginEnabled" :href="googleHref" class="btn btn-primary btn-block">
        Continue with Google
      </a>
      <p v-else-if="!config?.devLoginEnabled" class="alert alert-warning" role="alert">
        Sign-in is not configured for this environment. Contact the operator.
      </p>
      <p v-else class="hint">
        Google sign-in is not configured locally. Use the development sign-in below.
      </p>
      <p class="hint center">
        Your Google name and profile photo are shown to the group. Email is only visible to the
        organizer's invitation records.
      </p>

      <template v-if="config?.devLoginEnabled">
        <hr />
        <p class="eyebrow">Local development</p>
        <form class="form" @submit.prevent="signInWithDevUser">
          <div class="field">
            <label for="dev-email">Email</label>
            <input id="dev-email" v-model="devEmail" type="email" autocomplete="off" required />
          </div>
          <div class="field">
            <label for="dev-name">Display name</label>
            <input id="dev-name" v-model="devName" type="text" autocomplete="off" required />
          </div>
          <button type="submit" class="btn btn-secondary btn-block" :disabled="busy">
            {{ busy ? 'Signing in…' : 'Sign in as a test user' }}
          </button>
        </form>
      </template>

      <p class="hint center">
        <RouterLink to="/">Back to home</RouterLink>
      </p>
    </div>
  </div>
</template>
