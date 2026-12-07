<template>
  <div class="container mx-auto max-w-6xl py-8 sm:px-4">
    <div class="mb-8">
      <h1 class="mb-2 text-3xl font-bold text-gray-900">議案查詢</h1>
      <p class="text-gray-600">搜尋已排入會議的議案，或點選會期，再選擇會議查看議案。</p>
      <NuxtLink
        to="/proposals/new"
        class="mt-4 inline-flex items-center rounded-lg bg-primary px-4 py-2 text-white transition-colors hover:bg-primary-600"
      >
        新增議案
      </NuxtLink>
    </div>

    <search class="search-panel mb-8 block">
      <!-- A plain GET form, so the URL alone runs the same search. -->
      <form action="/sessions" method="get" @submit.prevent="submitSearch">
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="search-field">
            <label for="search-keyword" class="search-label">關鍵字</label>
            <input
              id="search-keyword"
              v-model="form.q"
              name="q"
              type="search"
              class="search-control"
              placeholder="案由、說明"
              enterkeyhint="search"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
            />
          </div>
          <div class="search-field">
            <label for="search-proposer" class="search-label">提案人／提案單位</label>
            <input
              id="search-proposer"
              v-model="form.proposer"
              name="proposer"
              type="search"
              class="search-control"
              placeholder="例如：秘書處"
              enterkeyhint="search"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
            />
          </div>
        </div>
        <div class="mt-4 flex flex-wrap gap-3">
          <button type="submit" class="btn btn-primary">搜尋</button>
          <NuxtLink v-if="isSearching" to="/sessions" class="btn btn-secondary">清除搜尋</NuxtLink>
        </div>
      </form>
    </search>

    <section v-if="isSearching" aria-labelledby="search-results-title">
      <h2 id="search-results-title" class="mb-2 text-xl font-bold text-gray-900">搜尋結果</h2>
      <p class="mb-5 text-gray-600" aria-live="polite">
        {{ searchPending ? '搜尋中…' : `符合 ${results.length} 筆議案` }}
      </p>
      <div v-if="!searchPending && results.length" class="grid gap-4">
        <BillCard v-for="bill in results" :key="bill.id" :bill="bill" />
      </div>
      <div
        v-else-if="!searchPending"
        class="rounded-lg border border-gray-200 bg-white p-8 text-center text-gray-600"
      >
        找不到符合搜尋條件的議案。
      </div>
    </section>

    <template v-else>
      <div v-if="pending || sessionsPending" class="py-12 text-center text-gray-600">載入中...</div>
      <div
        v-else-if="scheduledSessions.length"
        class="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
      >
        <NuxtLink
          v-for="(session, index) in scheduledSessions"
          :key="session.id"
          :to="`/sessions/${session.id}`"
          :prefetch="index === 0"
          class="rounded-lg bg-white p-6 shadow-md transition-shadow duration-300 hover:shadow-lg"
        >
          <p class="mb-2 text-sm font-semibold text-primary">
            {{ session.title || formatTermLabel(session.id) }}
          </p>
          <h2 class="text-xl font-bold text-gray-900">學生議會</h2>
          <p class="mt-2 text-sm text-gray-600">查看本會期已排案的會議</p>
        </NuxtLink>
      </div>
      <div v-else class="rounded-lg border border-gray-200 bg-white p-8 text-center text-gray-600">
        尚無已排案的會議。
      </div>
    </template>
  </div>
</template>

<script setup>
  import { computed, reactive, watch } from 'vue';
  import { formatTermLabel } from '../../../shared/utils/term';
  import { SITE_CONFIG } from '~/utils/constants.js';

  const route = useRoute();
  const queryText = (value) => (Array.isArray(value) ? value[0] : (value ?? '')).toString().trim();
  const search = computed(() => ({
    q: queryText(route.query.q),
    proposer: queryText(route.query.proposer),
  }));
  const isSearching = computed(() => Boolean(search.value.q || search.value.proposer));

  const form = reactive({ ...search.value });
  // Back and forward change the URL, so the fields follow it.
  watch(search, (value) => Object.assign(form, value));

  const [
    { data: meetingsData, pending, error },
    { data: sessionsData, pending: sessionsPending, error: sessionsError },
    { data: billsData, pending: searchPending, execute: loadBills },
  ] = await Promise.all([
    usePrefetchableFetch('/api/meetings/scheduled'),
    useSessions(),
    // Every proposal is only needed once someone searches.
    useFetch('/api/bills', { key: 'search-bills', immediate: isSearching.value }),
  ]);
  if (error.value) throw createError(error.value);
  if (sessionsError.value) throw createError(sessionsError.value);

  watch(isSearching, (active) => {
    if (active && !billsData.value) loadBills();
  });

  const scheduledSessions = computed(() => {
    const ids = new Set((meetingsData.value ?? []).map((meeting) => meeting.session));
    return (sessionsData.value ?? []).filter((session) => ids.has(session.id));
  });

  const results = computed(() =>
    (billsData.value ?? [])
      .filter(
        (bill) =>
          bill.meetings.length > 0 &&
          matchesBillSearch(bill, { keyword: search.value.q, proposer: search.value.proposer }),
      )
      .sort((a, b) => b.proposedAt.localeCompare(a.proposedAt) || b.id - a.id),
  );

  function submitSearch() {
    const query = Object.fromEntries(
      Object.entries({ q: form.q.trim(), proposer: form.proposer.trim() }).filter(
        ([, value]) => value,
      ),
    );
    return navigateTo({ path: '/sessions', query });
  }

  usePublicSeo('議案查詢', `查詢${SITE_CONFIG.fullName}歷屆會期、會議與已排案議案。`, '/sessions');
  // Result pages repeat proposals indexed elsewhere, so only the plain page is indexed.
  useSeoMeta({ robots: () => (isSearching.value ? 'noindex, follow' : 'index, follow') });
</script>

<style scoped>
  .search-panel {
    border: 1px solid #dcdce2;
    border-radius: 12px;
    background: #fff;
    padding: 1.25rem;
    box-shadow: 0 10px 40px rgba(0, 0, 36, 0.05);
  }

  .search-field {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .search-label {
    color: #12122b;
    font-size: 0.875rem;
    font-weight: 900;
  }

  .search-control {
    width: 100%;
    border: 1px solid #dcdce2;
    border-radius: 8px;
    background: #fff;
    padding: 0.6rem 0.75rem;
    color: #12122b;
    font-size: 0.925rem;
    font-weight: 650;
  }

  .search-control::placeholder {
    color: #5a5a70;
  }

  /* Below 16px, iOS Safari zooms the page when a field is focused. */
  @media (max-width: 639px) {
    .search-panel {
      padding: 1rem;
    }

    .search-control {
      font-size: 1rem;
    }
  }
</style>
