<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'

import BrandMark from './BrandMark.vue'
import UserAvatar from './UserAvatar.vue'
import { currentUser, signOut } from '../lib/session'

const route = useRoute()
const router = useRouter()

const handleLogout = async (): Promise<void> => {
  await signOut()
  await router.push({ name: 'home' })
}
</script>

<template>
  <header class="app-header">
    <div class="container app-header-inner">
      <RouterLink to="/" class="brand" aria-label="Amigo Secreto — início">
        <BrandMark size="small" />
        <span class="brand-name">Amigo Secreto</span>
      </RouterLink>

      <nav v-if="currentUser" class="header-nav" aria-label="Conta">
        <RouterLink to="/dashboard" class="btn btn-ghost btn-small">Painel</RouterLink>
        <RouterLink to="/events/new" class="btn btn-ghost btn-small">Novo evento</RouterLink>
        <span class="header-user">
          <UserAvatar :name="currentUser.name" :picture-url="currentUser.pictureUrl" size="small" />
          <span class="header-user-name">{{ currentUser.name }}</span>
        </span>
        <button type="button" class="btn btn-ghost btn-small" @click="handleLogout">Sair</button>
      </nav>
      <RouterLink v-else-if="route.name !== 'login'" to="/login" class="btn btn-primary btn-small">
        Entrar
      </RouterLink>
    </div>
  </header>
</template>
