export function appErrorMessage(error: unknown) {
  const failure = error as { statusCode?: number, data?: { error?: string } } | undefined
  switch (failure?.data?.error) {
    case 'APP_HAS_DOCUMENTS': return 'Delete the documents in this app first.'
    case 'INVALID_DOCUMENT': return 'Check the document title, type and size.'
    case 'DOCUMENT_TYPE_EXISTS': return 'This app already has a document of that type.'
    case 'DOCUMENT_NOT_FOUND': return 'This document could not be found.'
    case 'APP_LIMIT_REACHED': return 'Your app limit has been reached.'
    case 'INVALID_APP_NAME': return 'Enter a name between 1 and 100 characters.'
    case 'APP_NOT_FOUND': return 'This app could not be found.'
    case 'UNAUTHENTICATED': return 'Your session has ended. Sign in again.'
    case 'FORBIDDEN_ORIGIN': return 'This request must come from your workspace.'
    default: return 'Your workspace is unavailable. Please try again.'
  }
}

export function appDate(iso: string) {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(iso)) + ' UTC'
}
