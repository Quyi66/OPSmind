import { apiService } from '@/core/api'

const BASE = '/cmdb/api/cmdb/auto/credential'
const unwrap = response => response?.data?.data ?? response?.data

export const credentialApi = {
  getPublicKey: () => apiService.get(`${BASE}/public-key`).then(unwrap),
  pushKey: payload => apiService.post(`${BASE}/push-key`, payload).then(unwrap),
  changePassword: payload => apiService.post(`${BASE}/change-password`, payload).then(unwrap),
  getOperation: (runId, config = {}) =>
    apiService.get(`${BASE}/op/${encodeURIComponent(runId)}`, config).then(unwrap)
}
