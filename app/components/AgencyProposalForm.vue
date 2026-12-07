<template>
  <form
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
      <span class="mt-1 block text-sm text-gray-500">機關提案不開放連署。</span>
    </label>

    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <label class="block">
        <span class="mb-1 block text-sm font-medium text-gray-700">委員會</span>
        <select v-model="form.committeeId" class="form-input">
          <option value="">無（大會）</option>
          <option v-for="committee in committees" :key="committee.id" :value="String(committee.id)">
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
        <span class="mb-1 block text-sm font-medium text-gray-700">提案單位</span>
        <div class="form-input">{{ agencyName || '載入中...' }}</div>
      </label>
    </div>

    <div>
      <label for="agency-proposal-subject" class="mb-1 block text-sm font-medium text-gray-700"
        >案由</label
      >
      <textarea
        id="agency-proposal-subject"
        v-model="form.subject"
        maxlength="500"
        v-auto-resize
        name="subject"
        rows="1"
        required
        class="form-textarea auto-resize-textarea"
      ></textarea>
    </div>

    <div>
      <span
        id="agency-proposal-description-label"
        class="mb-1 block text-sm font-medium text-gray-700"
        >說明</span
      >
      <DescriptionEditor
        id="agency-proposal-description"
        v-model="form.description"
        :max-length="20000"
        aria-labelledby="agency-proposal-description-label"
        aria-describedby="agency-description-paragraph-help"
        class="form-textarea"
      />
      <p id="agency-description-paragraph-help" class="mt-1 text-sm text-gray-500">
        按 Enter 即可換段，段落間距會自動顯示。
      </p>
    </div>

    <section aria-labelledby="agency-attachments-heading" class="space-y-3">
      <div>
        <h2 id="agency-attachments-heading" class="text-sm font-medium text-gray-700">附件</h2>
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
      <NuxtLink
        :to="`/proposals/${savedBill.id}`"
        class="mt-2 inline-flex text-primary-600 hover:underline"
      >
        查看議案
      </NuxtLink>
    </div>

    <div class="flex flex-wrap gap-3">
      <LoadingButton
        type="submit"
        :loading="isSubmitting"
        loading-label="寫入提案中"
        :disabled="!agencyName || isUploadingAttachments"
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
</template>

<script setup lang="ts">
  import { computed, reactive, ref } from 'vue';
  import { parseTermCode, getCurrentTerm } from '~~/shared/utils/term';
  import { vAutoResize } from '~/utils/autoResizeTextarea';
  import { attachmentRowsToInput, type AttachmentRow } from '~/utils/attachmentRows';
  import type { Bill, Committee, ProposalInput, ProposalType, Session } from '~~/shared/types/bill';
  import { proposalTypes, proposalTypeLabels } from '~~/shared/types/bill';

  // Agencies propose in their own name: the proposer shown is the agency, and nobody cosigns.
  const props = defineProps<{
    committees: Committee[];
    sessions: Session[];
    agencyName: string;
  }>();

  const localToday = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const defaultSession = props.sessions.some((session) => session.id === getCurrentTerm())
    ? getCurrentTerm()
    : props.sessions[0]?.id;

  const form = reactive({
    proposalType: 'discussion' as ProposalType,
    committeeId: '',
    session: defaultSession ? String(defaultSession) : '',
    proposedAt: localToday,
    subject: '',
    description: '',
  });

  const attachmentRows = ref<AttachmentRow[]>([]);
  const isUploadingAttachments = computed(() => attachmentRows.value.some((row) => row.uploading));
  const isSubmitting = ref(false);
  const errorMessage = ref('');
  const savedBill = ref<Bill | null>(null);

  function buildPayload(): Omit<ProposalInput, 'proposerId'> {
    const session = parseTermCode(form.session);

    if (!session) {
      throw new Error('會期格式錯誤');
    }

    return {
      proposalType: form.proposalType,
      committeeId: Number(form.committeeId) || null,
      session,
      proposedAt: form.proposedAt,
      subject: form.subject.trim(),
      description: form.description.trim(),
      attachments: attachmentRowsToInput(attachmentRows.value),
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
  .form-input,
  .form-textarea {
    @apply block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm;
  }
</style>
