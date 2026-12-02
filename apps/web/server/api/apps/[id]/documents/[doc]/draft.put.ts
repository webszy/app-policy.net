import { writeDraft } from '~~/server/services/documents'
import { saveDraft } from '~~/shared/schemas/document'

export default appEndpoint(async (event, db, owner) => writeDraft(db, owner, getRouterParam(event, 'id')!, getRouterParam(event, 'doc')!, await documentInput(event, saveDraft)))
