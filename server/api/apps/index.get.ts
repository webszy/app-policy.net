import { listApps } from '../../services/apps'

export default appEndpoint((_event, db, owner) => listApps(db, owner))
