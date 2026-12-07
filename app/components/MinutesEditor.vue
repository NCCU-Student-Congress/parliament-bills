<template>
  <section class="rounded-lg border border-[#dcdce2] bg-white p-5 shadow-sm">
    <h2 class="text-xl font-bold text-[#12122b]">製作會議記錄</h2>
    <p class="mt-1 text-sm text-gray-600">選擇會議後填寫決議與散會時間，儲存後即可下載 PDF。</p>

    <label class="mt-5 block font-semibold" for="minutes-meeting">
      會議
      <select
        id="minutes-meeting"
        class="control mt-2"
        :value="meetingId"
        :disabled="loading || saving || downloading"
        @change="selectMeeting"
      >
        <option value="0">請選擇會議</option>
        <option v-for="meeting in [...meetings].reverse()" :key="meeting.id" :value="meeting.id">
          {{ meeting.title }}（{{ meeting.meetingTypeName }}）
        </option>
      </select>
    </label>

    <div v-if="loading" class="mt-5 py-6 text-center"><LoadingSpinner /></div>
    <p v-else-if="loadError" role="alert" class="mt-5 text-red-700">{{ loadError }}</p>
    <form v-else-if="selectedMeeting" class="mt-6" @submit.prevent="saveDecisions">
      <p class="mb-5 text-sm text-gray-600">
        {{ formatDateTime(selectedMeeting.meetingDate) }}／{{
          selectedMeeting.location || '未設定地點'
        }}
      </p>
      <div class="space-y-4">
        <template v-for="item in orderedItems" :key="item.key">
          <div
            v-if="item.kind === 'heading'"
            class="flex flex-wrap items-center gap-1"
            :class="item.empty ? 'mt-3 rounded-lg bg-gray-100 px-3 py-2' : 'pt-3'"
          >
            <h3
              class="min-w-0 text-lg font-bold"
              :class="item.empty ? 'text-gray-500' : 'text-[#12122b]'"
            >
              <AgendaHangingText :text="item.title" />
            </h3>
            <div v-if="item.closing" class="flex items-center gap-1 whitespace-nowrap">
              <span class="text-lg font-bold text-[#12122b]">（</span>
              <label class="sr-only" for="minutes-closing-hour">散會小時</label>
              <select
                id="minutes-closing-hour"
                v-model="closingHour"
                name="closingHour"
                class="control time-select"
                :required="Boolean(closingMinute)"
              >
                <option value="">--</option>
                <option v-for="hour in hours" :key="hour" :value="hour">{{ hour }}</option>
              </select>
              <span>時</span>
              <label class="sr-only" for="minutes-closing-minute">散會分鐘</label>
              <select
                id="minutes-closing-minute"
                v-model="closingMinute"
                name="closingMinute"
                class="control time-select"
                :required="Boolean(closingHour)"
              >
                <option value="">--</option>
                <option v-for="minute in minutes" :key="minute" :value="minute">
                  {{ minute }}
                </option>
              </select>
              <span>分）</span>
            </div>
          </div>
          <article v-else class="rounded-lg border border-gray-200 p-4">
            <h4 :id="`title-${item.key}`" class="whitespace-pre-wrap font-semibold text-[#12122b]">
              <AgendaHangingText :text="item.title" />
            </h4>
            <label class="mt-3 block" :for="`discussion-${item.key}`">
              <span class="mb-1 block text-sm font-semibold">討論</span>
            </label>
            <textarea
              :id="`discussion-${item.key}`"
              v-model="discussionDrafts[item.key]"
              v-auto-resize
              :name="`discussion-${item.key}`"
              class="control auto-resize-textarea"
              rows="1"
              maxlength="10000"
              :aria-describedby="`title-${item.key}`"
              placeholder="請輸入討論；沒有可留白"
            ></textarea>
            <label class="mt-3 block" :for="`decision-${item.key}`">
              <span class="mb-1 block text-sm font-semibold">決議</span>
            </label>
            <textarea
              :id="`decision-${item.key}`"
              v-model="decisionDrafts[item.key]"
              v-auto-resize
              :name="`decision-${item.key}`"
              class="control auto-resize-textarea"
              rows="1"
              maxlength="10000"
              :aria-describedby="`title-${item.key}`"
              placeholder="請輸入決議；可暫時留白"
            ></textarea>
          </article>
        </template>
      </div>
      <p v-if="!hasDecisionItems" class="rounded-lg bg-gray-50 p-5 text-gray-600">
        本場會議尚無可填寫決議的項目。
      </p>
      <div class="mt-5 flex flex-wrap items-center gap-3">
        <LoadingButton
          class="btn btn-primary"
          type="submit"
          :loading="saving"
          loading-label="儲存中"
          :disabled="downloading || !dirty"
        >
          儲存會議記錄
        </LoadingButton>
        <LoadingButton
          class="btn btn-secondary"
          type="button"
          :loading="downloading"
          loading-label="製作 PDF 中"
          :disabled="loading || saving || dirty"
          @click="downloadPdf"
        >
          下載 PDF
        </LoadingButton>
        <span v-if="dirty" class="text-sm text-amber-800">有未儲存的修改</span>
        <Transition name="save-notice">
          <span v-if="saveNotice && !dirty" role="status" class="text-sm text-green-700">
            {{ saveNotice }}
          </span>
        </Transition>
      </div>
      <p v-if="actionError" role="alert" class="mt-3 text-sm text-red-700">
        {{ actionError }}
      </p>
    </form>
  </section>
