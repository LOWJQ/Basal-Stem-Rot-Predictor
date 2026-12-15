import { API_BASE, parseResponse } from './api'

export async function accountRequest(action, data) {
  const options = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }
  const response = await fetch(`${API_BASE}/account/${action}`, options)
  return parseResponse(response, 'Could not reach your account. Please try again.')
}
