import { createApp } from '../../services/apps'

export default appEndpoint(async (event, db, owner) => {
  const app = await createApp(db, owner, await readAppName(event))
  setResponseStatus(event, 201)
  return app
})
