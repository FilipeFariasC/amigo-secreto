<script setup lang="ts">
import { nextTick, ref } from 'vue'

import type { MyAssignment } from '@shared/types'

import BrandArt from './BrandArt.vue'
import UserAvatar from './UserAvatar.vue'

defineProps<{ assignment: MyAssignment }>()

const revealed = ref(false)
const revealRegion = ref<HTMLElement | null>(null)

const openEnvelope = async (): Promise<void> => {
  revealed.value = true
  await nextTick()
  revealRegion.value?.focus()
}
</script>

<template>
  <section class="card assignment-card" aria-labelledby="assignment-heading">
    <h2 id="assignment-heading">Seu amigo secreto</h2>

    <div v-if="!revealed" class="sealed-envelope">
      <BrandArt variant="envelope" size="large" />
      <p class="muted">O sorteio já aconteceu. Seu envelope está selado e só abre para você.</p>
      <button type="button" class="btn btn-primary" @click="openEnvelope">
        Abrir meu amigo secreto
      </button>
    </div>

    <div
      v-else
      ref="revealRegion"
      class="assignment-reveal reveal-open"
      role="region"
      aria-label="Seu amigo secreto revelado"
      tabindex="-1"
    >
      <p class="muted">Seu amigo secreto é</p>
      <div class="assignment-person">
        <UserAvatar
          :name="assignment.receiverName"
          :picture-url="assignment.receiverPictureUrl"
          size="large"
        />
        <p class="assignment-name">{{ assignment.receiverName }}</p>
      </div>
      <p class="muted small">
        O segredo fica entre a gente. Os outros participantes veem apenas o próprio amigo secreto.
      </p>

      <div class="recipient-hint">
        <h3>Pista de {{ assignment.receiverName }}</h3>
        <p v-if="assignment.receiverWishlist" class="wishlist-text">
          {{ assignment.receiverWishlist }}
        </p>
        <p v-else class="muted small">
          Sem pista por enquanto. Combine com o grupo ou pergunte com discrição.
        </p>
      </div>
    </div>
  </section>
</template>
