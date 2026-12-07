<!-- pages/account.vue -->
<script setup lang="ts">
  import { computed, onMounted, ref } from 'vue';
  import { browserSupportsWebAuthn, startRegistration } from '@simplewebauthn/browser';
  import type { PermissionRole } from '~~/shared/types/auth';
  import { describeUserAgent } from '~/utils/describeUserAgent';

  definePageMeta({
    title: '帳號設定',
    description: '查看個人資料，管理密碼、Passkey 與登入中的裝置。',
    middleware: ['auth'],
  });

  const MIN_PASSWORD_LENGTH = 8;
  const MAX_PASSWORD_LENGTH = 128;
  const ROLE_LABELS: Record<PermissionRole, string> = {
    legislator: '議員',
    secretariat_admin: '秘書處',
    agency: '機關',
  };

  interface Account {
    name: string;
    email: string;
    role: PermissionRole;
    agencyName: string | null;
    committeeNames: string[];
    hasPassword: boolean;
  }

  interface Passkey {
    id: string;
    name?: string | null;
    createdAt?: string | null;
    backedUp: boolean;
  }

  interface DeviceSession {
    id: string;
    token: string;
    userAgent?: string | null;
    ipAddress?: string | null;
    createdAt: string;
  }

  interface Feedback {
    type: 'success' | 'error';
    text: string;
  }

  const account = ref<Account | null>(null);
  const loadError = ref('');
  const passkeys = ref<Passkey[]>([]);
  const sessions = ref<DeviceSession[]>([]);
  const currentSessionId = ref('');
  const supportsPasskey = ref(true);

  const currentPassword = ref('');
  const newPassword = ref('');
  const confirmation = ref('');
  const revokeOtherSessions = ref(true);
  const isChangingPassword = ref(false);
  const passwordFeedback = ref<Feedback | null>(null);

  const isAddingPasskey = ref(false);
  const busyPasskeyId = ref('');
  const editingPasskeyId = ref('');
  const editingName = ref('');
  const passkeyFeedback = ref<Feedback | null>(null);

  const busySessionId = ref('');
  const isRevokingOthers = ref(false);
  const sessionFeedback = ref<Feedback | null>(null);

  const isSharedAccount = computed(() => account.value?.role !== 'legislator');
  const otherSessions = computed(() =>
    sessions.value.filter((session) => session.id !== currentSessionId.value),
  );
  const setPasswordLink = computed(
    () => `/login/set-password?email=${encodeURIComponent(account.value?.email ?? '')}`,
  );

  const profileRows = computed(() => {
    if (!account.value) return [];
    const rows: Array<[string, string]> = [
      ['姓名', account.value.name],
      ['信箱', account.value.email],
      ['身分', ROLE_LABELS[account.value.role]],
    ];
    if (account.value.role !== 'legislator' && account.value.agencyName) {
      rows.push(['機關', account.value.agencyName]);
    }
    if (account.value.role === 'legislator') {
      rows.push(['委員會', account.value.committeeNames.join('、') || '未加入委員會']);
    }
    return rows;
  });

  function formatDateTime(value: string | null | undefined) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' });
  }

  async function authRequest<T>(path: string, body?: unknown) {
    const response = await fetch(`/api/auth${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = (await response.json().catch(() => null)) as
      (T & { code?: string; message?: string }) | null;
    return { response, data };
  }

  async function loadPasskeys() {
    const { response, data } = await authRequest<Passkey[]>('/passkey/list-user-passkeys');
    if (response.ok && Array.isArray(data)) passkeys.value = data;
  }

  async function loadSessions() {
    const [list, current] = await Promise.all([
      authRequest<DeviceSession[]>('/list-sessions'),
      authRequest<{ session?: { id: string } }>('/get-session'),
    ]);
    if (list.response.ok && Array.isArray(list.data)) {
      sessions.value = [...list.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    currentSessionId.value = String(current.data?.session?.id ?? '');
  }

  onMounted(async () => {
    supportsPasskey.value = browserSupportsWebAuthn();
    try {
      account.value = await $fetch<Account>('/api/account');
    } catch (error) {
      console.error('帳號資料載入失敗:', error);
      loadError.value = '帳號資料載入失敗，請重新整理頁面。';
      return;
    }
    await Promise.all([loadPasskeys(), loadSessions()]).catch((error) => {
      console.error('登入方式載入失敗:', error);
    });
  });

  const handleChangePassword = async () => {
    passwordFeedback.value = null;

    if (newPassword.value !== confirmation.value) {
      passwordFeedback.value = { type: 'error', text: '兩次輸入的新密碼不一致。' };
      return;
    }

    isChangingPassword.value = true;

    try {
      const { response, data } = await authRequest('/change-password', {
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
        revokeOtherSessions: revokeOtherSessions.value,
      });

      if (response.ok) {
        passwordFeedback.value = {
          type: 'success',
          text: revokeOtherSessions.value ? '密碼已更新，其他裝置已登出。' : '密碼已更新。',
        };
        currentPassword.value = '';
        newPassword.value = '';
        confirmation.value = '';
        await loadSessions();
        return;
      }

      const text =
        data?.code === 'INVALID_PASSWORD'
          ? '目前密碼不正確。'
          : data?.code === 'PASSWORD_TOO_SHORT'
            ? `新密碼至少需要 ${MIN_PASSWORD_LENGTH} 個字元。`
            : data?.code === 'PASSWORD_TOO_LONG'
              ? `新密碼不可超過 ${MAX_PASSWORD_LENGTH} 個字元。`
              : response.status === 429
                ? '嘗試次數過多，請稍後再試。'
                : '密碼更新失敗，請稍後再試。';
      passwordFeedback.value = { type: 'error', text };
    } catch (error) {
      console.error('密碼更新失敗:', error);
      passwordFeedback.value = { type: 'error', text: '網路錯誤或伺服器無回應，請稍後再試。' };
    } finally {
      isChangingPassword.value = false;
    }
  };

  const handleAddPasskey = async () => {
    passkeyFeedback.value = null;
    isAddingPasskey.value = true;

    try {
      const options = await authRequest<Record<string, unknown>>(
        '/passkey/generate-register-options',
      );
      if (!options.response.ok || !options.data)
        throw new Error(`options ${options.response.status}`);

      const credential = await startRegistration({
        optionsJSON: options.data as unknown as Parameters<
          typeof startRegistration
        >[0]['optionsJSON'],
      });
      const { clientExtensionResults: _extensions, ...registration } = credential;
      const { response } = await authRequest('/passkey/verify-registration', {
        response: registration,
        name: describeUserAgent(navigator.userAgent),
      });

      if (!response.ok) throw new Error(`verify ${response.status}`);
      passkeyFeedback.value = { type: 'success', text: '已新增 Passkey，下次可以直接用它登入。' };
      await loadPasskeys();
    } catch (error) {
      const name = (error as { name?: string; code?: string })?.name;
      const code = (error as { code?: string })?.code;
      if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || name === 'InvalidStateError') {
        passkeyFeedback.value = { type: 'error', text: '這個裝置已經綁定過 Passkey 了。' };
      } else if (name === 'NotAllowedError' || name === 'AbortError') {
        passkeyFeedback.value = { type: 'error', text: '已取消新增 Passkey。' };
      } else {
        console.error('Passkey 新增失敗:', error);
        passkeyFeedback.value = { type: 'error', text: 'Passkey 新增失敗，請稍後再試。' };
      }
    } finally {
      isAddingPasskey.value = false;
    }
  };

  function startRename(passkey: Passkey) {
    passkeyFeedback.value = null;
    editingPasskeyId.value = passkey.id;
    editingName.value = passkey.name ?? '';
  }

  const handleRename = async (passkey: Passkey) => {
    const name = editingName.value.trim();
    if (!name) return;
    busyPasskeyId.value = passkey.id;

    try {
      const { response } = await authRequest('/passkey/update-passkey', { id: passkey.id, name });
      if (!response.ok) throw new Error(`update ${response.status}`);
      editingPasskeyId.value = '';
      await loadPasskeys();
    } catch (error) {
      console.error('Passkey 重新命名失敗:', error);
      passkeyFeedback.value = { type: 'error', text: '重新命名失敗，請稍後再試。' };
    } finally {
      busyPasskeyId.value = '';
    }
  };

  const handleDeletePasskey = async (passkey: Passkey) => {
    const label = passkey.name || '這把 Passkey';
    if (!window.confirm(`確定要移除「${label}」嗎？移除後就不能再用它登入。`)) return;
    passkeyFeedback.value = null;
    busyPasskeyId.value = passkey.id;

    try {
      const { response } = await authRequest('/passkey/delete-passkey', { id: passkey.id });
      if (!response.ok) throw new Error(`delete ${response.status}`);
      passkeyFeedback.value = { type: 'success', text: `已移除「${label}」。` };
      await loadPasskeys();
    } catch (error) {
      console.error('Passkey 移除失敗:', error);
      passkeyFeedback.value = { type: 'error', text: '移除失敗，請稍後再試。' };
    } finally {
      busyPasskeyId.value = '';
    }
  };

  const handleRevokeSession = async (session: DeviceSession) => {
    sessionFeedback.value = null;
    busySessionId.value = session.id;

    try {
      const { response } = await authRequest('/revoke-session', { token: session.token });
      if (!response.ok) throw new Error(`revoke ${response.status}`);
      await loadSessions();
    } catch (error) {
      console.error('裝置登出失敗:', error);
      sessionFeedback.value = { type: 'error', text: '登出失敗，請稍後再試。' };
    } finally {
      busySessionId.value = '';
    }
  };

  const handleRevokeOthers = async () => {
    if (!window.confirm('確定要登出目前裝置以外的所有裝置嗎？')) return;
    sessionFeedback.value = null;
    isRevokingOthers.value = true;

    try {
      const { response } = await authRequest('/revoke-other-sessions', {});
      if (!response.ok) throw new Error(`revoke ${response.status}`);
      sessionFeedback.value = { type: 'success', text: '其他裝置都已登出。' };
      await loadSessions();
    } catch (error) {
      console.error('其他裝置登出失敗:', error);
      sessionFeedback.value = { type: 'error', text: '登出失敗，請稍後再試。' };
    } finally {
      isRevokingOthers.value = false;
    }
  };
</script>

<template>
  <div class="container mx-auto max-w-3xl py-8 sm:px-4">
    <div class="mb-8">
      <h1 class="mb-2 text-3xl font-bold text-gray-900">帳號設定</h1>
      <p class="text-gray-600">查看個人資料，管理密碼、Passkey 與登入中的裝置。</p>
    </div>

    <p
      v-if="loadError"
      role="alert"
      class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
    >
      {{ loadError }}
    </p>
    <LoadingSpinner v-else-if="!account" />

    <div v-else class="space-y-6">
      <section class="account-card" aria-labelledby="profile-heading">
        <h2 id="profile-heading" class="account-card-title">個人資料</h2>
        <dl class="mt-4 divide-y divide-[#ececf1]">
          <div
            v-for="[label, value] in profileRows"
            :key="label"
            class="grid grid-cols-[5rem_1fr] gap-3 py-2.5 text-sm sm:grid-cols-[6rem_1fr]"
          >
            <dt class="font-bold text-[#5a5a70]">{{ label }}</dt>
            <dd class="break-all font-bold text-[#12122b]">{{ value }}</dd>
          </div>
        </dl>
        <p class="mt-3 text-xs leading-relaxed text-[#787895]">
          姓名與信箱由秘書處管理，如需更改請聯絡秘書處。
          <template v-if="isSharedAccount">此為機關共用帳號，請妥善保管登入方式。</template>
        </p>
      </section>

      <section class="account-card" aria-labelledby="password-heading">
        <h2 id="password-heading" class="account-card-title">密碼</h2>

        <template v-if="account.hasPassword">
          <form @submit.prevent="handleChangePassword" class="mt-4 space-y-4">
            <input
              type="email"
              :value="account.email"
              autocomplete="username"
              readonly
              hidden
              aria-hidden="true"
            />
            <div>
              <div class="mb-1.5 flex items-baseline justify-between gap-3">
                <label for="current-password" class="block text-sm font-black text-[#12122b]">
                  目前密碼
                </label>
                <NuxtLink
                  :to="setPasswordLink"
                  class="text-sm font-bold text-primary hover:text-[#e60012] hover:underline"
                >
                  忘記目前密碼？
                </NuxtLink>
              </div>
              <input
                type="password"
                id="current-password"
                v-model="currentPassword"
                required
                autocomplete="current-password"
                class="w-full px-4 py-2.5 disabled:opacity-60"
                :disabled="isChangingPassword"
              />
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label for="new-password" class="mb-1.5 block text-sm font-black text-[#12122b]">
                  新密碼
                </label>
                <input
                  type="password"
                  id="new-password"
                  v-model="newPassword"
                  required
                  :minlength="MIN_PASSWORD_LENGTH"
                  :maxlength="MAX_PASSWORD_LENGTH"
                  autocomplete="new-password"
                  class="w-full px-4 py-2.5 disabled:opacity-60"
                  :disabled="isChangingPassword"
                />
              </div>
              <div>
                <label
                  for="new-password-confirmation"
                  class="mb-1.5 block text-sm font-black text-[#12122b]"
                >
                  再次輸入新密碼
                </label>
                <input
                  type="password"
                  id="new-password-confirmation"
                  v-model="confirmation"
                  required
                  autocomplete="new-password"
                  class="w-full px-4 py-2.5 disabled:opacity-60"
                  :disabled="isChangingPassword"
                />
              </div>
            </div>
            <label class="flex items-center gap-2 text-sm text-[#36364e]">
              <input type="checkbox" v-model="revokeOtherSessions" :disabled="isChangingPassword" />
              同時登出其他裝置
            </label>
            <LoadingButton
              type="submit"
              :loading="isChangingPassword"
              loading-label="更新中"
              class="btn btn-primary w-full disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              更新密碼
            </LoadingButton>
          </form>
        </template>
        <p v-else class="mt-4 text-sm leading-relaxed text-[#36364e]">
          你還沒有設定密碼，目前只能用驗證碼或 Passkey 登入。
          <NuxtLink
            :to="setPasswordLink"
            class="font-bold text-primary hover:text-[#e60012] hover:underline"
          >
            設定密碼
          </NuxtLink>
        </p>

        <p
          v-if="passwordFeedback"
          :role="passwordFeedback.type === 'error' ? 'alert' : 'status'"
          class="account-feedback mt-4"
          :class="passwordFeedback.type"
        >
          {{ passwordFeedback.text }}
        </p>
      </section>

      <section class="account-card" aria-labelledby="passkey-heading">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="passkey-heading" class="account-card-title">Passkey</h2>
            <p class="mt-1 text-sm leading-relaxed text-[#5a5a70]">
              用手機或電腦的指紋、臉部辨識或螢幕鎖登入，不必輸入密碼。
            </p>
          </div>
          <LoadingButton
            v-if="supportsPasskey"
            type="button"
            :loading="isAddingPasskey"
            loading-label="新增中"
            class="btn btn-secondary disabled:cursor-not-allowed disabled:opacity-60"
            @click="handleAddPasskey"
          >
            新增 Passkey
          </LoadingButton>
        </div>

        <p v-if="!supportsPasskey" class="mt-4 text-sm text-[#5a5a70]">
          這個瀏覽器不支援 Passkey，請改用較新版本的 Chrome、Safari、Edge 或 Firefox。
        </p>

        <ul v-if="passkeys.length" class="mt-4 divide-y divide-[#ececf1]">
          <li
            v-for="passkey in passkeys"
            :key="passkey.id"
            class="flex flex-wrap items-center justify-between gap-3 py-3"
          >
            <form
              v-if="editingPasskeyId === passkey.id"
              class="flex min-w-0 flex-1 flex-wrap items-center gap-2"
              @submit.prevent="handleRename(passkey)"
            >
              <label :for="`passkey-name-${passkey.id}`" class="sr-only">Passkey 名稱</label>
              <input
                :id="`passkey-name-${passkey.id}`"
                v-model="editingName"
                maxlength="60"
                required
                class="min-w-0 flex-1 px-3 py-2 text-sm"
                :disabled="busyPasskeyId === passkey.id"
              />
              <button type="submit" class="account-text-button" :disabled="!editingName.trim()">
                儲存
              </button>
              <button type="button" class="account-text-button" @click="editingPasskeyId = ''">
                取消
              </button>
            </form>
            <template v-else>
              <div class="min-w-0">
                <p class="truncate text-sm font-bold text-[#12122b]">
                  {{ passkey.name || '未命名的 Passkey' }}
                </p>
                <p class="text-xs text-[#787895]">
                  {{ formatDateTime(passkey.createdAt) }} 新增
                  <template v-if="passkey.backedUp">・已同步到雲端</template>
                </p>
              </div>
              <div class="flex shrink-0 gap-3">
                <button
                  type="button"
                  class="account-text-button"
                  :disabled="busyPasskeyId === passkey.id"
                  @click="startRename(passkey)"
                >
                  重新命名
                </button>
                <button
                  type="button"
                  class="account-text-button danger"
                  :disabled="busyPasskeyId === passkey.id"
                  @click="handleDeletePasskey(passkey)"
                >
                  移除
                </button>
              </div>
            </template>
          </li>
        </ul>
        <p v-else-if="supportsPasskey" class="mt-4 text-sm text-[#5a5a70]">尚未新增 Passkey。</p>

        <p
          v-if="passkeyFeedback"
          :role="passkeyFeedback.type === 'error' ? 'alert' : 'status'"
          class="account-feedback mt-4"
          :class="passkeyFeedback.type"
        >
          {{ passkeyFeedback.text }}
        </p>
      </section>

      <hr class="border-t border-[#dcdce2]" />

      <section class="account-card" aria-labelledby="sessions-heading">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="sessions-heading" class="account-card-title">登入中的裝置</h2>
            <p class="mt-1 text-sm leading-relaxed text-[#5a5a70]">
              看到不認得的裝置時，請登出該裝置並更改密碼。
            </p>
          </div>
          <LoadingButton
            v-if="otherSessions.length"
            type="button"
            :loading="isRevokingOthers"
            loading-label="登出中"
            class="btn btn-secondary disabled:cursor-not-allowed disabled:opacity-60"
            @click="handleRevokeOthers"
          >
            登出其他所有裝置
          </LoadingButton>
        </div>

        <ul class="mt-4 divide-y divide-[#ececf1]">
          <li
            v-for="session in sessions"
            :key="session.id"
            class="flex flex-wrap items-center justify-between gap-3 py-3"
          >
            <div class="min-w-0">
              <p class="text-sm font-bold text-[#12122b]">
                {{ describeUserAgent(session.userAgent) }}
                <span
                  v-if="session.id === currentSessionId"
                  class="ml-1 rounded-full bg-[#f5f5f7] px-2 py-0.5 text-xs font-bold text-[#000024]"
                >
                  目前裝置
                </span>
              </p>
              <p class="text-xs text-[#787895]">
                {{ formatDateTime(session.createdAt) }} 登入
                <template v-if="session.ipAddress">・{{ session.ipAddress }}</template>
              </p>
            </div>
            <button
              v-if="session.id !== currentSessionId"
              type="button"
              class="account-text-button danger"
              :disabled="busySessionId === session.id"
              @click="handleRevokeSession(session)"
            >
              登出
            </button>
          </li>
        </ul>

        <p
          v-if="sessionFeedback"
          :role="sessionFeedback.type === 'error' ? 'alert' : 'status'"
          class="account-feedback mt-4"
          :class="sessionFeedback.type"
        >
          {{ sessionFeedback.text }}
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
  .account-card {
    border: 1px solid #dcdce2;
    border-radius: 0.75rem;
    background: #fff;
    padding: 1.25rem;
    box-shadow: 0 10px 40px rgba(0, 0, 36, 0.06);
  }

  @media (min-width: 640px) {
    .account-card {
      padding: 1.5rem;
    }
  }

  .account-card-title {
    color: #12122b;
    font-size: 1.125rem;
    font-weight: 900;
  }

  .account-text-button {
    color: #000024;
    font-size: 0.875rem;
    font-weight: 700;
  }

  .account-text-button:hover:not(:disabled) {
    color: #e60012;
    text-decoration: underline;
  }

  .account-text-button.danger {
    color: #c90010;
  }

  .account-text-button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .account-feedback {
    border-radius: 0.5rem;
    border: 1px solid;
    padding: 1rem;
    font-size: 0.875rem;
  }

  .account-feedback.success {
    border-color: #bbf7d0;
    background: #f0fdf4;
    color: #15803d;
  }

  .account-feedback.error {
    border-color: #fecaca;
    background: #fef2f2;
    color: #b91c1c;
  }
</style>
