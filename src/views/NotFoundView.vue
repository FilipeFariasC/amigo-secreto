<script setup lang="ts">
import BrandArt from '../components/BrandArt.vue'
</script>

<template>
  <div class="container page narrow">
    <div class="card empty-state">
      <BrandArt variant="tag" size="medium" />
      <h1>Página não encontrada</h1>
      <p class="muted">Este link pode estar incorreto ou a página mudou.</p>
      <RouterLink to="/" class="btn btn-primary">Voltar ao início</RouterLink>
    </div>
  </div>
</template>
