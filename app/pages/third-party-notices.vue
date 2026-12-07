<template>
  <div class="container mx-auto py-8 sm:px-4">
    <nav class="mb-6 text-sm text-gray-600" aria-label="麵包屑">
      <NuxtLink to="/" class="hover:text-primary">首頁</NuxtLink>
      <span class="mx-2">/</span>
      <span class="text-gray-900">第三方授權聲明</span>
    </nav>

    <div class="mb-8">
      <h1 class="mb-2 text-3xl font-bold text-gray-900">第三方授權聲明</h1>
      <p class="text-gray-600">本系統使用的第三方程式碼與素材，以及其著作權與授權條款。</p>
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
    </div>
  </div>
</template>

<script setup>
  import notices from '~~/THIRD_PARTY_NOTICES.md?raw';

  usePublicSeo(
    '第三方授權聲明',
    '政大學生議會議案系統使用的第三方程式碼與素材授權聲明。',
    '/third-party-notices',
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

  function parseInline(text) {
    return text
      .split(/(`[^`]+`|https?:\/\/[^\s]+?(?=[.,，。)]?(?:\s|$)))/)
      .filter(Boolean)
      .map((value) => {
        if (value.startsWith('`')) return { type: 'code', value: value.slice(1, -1) };
        if (/^https?:\/\//.test(value)) return { type: 'link', value };
        return { type: 'text', value };
      });
  }
</script>
