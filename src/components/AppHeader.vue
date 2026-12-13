<script setup lang="ts">
import { useRouter } from 'vue-router'

import UserAvatar from './UserAvatar.vue'
import { currentUser, signOut } from '../lib/session'

const router = useRouter()

const handleLogout = async (): Promise<void> => {
  await signOut()
  await router.push({ name: 'login' })
}
</script>

<template>
  <header class="app-header">
    <div class="container app-header-inner">
      <RouterLink to="/" class="brand" aria-label="Secret Santa home">
        <span class="brand-mark" aria-hidden="true">🎁</span>
        <span class="brand-name">Secret Santa</span>
      </RouterLink>

      <nav v-if="currentUser" class="header-nav" aria-label="Account">
        <RouterLink to="/events/new" class="btn btn-ghost btn-small">New event</RouterLink>
        <span class="header-user">
          <UserAvatar :name="currentUser.name" :picture-url="currentUser.pictureUrl" size="small" />
          <span class="header-user-name">{{ currentUser.name }}</span>
        </span>
        <button type="button" class="btn btn-ghost btn-small" @click="handleLogout">
          Sign out
        </button>
      </nav>
    </div>
  </header>
</template>
