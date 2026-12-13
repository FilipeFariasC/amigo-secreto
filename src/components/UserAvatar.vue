<script setup lang="ts">
import { computed, ref } from 'vue'

import { initials } from '../lib/format'

const props = withDefaults(
  defineProps<{
    name: string
    pictureUrl?: string | null
    size?: 'small' | 'medium' | 'large'
  }>(),
  { pictureUrl: null, size: 'medium' },
)

const failed = ref(false)

const showImage = computed(() => Boolean(props.pictureUrl) && !failed.value)
</script>

<template>
  <span class="avatar" :class="`avatar-${size}`" aria-hidden="true">
    <img
      v-if="showImage"
      :src="pictureUrl ?? ''"
      alt=""
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <span v-else class="avatar-initials">{{ initials(name) }}</span>
  </span>
</template>
