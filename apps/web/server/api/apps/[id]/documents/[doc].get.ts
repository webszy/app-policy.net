import { getDocument } from '~~/server/services/documents'

export default appEndpoint((event, db, owner) => getDocument(db, owner, getRouterParam(event, 'id')!, getRouterParam(event, 'doc')!))
