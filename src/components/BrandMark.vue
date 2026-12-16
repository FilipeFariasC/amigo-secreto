<script setup lang="ts">
withDefaults(defineProps<{ size?: 'small' | 'medium' | 'large' }>(), {
  size: 'medium',
})
</script>

<template>
  <picture class="brand-mark" :class="`brand-mark-${size}`">
    <source srcset="/brand/amigo-secreto-logo.webp" type="image/webp" />
    <img src="/brand/amigo-secreto-logo.png" alt="" aria-hidden="true" width="512" height="512" />
  </picture>
</template>
