import { deleteDocument } from '~~/server/services/documents'

export default appEndpoint(async (event, db, owner) => {
  await deleteDocument(db, owner, getRouterParam(event, 'id')!, getRouterParam(event, 'doc')!)
  return sendNoContent(event)
})
