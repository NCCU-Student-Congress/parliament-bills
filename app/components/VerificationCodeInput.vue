<template>
  <input
    ref="input"
    :id="id"
    v-model="code"
    type="text"
    required
    inputmode="numeric"
    autocomplete="one-time-code"
    :pattern="`\\d{${VERIFICATION_CODE_LENGTH}}`"
    :maxlength="VERIFICATION_CODE_LENGTH + 4"
    class="w-full px-4 py-2.5 text-center font-mono text-2xl tracking-[0.4em] disabled:opacity-60 sm:py-3"
    placeholder="000000"
    :disabled="disabled"
  />
</template>

<script setup lang="ts">
  import { ref, watch } from 'vue';
  import { VERIFICATION_CODE_LENGTH } from '~/utils/constants.js';

  defineProps<{ id: string; disabled?: boolean }>();
  const emit = defineEmits<{ complete: [] }>();
  const code = defineModel<string>({ required: true });
  const input = ref<HTMLInputElement | null>(null);

  const toCodeDigits = (value: string) =>
    value.replace(/\D/g, '').slice(0, VERIFICATION_CODE_LENGTH);

  // Pasted or autofilled codes may carry spaces or dashes; a full code is reported right away.
  watch(code, (value, previous) => {
    const digits = toCodeDigits(value);
    if (digits !== value) code.value = digits;
    // Compare digits on both sides, so the cleanup above does not report the code twice.
    if (
      digits.length === VERIFICATION_CODE_LENGTH &&
      toCodeDigits(previous ?? '').length < VERIFICATION_CODE_LENGTH
    ) {
      emit('complete');
    }
  });

  defineExpose({ focus: () => input.value?.focus() });
</script>
