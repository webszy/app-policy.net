import { createDocument } from '~~/server/services/documents'
import { newDocument } from '~~/shared/schemas/document'

export default appEndpoint(async (event, db, owner) => {
  const created = await createDocument(db, owner, getRouterParam(event, 'id')!, await documentInput(event, newDocument))
  setResponseStatus(event, 201)
  return created
})