</template>

<script setup lang="ts">
  import type {
    AgendaEntry,
    Meeting,
    MeetingDecision,
    MeetingMinutes,
    Proposal,
  } from '~~/shared/types/bill';
  import { agendaLines, normalizeAgenda } from '~~/shared/utils/agenda';
  import { vAutoResize } from '~/utils/autoResizeTextarea';

  type MinutesItem =
    | { kind: 'heading'; key: string; title: string; closing: boolean; empty: boolean }
    | { kind: 'proposal'; key: string; title: string; proposalId: number }
    | { kind: 'text'; key: string; title: string; decisionKey: string };

  const props = defineProps<{ meetings: Meeting[] }>();
  const meetingId = ref(0);
  const selectedMeeting = computed(() =>
    props.meetings.find((item) => item.id === meetingId.value),
  );
  const proposals = ref<Proposal[]>([]);
  const entries = ref<AgendaEntry[]>([]);
  const discussionDrafts = ref<Record<string, string>>({});
  const decisionDrafts = ref<Record<string, string>>({});
  const closingHour = ref('');
  const closingMinute = ref('');
  const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'));
  const minutes = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, '0'));
  const savedSnapshot = ref('');
  const loading = ref(false);
  const saving = ref(false);
  const downloading = ref(false);
  const loadError = ref('');
  const actionError = ref('');
  const saveNotice = ref('');
  let saveNoticeTimer: ReturnType<typeof setTimeout> | undefined;

  function clearSaveNotice() {
    if (saveNoticeTimer) clearTimeout(saveNoticeTimer);
    saveNoticeTimer = undefined;
    saveNotice.value = '';
  }

  const orderedItems = computed<MinutesItem[]>(() => {
    const items: MinutesItem[] = [];
    const lines = agendaLines(entries.value, proposals.value, { keepEmptySections: true });
    for (const [index, line] of lines.entries()) {
      if (line.entry.kind === 'heading') {
        items.push({
          kind: 'heading',
          key: `heading-${index}`,
          title: line.text,
          closing: line.entry.content.endsWith('、散會'),
          empty: line.empty,
        });
      } else if (line.entry.kind === 'proposal' && line.entry.proposalId !== null) {
        items.push({
          kind: 'proposal',
          key: `proposal-${line.entry.proposalId}`,
          title: line.text,
          proposalId: line.entry.proposalId,
        });
      } else if (line.entry.kind === 'text' && line.entry.decisionKey) {
        items.push({
          kind: 'text',
          key: `text-${line.entry.decisionKey}`,
          title: line.text,
          decisionKey: line.entry.decisionKey,
        });
      }
    }
    return items;
  });
  const hasDecisionItems = computed(() =>
    orderedItems.value.some((item) => item.kind !== 'heading'),
  );
  const decisionPayload = computed<MeetingDecision[]>(() =>
    orderedItems.value.flatMap<MeetingDecision>((item) => {
      if (item.kind === 'heading') return [];
      const discussion = (discussionDrafts.value[item.key] ?? '').trim();
      const decision = (decisionDrafts.value[item.key] ?? '').trim();
      // Same key order as the server's reply, so the saved snapshot compares equal.
      return item.kind === 'proposal'
        ? [{ proposalId: item.proposalId, discussion, decision }]
        : [{ decisionKey: item.decisionKey, discussion, decision }];
    }),
  );

  const closingTime = computed(() =>
    closingHour.value || closingMinute.value ? `${closingHour.value}:${closingMinute.value}` : '',
  );
  const currentSnapshot = computed(() =>
    JSON.stringify({ decisions: decisionPayload.value, closingTime: closingTime.value }),
  );

  const dirty = computed(() =>
    Boolean(
      selectedMeeting.value && !loading.value && currentSnapshot.value !== savedSnapshot.value,
    ),
  );

  function warnBeforeUnload(event: BeforeUnloadEvent) {
    if (!dirty.value) return;
    event.preventDefault();
  }

  onMounted(() => window.addEventListener('beforeunload', warnBeforeUnload));
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', warnBeforeUnload);
    clearSaveNotice();
  });

  function selectMeeting(event: Event) {
    const select = event.target as HTMLSelectElement;
    const nextId = Number(select.value);
    if (dirty.value && !window.confirm('會議記錄尚未儲存，確定要切換會議嗎？')) {
      select.value = String(meetingId.value);
      return;
    }
    meetingId.value = nextId;
  }

  watch(meetingId, async (id, _oldId, onCleanup) => {
    proposals.value = [];
    entries.value = [];
    discussionDrafts.value = {};
    decisionDrafts.value = {};
    closingHour.value = '';
    closingMinute.value = '';
    savedSnapshot.value = '';
    loadError.value = '';
    actionError.value = '';
    clearSaveNotice();
    loading.value = Boolean(id);
    if (!id || !selectedMeeting.value) return;
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    try {
      const [meetingProposals, agenda, meetingMinutes] = await Promise.all([
        $fetch<Proposal[]>(`/api/meetings/${id}/proposals`, FRESH_FETCH_OPTIONS),
        $fetch<AgendaEntry[]>(`/api/meetings/${id}/agenda`, FRESH_FETCH_OPTIONS),
        $fetch<MeetingMinutes>(`/api/meetings/${id}/minutes`),
      ]);
      if (cancelled) return;
      proposals.value = meetingProposals;
      entries.value = normalizeAgenda(selectedMeeting.value, meetingProposals, agenda);
      if (entries.value.some((entry) => entry.kind === 'text' && !entry.decisionKey)) {
        throw new Error('議程文字項目缺少識別碼，請重新儲存議程');
      }
      const saved = new Map(
        meetingMinutes.decisions.map((item) => [
          item.proposalId !== undefined
            ? `proposal-${item.proposalId}`
            : `text-${item.decisionKey}`,
          item,
        ]),
      );
      const decisionItems = orderedItems.value.filter((item) => item.kind !== 'heading');
      discussionDrafts.value = Object.fromEntries(
        decisionItems.map((item) => [item.key, saved.get(item.key)?.discussion ?? '']),
      );
      decisionDrafts.value = Object.fromEntries(
        decisionItems.map((item) => [item.key, saved.get(item.key)?.decision ?? '']),
      );
      closingHour.value = meetingMinutes.closingTime.slice(0, 2);
      closingMinute.value = meetingMinutes.closingTime.slice(3, 5);
      savedSnapshot.value = currentSnapshot.value;
    } catch (error) {
      if (!cancelled) loadError.value = error instanceof Error ? error.message : '載入失敗';
    } finally {
      if (!cancelled) loading.value = false;
    }
  });

  async function saveDecisions() {
    if (!selectedMeeting.value || !dirty.value || saving.value) return;
    actionError.value = '';
    clearSaveNotice();
    saving.value = true;
    const id = meetingId.value;
    const decisions = decisionPayload.value;
    const submittedClosingTime = closingTime.value;
    try {
      const saved = await $fetch<MeetingMinutes>(`/api/meetings/${id}/minutes`, {
        method: 'PUT',
        body: { decisions, closingTime: submittedClosingTime },
      });
      if (meetingId.value !== id) return;
      savedSnapshot.value = JSON.stringify(saved);
      saveNotice.value = '會議記錄已儲存';
      saveNoticeTimer = setTimeout(clearSaveNotice, 3000);
    } catch (error) {
      if (meetingId.value === id) {
        actionError.value = error instanceof Error ? error.message : '儲存失敗';
      }
    } finally {
      saving.value = false;
    }
  }

  async function downloadPdf() {
    if (!selectedMeeting.value || dirty.value || downloading.value) return;
    actionError.value = '';
    downloading.value = true;
    try {
      const id = meetingId.value;
      const [latestProposals, latestAgenda, latestMinutes] = await Promise.all([
        $fetch<Proposal[]>(`/api/meetings/${id}/proposals`, FRESH_FETCH_OPTIONS),
        $fetch<AgendaEntry[]>(`/api/meetings/${id}/agenda`, FRESH_FETCH_OPTIONS),
        $fetch<MeetingMinutes>(`/api/meetings/${id}/minutes`),
      ]);
      const { createMeetingMinutesPdf, downloadPdfFile } = await import('~/utils/meetingPdf');
      const bytes = await createMeetingMinutesPdf(
        selectedMeeting.value,
        normalizeAgenda(selectedMeeting.value, latestProposals, latestAgenda),
        latestProposals,
        latestMinutes.decisions,
        latestMinutes.closingTime,
      );
      downloadPdfFile(bytes, `${selectedMeeting.value.title}-會議記錄`);
    } catch (error) {
      actionError.value = error instanceof Error ? error.message : '下載失敗';
    } finally {
      downloading.value = false;
    }
  }

  function formatDateTime(value: string) {
    return new Date(value).toLocaleString('zh-TW', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  }

  defineExpose({ hasUnsavedChanges: () => dirty.value });
</script>

<style scoped>
  .control {
    width: 100%;
    border: 1px solid #a9a9b3;
    border-radius: 8px;
    background: #fff;
    padding: 0.65rem 0.75rem;
    font: inherit;
    font-size: max(1rem, 1em);
  }
  .time-select {
    width: auto;
  }
  @media (prefers-reduced-motion: no-preference) {
    .save-notice-leave-active {
      transition: opacity 0.4s ease;
    }
    .save-notice-leave-to {
      opacity: 0;
    }
  }
</style>
