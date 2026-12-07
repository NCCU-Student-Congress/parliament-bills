<!-- pages/login/set-password.vue -->
<script setup lang="ts">
  import { ref } from 'vue';
  import { useRoute } from 'vue-router';
  import { SITE_CONFIG } from '~/utils/constants.js';

  const MIN_PASSWORD_LENGTH = 8;
  const MAX_PASSWORD_LENGTH = 128;

  // The token is in this page's URL, so never send it to other sites as a referrer.
  useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] });

  const route = useRoute();
  const token = route.query.token?.toString() ?? '';
  const password = ref('');
  const confirmation = ref('');
  const errorMessage = ref(token ? '' : '設定密碼連結不正確，請重新申請。');
  const isLoading = ref(false);

  const handleSubmit = async () => {
    errorMessage.value = '';

    if (password.value !== confirmation.value) {
      errorMessage.value = '兩次輸入的密碼不一致。';
      return;
    }

    isLoading.value = true;

    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password.value }),
      });

      if (response.ok) {
        // Keep the button busy until the browser has left this page.
        window.location.replace('/login?passwordSet=1');
        return;
      }

      const data = await response.json().catch(() => null);
      if (data?.code === 'PASSWORD_TOO_SHORT') {
        errorMessage.value = `密碼至少需要 ${MIN_PASSWORD_LENGTH} 個字元。`;
      } else if (data?.code === 'PASSWORD_TOO_LONG') {
        errorMessage.value = `密碼不可超過 ${MAX_PASSWORD_LENGTH} 個字元。`;
      } else if (data?.code === 'INVALID_TOKEN') {
        errorMessage.value = '設定密碼連結已失效，請重新申請。';
      } else {
        errorMessage.value = '密碼設定失敗，請稍後再試。';
      }
    } catch (error) {
      console.error('密碼設定失敗:', error);
      errorMessage.value = '網路錯誤或伺服器無回應，請稍後再試。';
    }

    isLoading.value = false;
  };
</script>

<template>
  <section class="mx-auto w-full max-w-md">
    <div
      class="rounded-xl border border-[#dcdce2] border-t-4 border-t-primary bg-white p-5 shadow-[0_10px_40px_rgba(0,0,36,0.06)] sm:p-8"
    >
      <p class="mb-2 text-sm font-black text-[#e60012] sm:mb-3">{{ SITE_CONFIG.fullName }}</p>
      <h1 class="text-2xl font-black leading-tight text-[#12122b] sm:text-3xl">設定密碼</h1>
      <p class="mt-3 text-sm font-bold leading-relaxed text-[#5a5a70] sm:mt-4 sm:text-base">
        請設定議案系統的登入密碼，至少 {{ MIN_PASSWORD_LENGTH }} 個字元。
      </p>

      <form @submit.prevent="handleSubmit" class="mt-6 space-y-4 sm:mt-8 sm:space-y-6">
        <div>
          <label for="password" class="mb-1.5 block text-sm font-black text-[#12122b]"
            >新密碼</label
          >
          <input
            type="password"
            id="password"
            v-model="password"
            required
            :minlength="MIN_PASSWORD_LENGTH"
            :maxlength="MAX_PASSWORD_LENGTH"
            autocomplete="new-password"
            class="w-full px-4 py-2.5 disabled:opacity-60 sm:py-3"
            :disabled="isLoading || !token"
          />
        </div>

        <div>
          <label for="confirmation" class="mb-1.5 block text-sm font-black text-[#12122b]">
            再次輸入新密碼
          </label>
          <input
            type="password"
            id="confirmation"
            v-model="confirmation"
            required
            autocomplete="new-password"
            class="w-full px-4 py-2.5 disabled:opacity-60 sm:py-3"
            :disabled="isLoading || !token"
          />
        </div>

        <LoadingButton
          type="submit"
          :loading="isLoading"
          :disabled="!token"
          loading-label="設定中"
          class="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
        >
          設定密碼
        </LoadingButton>

        <p
          v-if="errorMessage"
          role="alert"
          class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {{ errorMessage }}
        </p>
      </form>

      <div class="mt-6 border-t border-[#dcdce2] pt-4 text-sm sm:mt-8 sm:pt-5">
        <NuxtLink
          to="/login/forgot"
          class="font-bold text-primary hover:text-[#e60012] hover:underline"
        >
          重新申請設定密碼連結
        </NuxtLink>
      </div>
    </div>
  </section>
</template>
