<script setup lang="ts">
withDefaults(defineProps<{ size?: 'small' | 'medium' | 'large' }>(), {
  size: 'medium',
})
</script>

<template>
  <img
    class="brand-mark"
    :class="`brand-mark-${size}`"
    src="/brand/mark.svg"
    alt=""
    aria-hidden="true"
    width="64"
    height="64"
  />
</template>
