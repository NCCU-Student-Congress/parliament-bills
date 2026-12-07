<template>
  <footer class="border-t border-primary bg-primary text-white print:hidden">
    <div class="mx-auto max-w-7xl px-4 py-6 md:py-5">
      <div class="flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
        <!-- 組織資訊 -->
        <div>
          <p class="mb-1 text-lg font-black">國立政治大學學生議會</p>
          <p class="text-sm font-bold text-white/90">NCCU STUDENT CONGRESS</p>
        </div>

        <!-- 社群媒體連結與版權資訊 -->
        <!-- 寬螢幕併成一行，讓頁尾高度只由左側兩行決定 -->
        <div class="flex flex-col items-start gap-2 md:flex-row md:items-center md:gap-3">
          <!-- 未來社群媒體連結放置於此 -->
          <NuxtLink
            to="/open-source-licenses"
            class="text-sm text-white/70 underline-offset-4 hover:text-white hover:underline"
          >
            開源授權聲明
          </NuxtLink>
          <span class="hidden text-sm text-white/40 md:inline" aria-hidden="true">·</span>
          <p class="text-sm text-white/70">© {{ currentYear }} 國立政治大學學生議會秘書處</p>
        </div>
      </div>
    </div>
  </footer>
</template>

<script setup>
  const currentYear = new Date().getFullYear();
</script>
