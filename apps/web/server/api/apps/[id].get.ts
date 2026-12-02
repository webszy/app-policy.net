import { getApp } from '../../services/apps'

export default appEndpoint((event, db, owner) => getApp(db, owner, getRouterParam(event, 'id')!))
