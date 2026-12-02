import { deleteApp } from '../../services/apps'

export default appEndpoint(async (event, db, owner) => {
  await deleteApp(db, owner, getRouterParam(event, 'id')!)
  return sendNoContent(event)
})
