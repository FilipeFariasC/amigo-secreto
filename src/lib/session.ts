import { computed, ref } from 'vue'

import type { AppConfig, PublicUser } from '@shared/types'

import { api } from './api'

export const config = ref<AppConfig | null>(null)
export const currentUser = ref<PublicUser | null>(null)
export const bootstrapped = ref(false)
export const bootstrapError = ref<string | null>(null)

export const isAuthenticated = computed(() => currentUser.value !== null)

export const bootstrap = async (): Promise<void> => {
  try {
    config.value = await api.config()
  } catch {
    config.value = null
    bootstrapError.value =
      'Não foi possível conectar a aplicação à API. Atualize a página para tentar novamente.'
    bootstrapped.value = true
    return
  }

  try {
    const me = await api.me()
    currentUser.value = me.user
  } catch {
    currentUser.value = null
  } finally {
    bootstrapped.value = true
  }
}

export const refreshMe = async (): Promise<void> => {
  try {
    const me = await api.me()
    currentUser.value = me.user
  } catch {
    currentUser.value = null
  }
}

export const signOut = async (): Promise<void> => {
  try {
    await api.logout()
  } finally {
    currentUser.value = null
  }
}

/** Only same-site absolute paths are accepted for post-login navigation. */
export const localReturnTo = (value: unknown): string => {
  if (typeof value !== 'string') return '/'
  if (!value.startsWith('/') || value.startsWith('//')) return '/'
  return value
}
