import { renameApp } from '../../services/apps'

export default appEndpoint(async (event, db, owner) => renameApp(db, owner, getRouterParam(event, 'id')!, await readAppName(event)))
