<!-- pages/login/index.vue -->
<script setup lang="ts">
  import { computed, nextTick, onMounted, ref } from 'vue';
  import { useRoute } from 'vue-router';
  import { EnvelopeIcon, FingerPrintIcon, LockClosedIcon } from '@heroicons/vue/24/outline';
  import {
    browserSupportsWebAuthn,
    browserSupportsWebAuthnAutofill,
    startAuthentication,
  } from '@simplewebauthn/browser';
  import { getSafeRedirectPath } from '~~/shared/utils/redirect';
  import { SITE_CONFIG, VERIFICATION_CODE_LENGTH } from '~/utils/constants.js';

  const BYPASS_ADMIN_INPUT = 'admin';

  type Mode = 'password' | 'code';

  const mode = ref<Mode>('password');
  const email = ref('');
  const password = ref('');
  const code = ref('');
  const codeSent = ref(false);
  const errorMessage = ref('');
  const noticeMessage = ref('');
  const isLoading = ref(false);
  const supportsPasskey = ref(false);
  const codeInput = ref<{ focus: () => void } | null>(null);
  const route = useRoute();
  const turnstile = useTurnstile('login');
  const turnstileContainer = turnstile.container;
  const { remaining: cooldownSeconds, start: startCooldown } = useResendCooldown();
  const passwordSet = route.query.passwordSet === '1';
  // The local bypass signs in as the development admin without a password; the server refuses it
  // anywhere but localhost.
  const isBypassInput = computed(() => email.value.trim().toLowerCase() === BYPASS_ADMIN_INPUT);

  const intro = computed(() =>
    mode.value === 'code'
      ? '請輸入已登錄的人員信箱，我們會寄出登入用的驗證碼。'
      : '請輸入已登錄的人員信箱與密碼。',
  );

  function getErrorMessage(status: number, data: { code?: unknown; message?: unknown } | null) {
    if (data?.code === 'INVALID_EMAIL_OR_PASSWORD') return '信箱或密碼錯誤。';
    if (
      data?.code === 'ACCOUNT_LOCKED' ||
      data?.code === 'ACCOUNT_ARCHIVED' ||
      data?.code === 'TURNSTILE_FAILED'
    ) {
      return String(data.message);
    }
    if (status === 429) return '嘗試次數過多，請稍後再試。';
    return '登入失敗，請稍後再試。';
  }

  async function postJson(path: string, body: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    return { response, data };
  }

  // Keeps the button busy until the browser has left this page.
  function finishLogin(data: { user?: { permissionRole?: string } } | null) {
    sessionStorage.setItem('secretariat_authenticated', 'true');
    const fallback = data?.user?.permissionRole === 'secretariat_admin' ? '/admin' : '/sessions';
    window.location.replace(getSafeRedirectPath(route.query.redirect?.toString(), fallback));
  }

  const handleLogin = async () => {
    errorMessage.value = '';
    isLoading.value = true;

    try {
      const { response, data } = isBypassInput.value
        ? await postJson('/api/auth/dev/sign-in', {})
        : await postJson(
            '/api/auth/sign-in/email',
            { email: email.value.trim(), password: password.value },
            { 'X-Turnstile-Token': turnstile.token.value },
          );

      if (response.ok) {
        finishLogin(data);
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

  const handleSendCode = async () => {
    errorMessage.value = '';
    noticeMessage.value = '';
    email.value = email.value.trim();
    isLoading.value = true;

    try {
      const { response, data } = await postJson(
        '/api/auth/email-otp/send-verification-otp',
        { email: email.value, type: 'sign-in' },
        { 'X-Turnstile-Token': turnstile.token.value },
      );

      if (response.ok) {
        // The reply is the same whether or not the address has an account.
        noticeMessage.value = '如果此信箱已登錄為系統人員，我們已寄出驗證碼，10 分鐘內有效。';
        code.value = '';
        codeSent.value = true;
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

  const handleCodeLogin = async () => {
    if (isLoading.value) return;
    errorMessage.value = '';
    isLoading.value = true;

    try {
      const { response, data } = await postJson('/api/auth/sign-in/email-otp', {
        email: email.value,
        otp: code.value,
      });

      if (response.ok) {
        finishLogin(data);
        return;
      }

      code.value = '';
      if (data?.code === 'OTP_EXPIRED' || data?.code === 'TOO_MANY_ATTEMPTS') {
        errorMessage.value =
          data.code === 'OTP_EXPIRED'
            ? '驗證碼已過期，請重新寄送驗證碼。'
            : '驗證碼錯誤次數過多，請重新寄送驗證碼。';
        noticeMessage.value = '';
        codeSent.value = false;
      } else if (data?.code === 'INVALID_OTP') {
        errorMessage.value = '驗證碼不正確，請再確認一次。';
        nextTick(() => codeInput.value?.focus());
      } else {
        errorMessage.value = getErrorMessage(response.status, data);
      }
    } catch (error) {
      console.error('驗證碼登入失敗:', error);
      errorMessage.value = '網路錯誤或伺服器無回應，請稍後再試。';
    }

    isLoading.value = false;
  };

  // Both flows share one challenge cookie, and each browser request aborts the one before it. The
  // button therefore waits until the autofill request has reached the browser (or given up), so
  // its own challenge is the last one issued and its prompt is the one left standing.
  let autofillStarted: Promise<void> = Promise.resolve();
  let markAutofillStarted = () => {};

  // With autoFill the request waits quietly for the user to pick a passkey from the email field's
  // suggestions; the button starts a normal prompt, which cancels the waiting one.
  async function signInWithPasskey(autoFill: boolean) {
    // Autofill only takes over the form once the user has picked a passkey.
    let ownsLoading = !autoFill;
    if (!autoFill) {
      errorMessage.value = '';
      isLoading.value = true;
      await autofillStarted;
    }

    try {
      const optionsResponse = await fetch('/api/auth/passkey/generate-authenticate-options', {
        credentials: 'same-origin',
      });
      if (!optionsResponse.ok) throw new Error(`options ${optionsResponse.status}`);

      const authentication = startAuthentication({
        optionsJSON: await optionsResponse.json(),
        useBrowserAutofill: autoFill,
      });
      if (autoFill) markAutofillStarted();
      const credential = await authentication;
      const { clientExtensionResults: _extensions, ...passkeyResponse } = credential;
      if (autoFill) {
        errorMessage.value = '';
        isLoading.value = true;
        ownsLoading = true;
      }

      const { response, data } = await postJson('/api/auth/passkey/verify-authentication', {
        response: passkeyResponse,
      });

      if (response.ok) {
        finishLogin(data);
        return;
      }

      errorMessage.value =
        data?.code === 'ACCOUNT_ARCHIVED'
          ? String(data.message)
          : response.status === 429
            ? '嘗試次數過多，請稍後再試。'
            : '無法以這把 Passkey 登入，請改用其他方式。';
    } catch (error) {
      if (autoFill) markAutofillStarted();
      const name = (error as { name?: string })?.name;
      // Autofill is only an offer: it is aborted whenever another prompt starts, and some
      // browsers end it when no passkey is saved. Neither is worth an error on the page.
      if (autoFill && !ownsLoading) return;
      if (name === 'NotAllowedError' || name === 'AbortError') {
        errorMessage.value = '已取消 Passkey 登入。';
      } else {
        console.error('Passkey 登入失敗:', error);
        errorMessage.value = 'Passkey 登入失敗，請改用其他方式。';
      }
    }

    if (ownsLoading) isLoading.value = false;
  }

  function switchMode(next: Mode) {
    mode.value = next;
    errorMessage.value = '';
    noticeMessage.value = '';
    code.value = '';
    codeSent.value = false;
  }

  function resendCode() {
    errorMessage.value = '';
    noticeMessage.value = '';
    code.value = '';
    codeSent.value = false;
  }

  onMounted(async () => {
    supportsPasskey.value = browserSupportsWebAuthn();
    if (!supportsPasskey.value) return;

    autofillStarted = new Promise((resolve) => {
      markAutofillStarted = resolve;
    });
    if (await browserSupportsWebAuthnAutofill()) signInWithPasskey(true);
    else markAutofillStarted();
  });
</script>

<template>
  <section class="mx-auto w-full max-w-md">
    <div
      class="rounded-xl border border-[#dcdce2] border-t-4 border-t-primary bg-white p-5 shadow-[0_10px_40px_rgba(0,0,36,0.06)] sm:p-8"
    >
      <p class="mb-2 text-sm font-black text-[#e60012] sm:mb-3">{{ SITE_CONFIG.fullName }}</p>
      <h1 class="text-2xl font-black leading-tight text-[#12122b] sm:text-3xl">系統登入</h1>
      <p class="mt-3 text-sm font-bold leading-relaxed text-[#5a5a70] sm:mt-4 sm:text-base">
        {{ intro }}
      </p>

      <p
        v-if="passwordSet"
        role="status"
        class="mt-4 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
      >
        密碼已設定，請使用新密碼登入。
      </p>

      <form
        @submit.prevent="
          mode === 'password' ? handleLogin() : codeSent ? handleCodeLogin() : handleSendCode()
        "
        class="mt-6 space-y-4 sm:mt-8 sm:space-y-6"
      >
        <div>
          <label for="email" class="mb-1.5 block text-sm font-black text-[#12122b]">人員信箱</label>
          <input
            type="text"
            id="email"
            v-model="email"
            required
            inputmode="email"
            autocomplete="username webauthn"
            class="w-full px-4 py-2.5 disabled:opacity-60 sm:py-3"
            placeholder="name@example.com"
            :disabled="isLoading || codeSent"
          />
        </div>

        <div v-if="mode === 'password'">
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

        <div v-if="codeSent">
          <label for="code" class="mb-1.5 block text-sm font-black text-[#12122b]">驗證碼</label>
          <VerificationCodeInput
            ref="codeInput"
            id="code"
            v-model="code"
            :disabled="isLoading"
            @complete="handleCodeLogin"
          />
          <p class="mt-2 text-sm leading-relaxed text-[#5a5a70]">
            沒有收到信？請檢查垃圾郵件匣，或
            <button
              type="button"
              class="font-bold text-primary hover:text-[#e60012] hover:underline"
              @click="resendCode"
            >
              重新寄送或更換信箱
            </button>
          </p>
        </div>

        <!-- Kept in the page while hidden so the widget stays rendered for the next request. -->
        <div v-show="!codeSent" ref="turnstileContainer" class="min-h-[65px]"></div>

        <LoadingButton
          type="submit"
          :loading="isLoading"
          :disabled="
            mode === 'code' &&
            (codeSent ? code.length !== VERIFICATION_CODE_LENGTH : cooldownSeconds > 0)
          "
          :loading-label="mode === 'code' && !codeSent ? '寄送中' : '登入中'"
          class="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
        >
          <template v-if="mode === 'code' && !codeSent">
            {{ cooldownSeconds > 0 ? `可於 ${cooldownSeconds} 秒後重新寄送` : '寄送驗證碼' }}
          </template>
          <template v-else>登入</template>
        </LoadingButton>

        <p
          v-if="noticeMessage"
          role="status"
          class="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
        >
          {{ noticeMessage }}
        </p>
        <p
          v-if="errorMessage || (!codeSent && turnstile.loadError.value)"
          role="alert"
          class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {{ errorMessage || turnstile.loadError.value }}
        </p>
      </form>

      <div class="mt-6 flex items-center gap-3 text-xs font-bold text-[#787895]">
        <span class="h-px flex-1 bg-[#dcdce2]"></span>
        或
        <span class="h-px flex-1 bg-[#dcdce2]"></span>
      </div>

      <div class="mt-4 grid gap-3">
        <button
          v-if="supportsPasskey"
          type="button"
          class="btn btn-secondary inline-flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="isLoading"
          @click="signInWithPasskey(false)"
        >
          <FingerPrintIcon class="h-5 w-5" aria-hidden="true" />
          Passkey 登入
        </button>
        <button
          type="button"
          class="btn btn-secondary inline-flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="isLoading"
          @click="switchMode(mode === 'password' ? 'code' : 'password')"
        >
          <template v-if="mode === 'password'">
            <EnvelopeIcon class="h-5 w-5" aria-hidden="true" />
            信箱 OTP 登入
          </template>
          <template v-else>
            <LockClosedIcon class="h-5 w-5" aria-hidden="true" />
            密碼登入
          </template>
        </button>
      </div>
    </div>
  </section>
</template>
