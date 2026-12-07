<template>
  <div class="lg:flex lg:flex-1 lg:flex-col">
    <section class="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
      <div
        class="flex flex-col gap-5 rounded-xl border border-[#dcdce2] bg-white p-6 shadow-[0_10px_40px_rgba(0,0,36,0.06)] sm:flex-row sm:items-center sm:justify-between lg:py-4"
      >
        <div class="min-w-0">
          <h1 class="text-3xl font-black leading-tight text-[#12122b] sm:text-4xl">
            {{ SITE_CONFIG.name }}
          </h1>
          <p class="mt-2 font-bold leading-relaxed text-[#5a5a70]">
            查詢議案，並提供秘書處草擬議事文件的日常工作入口。
          </p>
        </div>
        <div class="flex shrink-0 flex-wrap gap-3">
          <NuxtLink to="/sessions" class="btn btn-primary">議案查詢</NuxtLink>
          <NuxtLink to="/proposals/new" class="btn btn-secondary">新增議案</NuxtLink>
        </div>
      </div>

      <dl
        class="grid grid-cols-3 divide-x divide-white/15 overflow-hidden rounded-xl bg-gradient-to-br from-[#1c1c4a] via-[#000024] to-[#000018] text-white shadow-[0_10px_40px_rgba(0,0,36,0.16)]"
      >
        <div
          v-for="tile in statTiles"
          :key="tile.label"
          class="flex min-w-0 flex-col-reverse justify-center gap-1 px-3 py-5 sm:px-6 lg:py-4"
        >
          <dt class="text-sm font-bold text-white/65">{{ tile.label }}</dt>
          <dd class="whitespace-nowrap text-2xl font-black sm:text-4xl">{{ tile.value }}</dd>
        </div>
      </dl>
    </section>

    <MeetingCalendar class="mt-4 lg:flex-1" :meetings="meetings ?? []" :pending="meetingsPending" />
  </div>
</template>

<script setup>
  import { SITE_URL } from '~~/shared/utils/seo';
  import { SITE_CONFIG } from '~/utils/constants.js';

  // On computer screens the home page fills exactly one screen; see app/layouts/default.vue.
  definePageMeta({ fillViewport: true });

  usePublicSeo(SITE_CONFIG.name, '查詢國立政治大學學生議會各會期、會議與已排案議案資料。', '/');
  useHead({
    script: [
      {
        type: 'application/ld+json',
        innerHTML: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: SITE_CONFIG.name,
          url: `${SITE_URL}/`,
        }),
      },
    ],
  });

  // A failed load leaves the calendar empty or a count as a dash instead of failing the home page.
  const [{ data: meetings, pending: meetingsPending }, { data: stats }] = await Promise.all([
    usePrefetchableFetch('/api/meetings/scheduled'),
    usePrefetchableFetch('/api/bills/stats'),
  ]);

  const statTiles = computed(() => [
    { label: '目前會期', value: formatTermCode(getCurrentTerm()) },
    { label: '議案總數', value: stats.value?.totalBills ?? '–' },
    { label: '本期議案', value: stats.value?.currentTermBills ?? '–' },
  ]);

  import { formatTermCode, getCurrentTerm } from '../../shared/utils/term.js';
</script>
