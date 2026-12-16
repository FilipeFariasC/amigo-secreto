<script setup lang="ts">
import { computed } from 'vue'

type ArtVariant = 'gift' | 'envelope' | 'tag'

const props = withDefaults(
  defineProps<{ variant: ArtVariant; size?: 'small' | 'medium' | 'large' }>(),
  { size: 'medium' },
)

const SOURCES: Record<ArtVariant, { src: string; width: number; height: number }> = {
  gift: { src: '/brand/box.svg', width: 320, height: 240 },
  envelope: { src: '/brand/envelope.svg', width: 320, height: 220 },
  tag: { src: '/brand/tag.svg', width: 240, height: 200 },
}

const asset = computed(() => SOURCES[props.variant])
</script>

<template>
  <img
    class="brand-art"
    :class="`brand-art-${size}`"
    :src="asset.src"
    :width="asset.width"
    :height="asset.height"
    alt=""
    aria-hidden="true"
  />
</template>
