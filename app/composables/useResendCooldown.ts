import { computed, onBeforeUnmount, ref } from 'vue';

// Counts down the wait before another code may be sent. Code requests share a rate limit, so the
// send button waits between them instead of running into it.
export function useResendCooldown(seconds = 60) {
  const until = ref(0);
  const now = ref(Date.now());
  let timer: ReturnType<typeof setInterval> | undefined;

  const remaining = computed(() => Math.max(0, Math.ceil((until.value - now.value) / 1000)));

  function start() {
    until.value = Date.now() + seconds * 1000;
    now.value = Date.now();
    clearInterval(timer);
    timer = setInterval(() => {
      now.value = Date.now();
      if (remaining.value === 0) clearInterval(timer);
    }, 1000);
  }

  onBeforeUnmount(() => clearInterval(timer));

  return { remaining, start };
}
