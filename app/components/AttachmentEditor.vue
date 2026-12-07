<template>
  <div class="space-y-3">
    <div
      v-for="(row, index) in rows"
      :key="row.id"
      class="rounded-lg border border-gray-200 p-3 sm:p-4"
    >
      <div class="grid gap-3 md:grid-cols-[1fr_2fr_auto] md:items-end">
        <label class="block">
          <span :class="labelClass">附件 {{ index + 1 }} 名稱</span>
          <input
            v-model="row.name"
            maxlength="200"
            type="text"
            :class="inputClass"
            placeholder="例如：議案附件"
          />
        </label>
        <div v-if="row.file || row.uploading" class="min-w-0">
          <span :class="labelClass">附件 {{ index + 1 }} 檔案</span>
          <p class="flex min-h-[2.5rem] items-center gap-2 text-sm text-gray-700">
            <LoadingSpinner v-if="row.uploading" label="上傳中" class="shrink-0" />
            <PaperClipIcon v-else class="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
            <span class="min-w-0 break-all">
              <template v-if="row.file">
                {{ row.file.fileName }}（{{ formatFileSize(row.file.size) }}）
              </template>
              <template v-else>上傳中…</template>
            </span>
          </p>
        </div>
        <label v-else class="block">
          <span :class="labelClass">附件 {{ index + 1 }} 網址</span>
          <input
            v-model="row.url"
            maxlength="2048"
            type="text"
            inputmode="url"
            :class="inputClass"
            placeholder="https://example.com/document"
            @blur="normalizeRowUrl(row)"
          />
        </label>
        <button
          type="button"
          class="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
          :aria-label="`移除附件 ${index + 1}`"
          @click="removeRow(row.id)"
        >
          移除
        </button>
      </div>
      <p v-if="row.error" class="mt-2 text-sm text-red-700" role="alert">{{ row.error }}</p>
    </div>

    <div class="flex flex-wrap gap-2">
      <button type="button" :class="actionClass" :disabled="isFull" @click="addLink">
        ＋ 新增連結
      </button>
      <button type="button" :class="actionClass" :disabled="isFull" @click="fileInput?.click()">
        ＋ 上傳檔案
      </button>
      <input
        ref="fileInput"
        type="file"
        class="hidden"
        multiple
        :accept="ATTACHMENT_FILE_ACCEPT"
        @change="onFilesSelected"
      />
    </div>
    <p class="text-sm text-gray-500">
      可上傳 PDF、Word、Excel、PowerPoint、ODF 文件、PNG、JPG、WebP、TXT 或 CSV，單檔
      {{ MAX_FILE_SIZE_MB }} MB 以內，最多 {{ MAX_ATTACHMENTS }} 個附件。
    </p>
    <p v-if="uploadError" class="text-sm text-red-700" role="alert">{{ uploadError }}</p>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { PaperClipIcon } from '@heroicons/vue/24/outline';
  import type { ProposalAttachmentFile } from '~~/shared/types/bill';
  import { normalizeAttachmentUrl } from '~~/shared/utils/attachment';
  import {
    ATTACHMENT_FILE_ACCEPT,
    MAX_ATTACHMENT_FILE_SIZE,
    formatFileSize,
    getAttachmentFileRule,
  } from '~~/shared/utils/attachmentFile';
  import { createAttachmentRow, type AttachmentRow } from '~/utils/attachmentRows';

  withDefaults(defineProps<{ inputClass?: string; labelClass?: string }>(), {
    inputClass:
      'block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 shadow-sm',
    labelClass: 'mb-1 block text-sm font-medium text-gray-700',
  });

  const rows = defineModel<AttachmentRow[]>({ required: true });

  const MAX_ATTACHMENTS = 20;
  const MAX_FILE_SIZE_MB = MAX_ATTACHMENT_FILE_SIZE / 1024 / 1024;
  const actionClass =
    'inline-flex items-center rounded-lg border border-primary px-3 py-2 text-sm font-semibold text-primary hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-primary';

  const fileInput = ref<HTMLInputElement | null>(null);
  const uploadError = ref('');

  const isFull = computed(() => rows.value.length >= MAX_ATTACHMENTS);

  function addLink() {
    if (isFull.value) return;
    rows.value.push(createAttachmentRow());
  }

  function removeRow(id: number) {
    rows.value = rows.value.filter((row) => row.id !== id);
  }

  function normalizeRowUrl(row: AttachmentRow) {
    const url = normalizeAttachmentUrl(row.url);
    if (url) row.url = url;
  }

  function stripExtension(fileName: string) {
    return fileName.replace(/\.[^.]+$/, '') || fileName;
  }

  async function upload(file: File) {
    const pending = createAttachmentRow({ name: stripExtension(file.name), uploading: true });
    rows.value.push(pending);

    let uploaded: ProposalAttachmentFile | null = null;
    let message = '';
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch('/api/attachments', {
        method: 'POST',
        credentials: 'same-origin',
        body,
      });
      const data = await response.json().catch(() => null);
      if (response.ok) uploaded = data as ProposalAttachmentFile;
      else message = data?.message || data?.statusMessage || '上傳失敗';
    } catch {
      message = '上傳失敗，請檢查網路連線';
    }

    // The row may have been removed while the file was uploading.
    const row = rows.value.find((item) => item.id === pending.id);
    if (!row) return;
    if (uploaded) {
      row.file = uploaded;
      row.uploading = false;
    } else {
      removeRow(row.id);
      uploadError.value = `「${file.name}」${message}`;
    }
  }

  function onFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    uploadError.value = '';

    for (const file of files) {
      if (rows.value.length >= MAX_ATTACHMENTS) {
        uploadError.value = `附件不可超過 ${MAX_ATTACHMENTS} 個`;
        return;
      }
      if (!getAttachmentFileRule(file.name)) {
        uploadError.value = `「${file.name}」不支援這種檔案類型`;
        continue;
      }
      if (file.size > MAX_ATTACHMENT_FILE_SIZE) {
        uploadError.value = `「${file.name}」超過 ${MAX_FILE_SIZE_MB} MB`;
        continue;
      }
      upload(file);
    }
  }
</script>
