<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'

import AppHeader from './components/AppHeader.vue'
import { bootstrapError, currentUser } from './lib/session'
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <AppHeader v-if="currentUser" />
  <div v-if="bootstrapError" class="container">
    <p class="alert alert-warning" role="alert">{{ bootstrapError }}</p>
  </div>
  <main id="main" class="app-main">
    <RouterView />
  </main>
  <footer class="app-footer container">
    <p>
      Secret Santa · private by default ·
      <RouterLink to="/">Dashboard</RouterLink>
    </p>
  </footer>
</template>
