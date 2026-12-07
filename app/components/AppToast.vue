<template>
  <div class="toast-region" role="region" aria-label="通知">
    <Transition name="toast" @after-enter="startTimer">
      <div
        v-if="toast"
        ref="toastElement"
        :key="toast.id"
        popover="manual"
        class="toast"
        :class="`toast-${toast.tone}`"
        @pointerenter="pause"
        @pointerleave="resume"
        @focusin="pause"
        @focusout="resume"
      >
        <span class="toast-message">{{ toast.message }}</span>
        <button class="toast-close" type="button" aria-label="關閉通知" @click="dismiss">
          <XMarkIcon class="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </Transition>
  </div>
  <p class="toast-live" aria-live="polite">{{ liveMessage }}</p>
</template>

<script setup lang="ts">
  import { XMarkIcon } from '@heroicons/vue/24/outline';

  type Tone = 'info' | 'success' | 'error';

  const DEFAULT_DURATION = 4000;
  // Errors usually ask for follow-up, so they stay until closed.
  const durationFor = (tone: Tone) => (tone === 'error' ? 0 : DEFAULT_DURATION);

  const toast = ref<{ id: number; message: string; tone: Tone; duration: number } | null>(null);
  const toastElement = ref<HTMLElement | null>(null);
  const liveMessage = ref('');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let remaining = 0;
  let startedAt = 0;
  let nextId = 0;

  // A newer message replaces the current one instead of stacking.
  async function show(message: string, tone: Tone = 'info', duration = durationFor(tone)) {
    clearTimeout(timer);
    toast.value = { id: ++nextId, message, tone, duration };
    remaining = duration;
    announce(message);
    await nextTick();
    // Top layer where supported; elsewhere the fixed styles below still place it.
    const element = toastElement.value as (HTMLElement & { showPopover?: () => void }) | null;
    if (element?.showPopover && !element.matches(':popover-open')) element.showPopover();
  }

  function announce(message: string) {
    const doc = document as Document & { ariaNotify?: (text: string) => void };
    if (doc.ariaNotify) {
      doc.ariaNotify(message);
      return;
    }
    liveMessage.value = '';
    setTimeout(() => (liveMessage.value = message), 50);
  }

  function startTimer() {
    if (!toast.value || remaining <= 0) return;
    clearTimeout(timer);
    startedAt = Date.now();
    timer = setTimeout(dismiss, remaining);
  }

  // Reading or reaching the close button keeps the message up.
  function pause() {
    if (!timer) return;
    clearTimeout(timer);
    timer = undefined;
    remaining = Math.max(remaining - (Date.now() - startedAt), 1000);
  }

  function resume(event: Event) {
    const next = (event as FocusEvent).relatedTarget as Node | null;
    if (next && toastElement.value?.contains(next)) return;
    if (toastElement.value?.matches(':hover, :focus-within')) return;
    startTimer();
  }

  function dismiss() {
    clearTimeout(timer);
    timer = undefined;
    toast.value = null;
  }

  onBeforeUnmount(() => clearTimeout(timer));

  defineExpose({ show, dismiss });
</script>

<style scoped>
  .toast {
    /* Overrides the popover's centred defaults with a bottom-centre placement. */
    position: fixed;
    inset: auto 0 1.5rem;
    z-index: 70;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: fit-content;
    max-width: min(32rem, calc(100% - 2rem));
    margin: 0 auto;
    overflow: visible;
    border: 0;
    border-radius: 10px;
    padding: 0.75rem 0.5rem 0.75rem 1rem;
    color: #fff;
    font-size: 0.925rem;
    font-weight: 750;
    line-height: 1.5;
    box-shadow: 0 12px 32px rgba(0, 0, 36, 0.28);
  }

  .toast-info {
    background: #000024;
  }

  .toast-success {
    background: #15803d;
  }

  .toast-error {
    background: #b91c1c;
  }

  .toast-message {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .toast-close {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    min-width: 2rem;
    min-height: 2rem;
    border-radius: 999px;
    color: inherit;
    opacity: 0.8;
  }

  .toast-close:hover,
  .toast-close:focus-visible {
    background: rgba(255, 255, 255, 0.18);
    opacity: 1;
  }

  .toast-close:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 1px;
  }

  @media (pointer: coarse) {
    .toast-close {
      min-width: 2.75rem;
      min-height: 2.75rem;
    }
  }

  .toast-enter-active,
  .toast-leave-active {
    transition:
      opacity 0.25s ease,
      translate 0.25s ease;
  }

  .toast-enter-from,
  .toast-leave-to {
    opacity: 0;
    translate: 0 0.5rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .toast-enter-active,
    .toast-leave-active {
      transition: opacity 0.2s linear;
    }

    .toast-enter-from,
    .toast-leave-to {
      translate: none;
    }
  }

  .toast-live {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media print {
    .toast-region {
      display: none;
    }
  }
</style>
