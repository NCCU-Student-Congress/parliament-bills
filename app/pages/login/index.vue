<!-- pages/login/index.vue -->
<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { useRoute } from 'vue-router';
  import { getSafeRedirectPath } from '~~/shared/utils/redirect';
  import { SITE_CONFIG } from '~/utils/constants.js';

  const BYPASS_ADMIN_INPUT = 'admin';

  const email = ref('');
  const password = ref('');
  const errorMessage = ref('');
  const isLoading = ref(false);
  const route = useRoute();
  const turnstile = useTurnstile('login');
  const turnstileContainer = turnstile.container;
  const passwordSet = route.query.passwordSet === '1';
  // The local bypass signs in as the development admin without a password; the server refuses it
  // anywhere but localhost.
  const isBypassInput = computed(() => email.value.trim().toLowerCase() === BYPASS_ADMIN_INPUT);

  function getErrorMessage(status: number, data: { code?: unknown; message?: unknown } | null) {
    if (data?.code === 'INVALID_EMAIL_OR_PASSWORD') return '信箱或密碼錯誤。';
    if (data?.code === 'ACCOUNT_LOCKED' || data?.code === 'TURNSTILE_FAILED') {
      return String(data.message);
    }
    if (status === 429) return '嘗試次數過多，請稍後再試。';
    return '登入失敗，請稍後再試。';
  }

  const handleLogin = async () => {
    errorMessage.value = '';
    isLoading.value = true;

    try {
      const response = isBypassInput.value
        ? await fetch('/api/auth/dev/sign-in', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          })
        : await fetch('/api/auth/sign-in/email', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json',
              'X-Turnstile-Token': turnstile.token.value,
            },
            body: JSON.stringify({ email: email.value.trim(), password: password.value }),
          });

      const data = await response.json().catch(() => null);

      if (response.ok) {
        sessionStorage.setItem('secretariat_authenticated', 'true');
        const fallback =
          data?.user?.permissionRole === 'secretariat_admin' ? '/admin' : '/sessions';
        // Keep the button busy until the browser has left this page.
        window.location.replace(getSafeRedirectPath(route.query.redirect?.toString(), fallback));
        return;
      }

      errorMessage.value = getErrorMessage(response.status, data);
    } catch (error) {
      console.error('登入請求失敗:', error);
      errorMessage.value = '網路錯誤或伺服器無回應，請稍後再試。';
    }

    isLoading.value = false;
    turnstile.reset();
  };
</script>

<template>
  <section class="mx-auto w-full max-w-md">
    <div
      class="rounded-xl border border-[#dcdce2] border-t-4 border-t-primary bg-white p-5 shadow-[0_10px_40px_rgba(0,0,36,0.06)] sm:p-8"
    >
      <p class="mb-2 text-sm font-black text-[#e60012] sm:mb-3">{{ SITE_CONFIG.fullName }}</p>
      <h1 class="text-2xl font-black leading-tight text-[#12122b] sm:text-3xl">系統登入</h1>
      <p class="mt-3 text-sm font-bold leading-relaxed text-[#5a5a70] sm:mt-4 sm:text-base">
        請輸入已登錄的人員信箱與密碼。第一次使用請先依歡迎信設定密碼。
      </p>

      <p
        v-if="passwordSet"
        role="status"
        class="mt-4 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
      >
        密碼已設定，請使用新密碼登入。
      </p>

      <form @submit.prevent="handleLogin" class="mt-6 space-y-4 sm:mt-8 sm:space-y-6">
        <div>
          <label for="email" class="mb-1.5 block text-sm font-black text-[#12122b]">人員信箱</label>
          <input
            type="text"
            id="email"
            v-model="email"
            required
            inputmode="email"
            autocomplete="username"
            class="w-full px-4 py-2.5 disabled:opacity-60 sm:py-3"
            placeholder="name@example.com"
            :disabled="isLoading"
          />
        </div>

        <div>
          <div class="mb-1.5 flex items-baseline justify-between gap-3">
            <label for="password" class="block text-sm font-black text-[#12122b]">密碼</label>
            <NuxtLink
              to="/login/set-password"
              class="text-sm font-bold text-primary hover:text-[#e60012] hover:underline"
            >
              忘記密碼／首次設定
            </NuxtLink>
          </div>
          <input
            type="password"
            id="password"
            v-model="password"
            :required="!isBypassInput"
            autocomplete="current-password"
            class="w-full px-4 py-2.5 disabled:opacity-60 sm:py-3"
            :disabled="isLoading"
          />
        </div>

        <div ref="turnstileContainer" class="min-h-[65px]"></div>

        <LoadingButton
          type="submit"
          :loading="isLoading"
          loading-label="登入中"
          class="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
        >
          登入
        </LoadingButton>

        <p
          v-if="errorMessage || turnstile.loadError.value"
          role="alert"
          class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {{ errorMessage || turnstile.loadError.value }}
        </p>
      </form>

      <div class="mt-6 border-t border-[#dcdce2] pt-4 text-sm sm:mt-8 sm:pt-5">
        <NuxtLink to="/" class="font-bold text-primary hover:text-[#e60012] hover:underline">
          返回首頁
        </NuxtLink>
      </div>
    </div>
  </section>
</template>
