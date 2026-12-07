<!-- pages/login/set-password.vue -->
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
  import { useRoute } from 'vue-router';
  import { SITE_CONFIG } from '~/utils/constants.js';

  const MIN_PASSWORD_LENGTH = 8;
  const MAX_PASSWORD_LENGTH = 128;
  const CODE_LENGTH = 6;
  const RESEND_COOLDOWN_SECONDS = 60;

  type Step = 'email' | 'code' | 'password';

  const route = useRoute();
  const step = ref<Step>('email');
  const email = ref(route.query.email?.toString().trim() ?? '');
  const code = ref('');
  const password = ref('');
  const confirmation = ref('');
  const errorMessage = ref('');
  const noticeMessage = ref('');
  const isLoading = ref(false);
  const codeInput = ref<HTMLInputElement | null>(null);
  const passwordInput = ref<HTMLInputElement | null>(null);
  const turnstile = useTurnstile('password_reset');
  const turnstileContainer = turnstile.container;

  // Requests share a rate limit, so the send button waits a minute between codes.
  const cooldownUntil = ref(0);
  const now = ref(Date.now());
  let cooldownTimer: ReturnType<typeof setInterval> | undefined;
  const cooldownSeconds = computed(() =>
    Math.max(0, Math.ceil((cooldownUntil.value - now.value) / 1000)),
  );

  function startCooldown() {
    cooldownUntil.value = Date.now() + RESEND_COOLDOWN_SECONDS * 1000;
    now.value = Date.now();
    clearInterval(cooldownTimer);
    cooldownTimer = setInterval(() => {
      now.value = Date.now();
      if (cooldownSeconds.value === 0) clearInterval(cooldownTimer);
    }, 1000);
  }

  onBeforeUnmount(() => clearInterval(cooldownTimer));

  const stepCopy = computed(() => {
    if (step.value === 'code') {
      return `請輸入寄到 ${email.value} 的 ${CODE_LENGTH} 位數驗證碼，驗證碼 10 分鐘內有效。`;
    }
    if (step.value === 'password') {
      return `請設定議案系統的登入密碼，至少 ${MIN_PASSWORD_LENGTH} 個字元。`;
    }
    return '請輸入已登錄的人員信箱，我們會寄出驗證碼。第一次使用系統也請由此設定密碼。';
  });

  async function postAuth(path: string, body: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(`/api/auth${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as {
      code?: string;
      message?: string;
    } | null;
    return { response, data };
  }

  // Maps a failed code check to a message, and sends the user back for a new code when the old
  // one can no longer work.
  function handleCodeError(status: number, errorCode: string | undefined) {
    if (errorCode === 'OTP_EXPIRED' || errorCode === 'TOO_MANY_ATTEMPTS') {
      errorMessage.value =
        errorCode === 'OTP_EXPIRED'
          ? '驗證碼已過期，請重新寄送驗證碼。'
          : '驗證碼錯誤次數過多，請重新寄送驗證碼。';
      code.value = '';
      step.value = 'email';
      return;
    }

    code.value = '';
    step.value = 'code';
    if (errorCode === 'INVALID_OTP') errorMessage.value = '驗證碼不正確，請再確認一次。';
    else if (status === 429) errorMessage.value = '嘗試次數過多，請稍後再試。';
    else errorMessage.value = '驗證失敗，請稍後再試。';
    nextTick(() => codeInput.value?.focus());
  }

  const handleSendCode = async () => {
    errorMessage.value = '';
    noticeMessage.value = '';
    email.value = email.value.trim();
    isLoading.value = true;

    try {
      const { response, data } = await postAuth(
        '/email-otp/request-password-reset',
        { email: email.value },
        { 'X-Turnstile-Token': turnstile.token.value },
      );

      if (response.ok) {
        // The reply is the same whether or not the address has an account.
        noticeMessage.value = '如果此信箱已登錄為系統人員，我們已寄出驗證碼。';
        code.value = '';
        step.value = 'code';
        startCooldown();
        nextTick(() => codeInput.value?.focus());
        return;
      }

      if (data?.code === 'TURNSTILE_FAILED') errorMessage.value = String(data.message);
      else if (response.status === 429) errorMessage.value = '寄送次數過多，請稍後再試。';
      else if (response.status === 400) errorMessage.value = '請輸入正確的信箱格式。';
      else errorMessage.value = '寄送失敗，請稍後再試。';
    } catch (error) {
      console.error('驗證碼寄送失敗:', error);
      errorMessage.value = '網路錯誤或伺服器無回應，請稍後再試。';
    } finally {
      isLoading.value = false;
      turnstile.reset();
    }
  };

  const handleCheckCode = async () => {
    if (isLoading.value) return;
    errorMessage.value = '';
    isLoading.value = true;

    try {
      const { response, data } = await postAuth('/email-otp/check-verification-otp', {
        email: email.value,
        type: 'forget-password',
        otp: code.value,
      });

      if (response.ok) {
        noticeMessage.value = '';
        step.value = 'password';
        nextTick(() => passwordInput.value?.focus());
        return;
      }

      handleCodeError(response.status, data?.code);
    } catch (error) {
      console.error('驗證碼確認失敗:', error);
      errorMessage.value = '網路錯誤或伺服器無回應，請稍後再試。';
    } finally {
      isLoading.value = false;
    }
  };

  const handleSetPassword = async () => {
    errorMessage.value = '';

    if (password.value !== confirmation.value) {
      errorMessage.value = '兩次輸入的密碼不一致。';
      return;
    }

    isLoading.value = true;

    try {
      const { response, data } = await postAuth('/email-otp/reset-password', {
        email: email.value,
        otp: code.value,
        password: password.value,
      });

      if (response.ok) {
        // Keep the button busy until the browser has left this page.
        window.location.replace('/login?passwordSet=1');
        return;
      }

      if (data?.code === 'PASSWORD_TOO_SHORT') {
        errorMessage.value = `密碼至少需要 ${MIN_PASSWORD_LENGTH} 個字元。`;
      } else if (data?.code === 'PASSWORD_TOO_LONG') {
        errorMessage.value = `密碼不可超過 ${MAX_PASSWORD_LENGTH} 個字元。`;
      } else if (
        data?.code === 'INVALID_OTP' ||
        data?.code === 'OTP_EXPIRED' ||
        data?.code === 'TOO_MANY_ATTEMPTS'
      ) {
        handleCodeError(response.status, data.code);
      } else if (response.status === 429) {
        errorMessage.value = '嘗試次數過多，請稍後再試。';
      } else {
        errorMessage.value = '密碼設定失敗，請稍後再試。';
      }
    } catch (error) {
      console.error('密碼設定失敗:', error);
      errorMessage.value = '網路錯誤或伺服器無回應，請稍後再試。';
    }

    isLoading.value = false;
  };

  // Pasted or autofilled codes may carry spaces or dashes; a full code is checked right away.
  const toCodeDigits = (value: string) => value.replace(/\D/g, '').slice(0, CODE_LENGTH);

  watch(code, (value, previous) => {
    const digits = toCodeDigits(value);
    if (digits !== value) code.value = digits;
    // Compare digits on both sides, so the cleanup above does not trigger a second check.
    if (
      step.value === 'code' &&
      digits.length === CODE_LENGTH &&
      toCodeDigits(previous).length < CODE_LENGTH
    ) {
      handleCheckCode();
    }
  });

  function backToEmail() {
    errorMessage.value = '';
    noticeMessage.value = '';
    code.value = '';
    step.value = 'email';
  }
</script>

<template>
  <section class="mx-auto w-full max-w-md">
    <div
      class="rounded-xl border border-[#dcdce2] border-t-4 border-t-primary bg-white p-5 shadow-[0_10px_40px_rgba(0,0,36,0.06)] sm:p-8"
    >
      <p class="mb-2 text-sm font-black text-[#e60012] sm:mb-3">{{ SITE_CONFIG.fullName }}</p>
      <h1 class="text-2xl font-black leading-tight text-[#12122b] sm:text-3xl">設定或重設密碼</h1>
      <p
        class="mt-3 break-words text-sm font-bold leading-relaxed text-[#5a5a70] sm:mt-4 sm:text-base"
      >
        {{ stepCopy }}
      </p>

      <!-- Kept in the page while hidden so the Turnstile widget stays rendered for a resend. -->
      <form
        v-show="step === 'email'"
        @submit.prevent="handleSendCode"
        class="mt-6 space-y-4 sm:mt-8 sm:space-y-6"
      >
        <div>
          <label for="email" class="mb-1.5 block text-sm font-black text-[#12122b]">人員信箱</label>
          <input
            type="email"
            id="email"
            v-model="email"
            required
            autocomplete="email"
            class="w-full px-4 py-2.5 disabled:opacity-60 sm:py-3"
            placeholder="name@example.com"
            :disabled="isLoading"
          />
        </div>

        <div ref="turnstileContainer" class="min-h-[65px]"></div>

        <LoadingButton
          type="submit"
          :loading="isLoading"
          :disabled="cooldownSeconds > 0"
          loading-label="寄送中"
          class="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
        >
          {{ cooldownSeconds > 0 ? `可於 ${cooldownSeconds} 秒後重新寄送` : '寄送驗證碼' }}
        </LoadingButton>
      </form>

      <form
        v-if="step === 'code'"
        @submit.prevent="handleCheckCode"
        class="mt-6 space-y-4 sm:mt-8 sm:space-y-6"
      >
        <div>
          <label for="code" class="mb-1.5 block text-sm font-black text-[#12122b]">驗證碼</label>
          <input
            ref="codeInput"
            type="text"
            id="code"
            v-model="code"
            required
            inputmode="numeric"
            autocomplete="one-time-code"
            :pattern="`\\d{${CODE_LENGTH}}`"
            :maxlength="CODE_LENGTH + 4"
            class="w-full px-4 py-2.5 text-center font-mono text-2xl tracking-[0.4em] disabled:opacity-60 sm:py-3"
            placeholder="000000"
            :disabled="isLoading"
          />
        </div>

        <LoadingButton
          type="submit"
          :loading="isLoading"
          :disabled="code.length !== CODE_LENGTH"
          loading-label="確認中"
          class="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
        >
          確認驗證碼
        </LoadingButton>

        <p class="text-sm leading-relaxed text-[#5a5a70]">
          沒有收到信？請檢查垃圾郵件匣，或
          <button
            type="button"
            class="font-bold text-primary hover:text-[#e60012] hover:underline"
            @click="backToEmail"
          >
            重新寄送或更換信箱
          </button>
        </p>
      </form>

      <form
        v-if="step === 'password'"
        @submit.prevent="handleSetPassword"
        class="mt-6 space-y-4 sm:mt-8 sm:space-y-6"
      >
        <!-- Lets password managers save the new password under the right account. -->
        <input
          type="email"
          :value="email"
          autocomplete="username"
          readonly
          hidden
          aria-hidden="true"
        />

        <div>
          <label for="password" class="mb-1.5 block text-sm font-black text-[#12122b]"
            >新密碼</label
          >
          <input
            ref="passwordInput"
            type="password"
            id="password"
            v-model="password"
            required
            :minlength="MIN_PASSWORD_LENGTH"
            :maxlength="MAX_PASSWORD_LENGTH"
            autocomplete="new-password"
            class="w-full px-4 py-2.5 disabled:opacity-60 sm:py-3"
            :disabled="isLoading"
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
            :disabled="isLoading"
          />
        </div>

        <LoadingButton
          type="submit"
          :loading="isLoading"
          loading-label="設定中"
          class="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
        >
          設定密碼
        </LoadingButton>
      </form>

      <div
        v-if="noticeMessage || errorMessage || (step === 'email' && turnstile.loadError.value)"
        class="mt-4 space-y-4"
      >
        <p
          v-if="noticeMessage"
          role="status"
          class="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
        >
          {{ noticeMessage }}
        </p>
        <p
          v-if="errorMessage || (step === 'email' && turnstile.loadError.value)"
          role="alert"
          class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {{ errorMessage || turnstile.loadError.value }}
        </p>
      </div>

      <div class="mt-6 border-t border-[#dcdce2] pt-4 text-sm sm:mt-8 sm:pt-5">
        <NuxtLink to="/login" class="font-bold text-primary hover:text-[#e60012] hover:underline">
          返回登入
        </NuxtLink>
      </div>
    </div>
  </section>
</template>
