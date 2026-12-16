<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'

import AppHeader from './components/AppHeader.vue'
import BrandMark from './components/BrandMark.vue'
import { bootstrapError, currentUser } from './lib/session'
</script>

<template>
  <a class="skip-link" href="#main">Pular para o conteúdo</a>
  <AppHeader />
  <div v-if="bootstrapError" class="container">
    <p class="alert alert-warning" role="alert">{{ bootstrapError }}</p>
  </div>
  <main id="main" class="app-main">
    <RouterView v-slot="{ Component }">
      <Transition name="page-fade" mode="out-in">
        <component :is="Component" />
      </Transition>
    </RouterView>
  </main>
  <footer class="app-footer container">
    <div class="footer-brand">
      <BrandMark size="small" />
      <span>Amigo Secreto · amizade é tudo · © 2026 Filipe Farias Chagas</span>
    </div>
    <p class="footer-links">
      <RouterLink to="/">Início</RouterLink> ·
      <RouterLink v-if="currentUser" to="/painel">Painel</RouterLink>
      <template v-if="currentUser"> · </template>
      <RouterLink to="/privacidade">Política de Privacidade</RouterLink> ·
      <RouterLink to="/termos">Termos de Serviço</RouterLink>
    </p>
  </footer>
</template>
