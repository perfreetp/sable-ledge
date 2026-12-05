import http from './http'

export const api = {
  health: () => http.get('/health'),
  meta: () => http.get('/meta'),
  users: () => http.get('/users'),
  me: () => http.get('/me'),

  seasons: (params) => http.get('/seasons', { params }),
  season: (id) => http.get(`/seasons/${id}`),
  createSeason: (payload) => http.post('/seasons', payload),
  updateSeason: (id, payload) => http.put(`/seasons/${id}`, payload),
  standings: (seasonId) => http.get(`/seasons/${seasonId}/standings`),

  registrations: (params) => http.get('/registrations', { params }),
  myRegistrations: () => http.get('/registrations/mine'),
  registration: (id) => http.get(`/registrations/${id}`),
  createRegistration: (payload) => http.post('/registrations', payload),
  updateRegistration: (id, payload) => http.put(`/registrations/${id}`, payload),

  confirmMember: (memberId) => http.post(`/roster/${memberId}/confirm`),
  unconfirmMember: (memberId) => http.post(`/roster/${memberId}/unconfirm`),

  myOverview: () => http.get('/my/overview'),
  auditLogs: () => http.get('/audit-logs'),
}
