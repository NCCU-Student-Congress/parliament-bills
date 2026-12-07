<template>
  <div class="container mx-auto py-8 sm:px-4">
    <nav class="mb-6 text-sm text-gray-600" aria-label="麵包屑">
      <NuxtLink to="/" class="hover:text-primary">首頁</NuxtLink>
      <span class="mx-2">/</span>
      <span class="text-gray-900">開源授權聲明</span>
    </nav>

    <div class="mb-8">
      <h1 class="mb-2 text-3xl font-bold text-gray-900">開源授權聲明</h1>
      <p class="text-gray-600">本系統使用的開源程式碼與素材，以及其著作權與授權條款。</p>
    </div>

    <div class="space-y-6">
      <section
        v-for="section in sections"
        :key="section.title"
        class="rounded-lg border border-gray-200 bg-white p-5 shadow-sm"
      >
        <h2 class="mb-3 text-xl font-bold text-gray-900">{{ section.title }}</h2>
        <div class="space-y-3 text-sm leading-relaxed text-gray-700">
          <p v-for="(paragraph, index) in section.paragraphs" :key="index" class="break-words">
            <template v-for="(part, partIndex) in paragraph" :key="partIndex">
              <a
                v-if="part.type === 'link'"
                :href="part.value"
                target="_blank"
                rel="noopener noreferrer"
                class="underline underline-offset-2 hover:text-primary"
                >{{ part.value }}</a
              >
              <code v-else-if="part.type === 'code'" class="rounded bg-gray-100 px-1 break-all">{{
                part.value
              }}</code>
              <template v-else>{{ part.value }}</template>
            </template>
          </p>
        </div>
      </section>

      <section class="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
        <h2 class="mb-3 text-xl font-bold text-gray-900">npm 套件</h2>
        <p class="mb-4 text-sm leading-relaxed text-gray-700">
          以下套件的程式碼包含在本系統中，依各自的授權條款使用。
        </p>
        <p v-if="isDev" class="text-sm text-gray-600">
          套件清單在建置時產生，開發模式下不提供；請用 <code>pnpm preview</code> 檢視。
        </p>
        <p
          v-else-if="npmStatus === 'error' || (npmStatus === 'success' && !npmLicenses?.length)"
          class="text-sm text-gray-600"
        >
          無法載入套件清單，請稍後再試。
        </p>
        <p v-else-if="npmStatus !== 'success'" class="text-sm text-gray-600">載入中...</p>
        <ul v-else class="divide-y divide-gray-200 border-y border-gray-200">
          <li v-for="pkg in npmLicenses" :key="`${pkg.name}@${pkg.versions.join()}`">
            <details>
              <summary class="cursor-pointer py-3 text-sm text-gray-900">
                <span class="font-semibold break-all">{{ pkg.name }}</span>
                <span class="ml-1.5 text-gray-600"
                  >{{ pkg.versions.join('、') }} · {{ pkg.license }}</span
                >
              </summary>
              <pre
                v-if="pkg.text"
                class="mb-3 overflow-x-auto rounded bg-gray-50 p-3 text-xs whitespace-pre-wrap text-gray-700"
                >{{ pkg.text }}</pre>
              <p v-else class="mb-3 text-sm text-gray-600">
                此套件未附授權全文，授權條款為 {{ pkg.license }}。
              </p>
            </details>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<script setup>
  import notices from '~~/THIRD_PARTY_NOTICES.md?raw';
  import { NPM_LICENSES_PATH } from '~~/shared/types/npmLicense';

  usePublicSeo(
    '開源授權聲明',
    '政大學生議會議案系統使用的開源程式碼與素材授權聲明。',
    '/open-source-licenses',
  );

  // THIRD_PARTY_NOTICES.md stays the single source; each `##` heading becomes a section and each
  // blank-line-separated block a paragraph, with only inline code and bare URLs marked up.
  const sections = notices
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [title, ...body] = block.split('\n');
      const paragraphs = body
        .join('\n')
        .split(/\n\s*\n/)
        .map((text) => text.trim().replace(/\s*\n\s*/g, ' '))
        .filter(Boolean)
        .map(parseInline);
      return { title: title.trim(), paragraphs };
    });

  // The build writes this list next to the site's static files, so only the browser can fetch it.
  const isDev = import.meta.dev;
  const { data: npmLicenses, status: npmStatus } = useFetch(NPM_LICENSES_PATH, {
    server: false,
    lazy: true,
    immediate: !isDev,
  });

  // A URL runs over printable ASCII and stops before trailing punctuation, a space or CJK text.
  function parseInline(text) {
    return text
      .split(/(`[^`]+`|https?:\/\/[\x21-\x7e]+?(?=[.,)]?(?:[^\x21-\x7e]|$)))/)
      .filter(Boolean)
      .map((value) => {
        if (value.startsWith('`')) return { type: 'code', value: value.slice(1, -1) };
        if (/^https?:\/\//.test(value)) return { type: 'link', value };
        return { type: 'text', value };
      });
  }
</script>
