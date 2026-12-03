export function usePublicSeo(title: string, description: string, options: { noindex?: boolean, article?: boolean } = {}) {
  const canonical = new URL(useRoute().path.replace(/\/$/, '') || '/', 'https://app-policy.net').href
  useHead({ link: [{ rel: 'canonical', href: canonical }] })
  useSeoMeta({
    title, description,
    ogTitle: title, ogDescription: description, ogUrl: canonical,
    ogSiteName: 'app-policy', ogType: options.article ? 'article' : 'website',
    twitterCard: 'summary', twitterTitle: title, twitterDescription: description,
    robots: options.noindex ? 'noindex, follow' : undefined,
  })
}
