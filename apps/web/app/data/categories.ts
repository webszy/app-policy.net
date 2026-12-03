import storeCategories from './store-categories.json'

const categoryNames: Record<string, string> = {
  ...storeCategories,
  'sample-design': 'Design', // Existing Explore sample category.
}

export const categories = Object.entries(categoryNames).map(([id, name]) => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, '')
  return { id, slug, name, path: `/explore/category/${slug}`, description: `Browse privacy policies and terms of service for apps in ${name}.` }
}).sort((a, b) => a.name.localeCompare(b.name, 'en'))

export type ExploreCategory = typeof categories[number]
export const categoryByName = (name?: string) => categories.find(category => category.name === name)
