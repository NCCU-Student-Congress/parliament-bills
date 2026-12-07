<template>
  <section :aria-labelledby="headingId" class="grid gap-4 md:grid-cols-[1.15fr_0.85fr] lg:gap-6">
    <div
      class="rounded-xl border border-[#dcdce2] bg-white p-4 shadow-[0_10px_40px_rgba(0,0,36,0.06)] sm:p-5"
    >
      <div class="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 :id="headingId" class="text-xl font-black text-[#12122b]">會議日曆</h2>
        <div class="flex items-center gap-1">
          <button
            type="button"
            class="mr-1 shrink-0 rounded-full border border-[#dcdce2] px-2.5 py-0.5 text-xs font-bold text-[#5a5a70] transition hover:border-primary hover:text-primary"
            @click="selectDay(todayKey)"
          >
            今天
          </button>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#5a5a70] transition hover:bg-primary-50 hover:text-primary"
            aria-label="上個月"
            @click="shiftMonth(-1)"
          >
            <ChevronLeftIcon class="h-5 w-5" aria-hidden="true" />
          </button>
          <p
            class="w-28 whitespace-nowrap text-center text-base font-black text-[#12122b]"
            aria-live="polite"
          >
            {{ view.year }} 年 {{ view.month }} 月
          </p>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#5a5a70] transition hover:bg-primary-50 hover:text-primary"
            aria-label="下個月"
            @click="shiftMonth(1)"
          >
            <ChevronRightIcon class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        class="grid grid-cols-7 text-center text-xs font-black text-[#8a8aa0] md:text-sm"
        aria-hidden="true"
      >
        <span v-for="weekday in WEEKDAYS" :key="weekday" class="py-1">{{ weekday }}</span>
      </div>
      <div class="mt-1 grid grid-cols-7 gap-1">
        <button
          v-for="cell in calendarCells"
          :key="cell.key"
          type="button"
          class="flex h-11 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg text-sm font-bold transition sm:h-14 md:items-stretch md:justify-start md:gap-0.5 md:p-1.5"
          :class="dayClass(cell)"
          :aria-pressed="cell.key === selectedKey"
          :aria-current="cell.key === todayKey ? 'date' : undefined"
          :aria-label="dayLabel(cell)"
          @click="selectDay(cell.key)"
        >
          <span class="md:px-0.5 md:text-left">{{ cell.day }}</span>
          <span
            v-if="meetingsByDay.has(cell.key)"
            class="h-1.5 w-1.5 rounded-full md:hidden"
            :class="cell.key === selectedKey ? 'bg-white' : 'bg-accent'"
            aria-hidden="true"
          />
          <!-- Wide screens have room to name the meeting instead of only marking the day. -->
          <span
            v-if="meetingsByDay.has(cell.key)"
            class="hidden truncate rounded px-1 py-0.5 text-left text-xs leading-4 font-black md:block"
            :class="
              cell.key === selectedKey ? 'bg-white/15 text-white' : 'bg-accent/10 text-accent'
            "
            aria-hidden="true"
          >
            {{ cellMeetingLabel(cell.key) }}
          </span>
        </button>
      </div>
    </div>

    <div
      class="rounded-xl border border-[#dcdce2] bg-white p-4 shadow-[0_10px_40px_rgba(0,0,36,0.06)] sm:p-5"
    >
      <h3 class="mb-3 text-lg font-black text-[#12122b]">
        {{ formatDayHeading(selectedKey) }}會議
      </h3>
      <p v-if="pending" class="py-8 text-center text-sm font-bold text-[#5a5a70]">載入中...</p>
      <ul v-else-if="selectedMeetings.length" class="space-y-3">
        <li v-for="meeting in selectedMeetings" :key="meeting.id">
          <NuxtLink
            :to="`/sessions/${meeting.session}/meetings/${meeting.id}`"
            class="block rounded-xl border border-gray-200 p-4 transition hover:border-primary hover:shadow-md"
          >
            <div class="mb-2 flex flex-wrap items-center gap-2">
              <span
                class="inline-flex items-center rounded-full bg-primary px-2.5 py-0.5 text-xs font-black text-white"
              >
                {{ meeting.meetingTypeName || '大會' }}
              </span>
              <span class="text-sm font-bold text-[#5a5a70]">{{
                formatTime(meeting.meetingDate)
              }}</span>
            </div>
            <h4 class="font-bold text-gray-900">{{ meeting.title }}</h4>
            <p v-if="meeting.location" class="mt-1 text-sm text-gray-600">{{ meeting.location }}</p>
            <p v-if="meeting.hasOnlineMeeting" class="mt-1 text-sm text-gray-600">提供線上會議</p>
            <p class="mt-3 text-sm font-semibold text-primary">
              {{ meeting.proposalCount }} 筆議案 →
            </p>
          </NuxtLink>
        </li>
      </ul>
      <p v-else class="py-8 text-center text-sm font-bold text-[#5a5a70]">當日無會議。</p>
    </div>
  </section>
</template>

<script setup lang="ts">
  import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/24/outline';
  import type { ScheduledMeeting } from '~~/shared/types/bill';

  const props = defineProps<{ meetings: ScheduledMeeting[]; pending?: boolean }>();
  const headingId = useId();

  const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
  const DAY_MS = 24 * 60 * 60 * 1000;

  // en-CA formats as YYYY-MM-DD, which doubles as a sortable key for a Taipei calendar day.
  const taipeiDayFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const taipeiTimeFormatter = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  // Calendar cells are built from UTC dates so the grid never depends on the runtime's timezone.
  const utcDayKey = (time: number) => new Date(time).toISOString().slice(0, 10);
  const parseDayKey = (key: string) => {
    const [year, month, day] = key.split('-').map(Number) as [number, number, number];
    return { year, month, day };
  };

  // Shared with the client so a render near midnight hydrates with the server's "today".
  const todayKey = useState('meeting-calendar-today', () => taipeiDayFormatter.format(new Date()));
  const selectedKey = ref(todayKey.value);
  const view = ref(monthOf(todayKey.value));

  function monthOf(key: string) {
    const { year, month } = parseDayKey(key);
    return { year, month };
  }

  const meetingsByDay = computed(() => {
    const days = new Map<string, ScheduledMeeting[]>();
    for (const meeting of props.meetings) {
      const key = taipeiDayFormatter.format(new Date(meeting.meetingDate));
      const items = days.get(key) ?? [];
      items.push(meeting);
      days.set(key, items);
    }
    for (const items of days.values()) {
      items.sort((a, b) => Date.parse(a.meetingDate) - Date.parse(b.meetingDate) || a.id - b.id);
    }
    return days;
  });

  const calendarCells = computed(() => {
    const { year, month } = view.value;
    const first = Date.UTC(year, month - 1, 1);
    const leadingDays = new Date(first).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    // Only the weeks the month spans, so most months take five rows instead of six.
    const weeks = Math.ceil((leadingDays + daysInMonth) / 7);
    const start = first - leadingDays * DAY_MS;
    return Array.from({ length: weeks * 7 }, (_, index) => {
      const key = utcDayKey(start + index * DAY_MS);
      const date = parseDayKey(key);
      return { key, day: date.day, inMonth: date.month === month };
    });
  });

  const selectedMeetings = computed(() => meetingsByDay.value.get(selectedKey.value) ?? []);

  function selectDay(key: string) {
    selectedKey.value = key;
    view.value = monthOf(key);
  }

  function shiftMonth(delta: number) {
    const date = new Date(Date.UTC(view.value.year, view.value.month - 1 + delta, 1));
    view.value = { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
  }

  function dayClass(cell: { key: string; inMonth: boolean }) {
    if (cell.key === selectedKey.value) return 'bg-primary text-white';
    if (cell.key === todayKey.value)
      return 'text-accent ring-2 ring-inset ring-accent hover:bg-primary-50';
    return `${cell.inMonth ? 'text-[#12122b]' : 'text-[#b4b4c4]'} hover:bg-primary-50`;
  }

  // A cell fits one line, so a day with several meetings shows how many instead of each name.
  function cellMeetingLabel(key: string) {
    const meetings = meetingsByDay.value.get(key) ?? [];
    if (meetings.length > 1) return `${meetings.length} 場會議`;
    return meetings[0]?.meetingTypeName || '大會';
  }

  function dayLabel(cell: { key: string }) {
    const { month, day } = parseDayKey(cell.key);
    const count = meetingsByDay.value.get(cell.key)?.length ?? 0;
    return `${month}月${day}日，${count ? `${count} 場會議` : '無會議'}`;
  }

  function formatDayHeading(key: string) {
    const { year, month, day } = parseDayKey(key);
    const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
    return `${month}月${day}日（週${weekday}）`;
  }

  function formatTime(value: string) {
    return taipeiTimeFormatter.format(new Date(value));
  }
</script>
