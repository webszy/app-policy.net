import { listDocuments } from '~~/server/services/documents'

export default appEndpoint((event, db, owner) => listDocuments(db, owner, getRouterParam(event, 'id')!))
