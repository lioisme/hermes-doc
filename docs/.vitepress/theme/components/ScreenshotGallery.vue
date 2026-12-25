<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useData, withBase } from 'vitepress'
import { SITE } from '../../data/site'
import { PUBLIC_SHOTS, type Shot } from '../../data/shots'

const props = withDefaults(
  defineProps<{ tabs: string[]; captions: string[]; note: string; shots?: Shot[] }>(),
  { shots: () => PUBLIC_SHOTS },
)

const { isDark } = useData()
const galleryId = useId()
const active = ref(0)
const current = computed(() => props.shots[active.value] || props.shots[0])
const currentSrc = computed(() => withBase(isDark.value && current.value.dark ? current.value.dark : current.value.src))

watch(
  () => props.shots,
  () => {
    active.value = 0
  },
)

function onKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()
  const step = event.key === 'ArrowRight' ? 1 : -1
  active.value = (active.value + step + props.tabs.length) % props.tabs.length
  document.getElementById(`${galleryId}-tab-${active.value}`)?.focus()
}
</script>

<template>
  <div class="hr-gallery">
    <div class="hr-gallery__tabs" role="tablist" aria-label="Screenshots" @keydown="onKey">
      <button
        v-for="(tab, i) in tabs"
        :id="`${galleryId}-tab-${i}`"
        :key="tab"
        type="button"
        role="tab"
        :aria-selected="active === i"
        :aria-controls="`${galleryId}-panel`"
        :tabindex="active === i ? 0 : -1"
        :class="{ 'is-active': active === i }"
        @click="active = i"
      >
        {{ tab }}
      </button>
    </div>

    <div
      :id="`${galleryId}-panel`"
      class="hr-gallery__panel"
      role="tabpanel"
      :aria-labelledby="`${galleryId}-tab-${active}`"
    >
      <div class="hr-gallery__frame">
        <div class="hr-gallery__chrome">
          <span class="hr-gallery__dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="hr-gallery__url" aria-hidden="true">{{ current.label }}</span>
          <a
            class="hr-gallery__expand"
            :href="currentSrc"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open full screenshot"
            title="Open full screenshot"
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
              <path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5" />
            </svg>
          </a>
        </div>
        <a :href="SITE.demo" target="_blank" rel="noopener noreferrer" class="hr-gallery__link">
          <img
            :src="currentSrc"
            :width="current.width"
            :height="current.height"
            :alt="captions[active]"
            loading="eager"
            decoding="async"
          />
        </a>
      </div>
      <p class="hr-gallery__caption">{{ captions[active] }}</p>
    </div>

    <p class="hr-gallery__note">{{ note }}</p>
  </div>
</template>
