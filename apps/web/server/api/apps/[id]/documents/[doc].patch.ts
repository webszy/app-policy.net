import { updateDocument } from '~~/server/services/documents'
import { editDocument } from '~~/shared/schemas/document'

export default appEndpoint(async (event, db, owner) => updateDocument(db, owner, getRouterParam(event, 'id')!, getRouterParam(event, 'doc')!, await documentInput(event, editDocument)))
