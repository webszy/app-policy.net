<script setup lang="ts">
defineProps<{ title: string, intro: string, label?: string, status?: string }>()
</script>

<template>
  <div class="public-design content-page"><div class="design-width">
    <SiteBreadcrumb :items="[{ label: label ?? title }]" />
    <article><header><p v-if="status" class="content-status">{{ status }}</p><h1>{{ title }}</h1><p>{{ intro }}</p></header>
      <div class="content-sections"><slot /></div>
    </article>
  </div></div>
</template>

<style>
.content-page { padding-bottom: clamp(48px, 6vw, 88px); }
.content-page article { max-width: 760px; }
.content-page article > header { margin-block: 16px 30px; }
.content-page h1 { font-size: clamp(34px, 4vw, 54px); font-weight: 500; line-height: 1.08; letter-spacing: var(--display-tracking); text-wrap: balance; }
.content-page article > header > p:last-child { margin-top: 14px; font-size: 18px; }
.content-page p, .content-page li { color: var(--color-muted); line-height: 1.65; }
.content-page .content-status { font: 12px var(--site-mono); color: var(--color-accent); margin-bottom: 12px; }
.content-sections section { border-top: 1px solid var(--color-line); padding-block: 22px; }
.content-sections h2 { margin-bottom: 8px; font-size: clamp(22px, 2vw, 28px); font-weight: 550; letter-spacing: var(--heading-tracking); }
.content-sections h3, .content-sections summary { font-weight: 550; }
.content-sections details { padding-block: 10px; border-bottom: 1px solid var(--color-line); }
.content-sections summary { cursor: pointer; }
.content-sections details p, .content-sections p + p { margin-top: 7px; }
.content-sections ul, .content-sections ol { padding-left: 1.3em; list-style: disc; }
.content-sections ol { list-style: decimal; }
.content-sections a { color: var(--color-accent); text-decoration: underline; text-underline-offset: 3px; }
.content-sections .content-actions { display: flex; flex-wrap: wrap; gap: 20px; margin-top: 14px; }
.content-sections .topic-list { columns: 2; column-gap: 32px; }
.topic-list li { break-inside: avoid; }
.content-sections time { font: 12px var(--site-mono); color: var(--color-muted); }
@media (max-width: 639px) { .content-page article > header { margin-top: 6px; } .content-sections .topic-list { columns: 1; } }
</style>
