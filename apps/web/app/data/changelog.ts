// Dates are repository commit dates, not deployment dates.
export const changelog = [
  { date: '2026-12-03', label: 'December 3, 2026', commit: '2c17724', title: 'Public site and Explore directory', summary: 'Added the developer homepage, a searchable directory of fictional apps, app overviews and readers for privacy policies and terms of service.' },
  { date: '2026-12-02', label: 'December 2, 2026', commit: '0bae6d0', title: 'Private Markdown workspace', summary: 'Added owner-scoped app and document management, draft editing, previews and Markdown export.' },
].sort((a, b) => b.date.localeCompare(a.date))
