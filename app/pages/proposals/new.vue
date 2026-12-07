<template>
  <div class="container mx-auto py-8 sm:px-4">
    <nav class="mb-6" aria-label="麵包屑">
      <ol class="flex items-center space-x-2 text-sm text-gray-600">
        <li>
          <NuxtLink to="/" class="hover:text-primary">首頁</NuxtLink>
        </li>
        <li>/</li>
        <li>
          <NuxtLink to="/sessions" class="hover:text-primary">議案查詢</NuxtLink>
        </li>
        <li>/</li>
        <li class="text-gray-900">新增議案</li>
      </ol>
    </nav>

    <div class="mb-8">
      <h1 class="mb-2 text-3xl font-bold text-gray-900">新增議案</h1>
      <p class="text-gray-600">提案送出後即為正式提案，由秘書處安排議案所屬會議。</p>
    </div>

    <AgencyProposalForm
      v-if="proposer?.role === 'agency'"
      :committees="committees"
      :sessions="sessions"
      :agency-name="proposer.agencyName ?? ''"
    />

    <form
      v-else
      class="space-y-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:p-6"
      @submit.prevent="submitBill"
    >
      <label class="block">
        <span class="mb-1 block text-sm font-medium text-gray-700">案型</span>
        <select v-model="form.proposalType" required class="form-input">
          <option v-for="type in proposalTypes" :key="type" :value="type">
            {{ proposalTypeLabels[type] }}
          </option>
        </select>
        <span v-if="form.proposalType === 'report'" class="mt-1 block text-sm text-gray-500">
          報告案不開放連署。
        </span>
      </label>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <label class="block">
          <span class="mb-1 block text-sm font-medium text-gray-700">委員會</span>
          <select v-model="form.committeeId" class="form-input">
            <option value="">無（大會）</option>
            <option
              v-for="committee in committees"
              :key="committee.id"
              :value="String(committee.id)"
            >
              {{ committee.name }}
            </option>
          </select>
        </label>

        <label class="block">
          <span class="mb-1 block text-sm font-medium text-gray-700">會期</span>
          <select v-model="form.session" required class="form-input">
            <option value="">請選擇會期</option>
            <option v-for="session in sessions" :key="session.id" :value="String(session.id)">
              {{ session.title }}
            </option>
          </select>
        </label>
      </div>

      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <label class="block">
          <span class="mb-1 block text-sm font-medium text-gray-700">提案日期</span>
          <input v-model="form.proposedAt" required type="date" class="form-input" />
        </label>

        <label class="block">
          <span class="mb-1 block text-sm font-medium text-gray-700">提案人</span>
          <div class="form-input">{{ proposerLabel }}</div>
        </label>
      </div>

      <p id="cosponsor-count-help" class="text-sm text-gray-500">
        按鈕會在游標處插入標記；送出後顯示為當下已確認的連署人數。
      </p>

      <div>
        <label for="proposal-subject" class="mb-1 block text-sm font-medium text-gray-700"
          >案由</label
        >
        <textarea
          id="proposal-subject"
          ref="subjectInput"
          v-model="form.subject"
          maxlength="500"
          v-auto-resize
          name="subject"
          rows="1"
          required
          aria-describedby="cosponsor-count-help"
          class="form-textarea auto-resize-textarea"
          @focus="lastFocusedField = 'subject'"
        ></textarea>
        <button
          type="button"
          class="mt-2 rounded-lg border border-primary px-3 py-2 text-sm font-semibold text-primary hover:bg-primary hover:text-white"
          @click="insertCosponsorCount('subject')"
        >
          在案由插入連署人數
        </button>
      </div>

      <div>
        <span id="proposal-description-label" class="mb-1 block text-sm font-medium text-gray-700"
          >說明</span
        >
        <DescriptionEditor
          id="proposal-description"
          ref="descriptionEditor"
          v-model="form.description"
          :max-length="20000"
          aria-labelledby="proposal-description-label"
          aria-describedby="cosponsor-count-help description-paragraph-help"
          class="form-textarea"
          @focus="lastFocusedField = 'description'"
        />
        <p id="description-paragraph-help" class="mt-1 text-sm text-gray-500">
          按 Enter 即可換段，段落間距會自動顯示。
        </p>
        <button
          type="button"
          class="mt-2 rounded-lg border border-primary px-3 py-2 text-sm font-semibold text-primary hover:bg-primary hover:text-white"
          @click="insertCosponsorCount('description')"
        >
          在說明插入連署人數
        </button>
      </div>

      <section aria-labelledby="attachments-heading" class="space-y-3">
        <div>
          <h2 id="attachments-heading" class="text-sm font-medium text-gray-700">附件</h2>
          <p class="mt-1 text-sm text-gray-500">如有附件，可貼上連結或上傳檔案。</p>
        </div>

        <AttachmentEditor v-model="attachmentRows" />
      </section>

      <div
        v-if="errorMessage"
        class="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
      >
        {{ errorMessage }}
      </div>

      <div
        v-if="savedBill"
        class="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700"
      >
        <p>已寫入：{{ savedBill.subject }}</p>
        <NuxtLink :to="billLink" class="mt-2 inline-flex text-primary-600 hover:underline">
          查看議案
        </NuxtLink>
      </div>

      <div class="flex flex-wrap gap-3">
        <LoadingButton
          type="submit"
          :loading="isSubmitting"
          loading-label="寫入提案中"
          :disabled="!proposer || isUploadingAttachments"
          class="inline-flex items-center rounded-lg bg-primary px-4 py-2 text-white transition-colors hover:bg-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
        >
          送出提案
        </LoadingButton>
        <NuxtLink
          to="/sessions"
          class="inline-flex items-center rounded-lg bg-gray-100 px-4 py-2 text-gray-700 transition-colors hover:bg-gray-200"
        >
          返回議案查詢
        </NuxtLink>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
  import { computed, nextTick, reactive, ref } from 'vue';
  import { parseTermCode, getCurrentTerm } from '~~/shared/utils/term';
  import { COSPONSOR_COUNT_TOKEN } from '~~/shared/utils/proposalText';
  import { vAutoResize } from '~/utils/autoResizeTextarea';
  import { attachmentRowsToInput, type AttachmentRow } from '~/utils/attachmentRows';
  import type { Bill, Committee, ProposalInput, ProposalType, Session } from '~~/shared/types/bill';
  import { proposalTypes, proposalTypeLabels } from '~~/shared/types/bill';

  definePageMeta({
    title: '新增議案',
    middleware: ['auth'],
  });

  interface BillForm {
    proposalType: ProposalType;
    committeeId: string;
    session: string;
    proposedAt: string;
    subject: string;
    description: string;
  }

  const localToday = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const form = reactive<BillForm>({
    proposalType: 'discussion',
    committeeId: '',
    session: String(getCurrentTerm()),
    proposedAt: localToday,
    subject: '',
    description: '',
  });
  const subjectInput = ref<HTMLTextAreaElement | null>(null);
  const descriptionEditor = ref<{ insertText: (value: string) => void } | null>(null);
  const lastFocusedField = ref<'subject' | 'description' | null>(null);

  async function insertCosponsorCount(field: 'subject' | 'description') {
    if (field === 'description') {
      descriptionEditor.value?.insertText(COSPONSOR_COUNT_TOKEN);
      return;
    }
    const input = subjectInput.value;
    if (!input) return;
    const start = lastFocusedField.value === field ? input.selectionStart : form[field].length;
    const end = lastFocusedField.value === field ? input.selectionEnd : start;
    form[field] = form[field].slice(0, start) + COSPONSOR_COUNT_TOKEN + form[field].slice(end);
    await nextTick();
    input.focus();
    const cursor = start + COSPONSOR_COUNT_TOKEN.length;
    input.setSelectionRange(cursor, cursor);
  }

  const attachmentRows = ref<AttachmentRow[]>([]);
  const isUploadingAttachments = computed(() => attachmentRows.value.some((row) => row.uploading));
  const isSubmitting = ref(false);
  const errorMessage = ref('');
  const savedBill = ref<Bill | null>(null);

  const [{ data: committeesData }, { data: sessionsData }] = await Promise.all([
    useCommittees(),
    useSessions(),
  ]);
  // The auth middleware has just checked the session, which includes the proposer's name.
  const sessionCheck = useSecretariatSessionCheck();

  const committees = computed(() => committeesData.value ?? []);
  const sessions = computed(() => sessionsData.value ?? []);
  const proposer = computed(() => sessionCheck.value?.session);
  const proposerLabel = computed(() => {
    if (!proposer.value?.name) return '載入中...';
    const role = proposer.value.role === 'secretariat_admin' ? '秘書處' : '議員';
    return `${proposer.value.name}（${role}）`;
  });

  if (sessions.value.some((session) => session.id === getCurrentTerm())) {
    form.session = String(getCurrentTerm());
  } else {
    form.session = sessions.value[0]?.id ? String(sessions.value[0].id) : '';
  }

  const selectedCommitteeId = computed(() => Number(form.committeeId) || null);
  const billLink = computed(() => {
    if (!savedBill.value) return '/sessions';
    return `/proposals/${savedBill.value.id}`;
  });

  function buildPayload(): Omit<ProposalInput, 'proposerId'> {
    const session = parseTermCode(form.session);

    if (!session) {
      throw new Error('會期格式錯誤');
    }

    const attachments = attachmentRowsToInput(attachmentRows.value);

    return {
      proposalType: form.proposalType,
      committeeId: selectedCommitteeId.value,
      session,
      proposedAt: form.proposedAt,
      subject: form.subject.trim(),
      description: form.description.trim(),
      attachments,
    };
  }

  async function submitBill() {
    errorMessage.value = '';
    savedBill.value = null;
    isSubmitting.value = true;

    try {
      const response = await fetch('/api/bills', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload()),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.message || data?.statusMessage || '寫入失敗');
      }

      savedBill.value = data as Bill;
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : '寫入失敗';
    } finally {
      isSubmitting.value = false;
    }
  }
</script>

<style scoped>
  .container {
    max-width: 960px;
  }

  .form-input,
  .form-textarea {
    @apply block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm;
  }
</style>
