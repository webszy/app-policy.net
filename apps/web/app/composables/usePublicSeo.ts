import { indexablePages, siteOrigin } from '~~/shared/public-site'

export function usePublicSeo(title: MaybeRefOrGetter<string>, description: MaybeRefOrGetter<string>, options: { noindex?: boolean, article?: boolean } = {}) {
  const path = useRoute().path.replace(/\/$/, '') || '/'
  const canonical = siteOrigin + path
  const page = indexablePages.find(item => item.path === path)
  const noindex = options.noindex || !page
  const breadcrumb = page && !noindex && path !== '/' ? {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteOrigin}/` },
      { '@type': 'ListItem', position: 2, name: page.name, item: canonical },
    ],
  } : undefined
  useHead({
    link: [{ rel: 'canonical', href: canonical }],
    script: breadcrumb ? [{ key: 'public-breadcrumb', type: 'application/ld+json', textContent: JSON.stringify(breadcrumb) }] : [],
  })
  useSeoMeta({
    title, description,
    ogTitle: title, ogDescription: description, ogUrl: canonical,
    ogSiteName: 'app-policy', ogType: options.article ? 'article' : 'website',
    twitterCard: 'summary', twitterTitle: title, twitterDescription: description,
    robots: noindex ? 'noindex, follow' : undefined,
  })
}
