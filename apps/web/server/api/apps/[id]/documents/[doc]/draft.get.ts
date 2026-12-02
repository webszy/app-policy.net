import { getDraft } from '~~/server/services/documents'

export default appEndpoint((event, db, owner) => getDraft(db, owner, getRouterParam(event, 'id')!, getRouterParam(event, 'doc')!))
