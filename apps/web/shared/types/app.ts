export interface ManagedApp {
  id: string
  publicId: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface AppQuota {
  used: number
  limit: number
  remaining: number
  canCreate: boolean
}

export interface AppList {
  apps: ManagedApp[]
  quota: AppQuota
}
