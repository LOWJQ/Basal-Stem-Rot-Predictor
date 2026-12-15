export const API_BASE = '/api'

export async function parseResponse(response, fallbackMessage) {
  const data = await response.json().catch(() => null)
  if (!response.ok || data === null) {
    throw new Error(data?.error || fallbackMessage)
  }
  return data
}

export async function apiFetch(path, options) {
  const response = await fetch(`${API_BASE}${path}`, options)
  if (response.status === 401) window.dispatchEvent(new Event('palmguard:session-expired'))
  return response
}

async function jsonRequest(path, fallbackMessage, options) {
  return parseResponse(await apiFetch(path, options), fallbackMessage)
}

function landRequest(method, name) {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  }
}

export async function predictScan(formData) {
  try {
    return await jsonRequest('/predict', 'Prediction failed', { method: 'POST', body: formData })
  } catch (error) {
    if (error instanceof TypeError) throw new Error('Could not reach the analysis server. Try again.')
    throw error
  }
}

export const fetchHistory = () => jsonRequest('/history', 'Failed to load history')
export const fetchHistoryScan = (scanId) => jsonRequest(`/history/${scanId}`, 'Failed to load history entry')
export const fetchHistoryReport = (scanId) => jsonRequest(`/history/${scanId}/report`, 'Failed to load report')
export const fetchHistorySimulationFrames = (scanId) => jsonRequest(`/history/${scanId}/simulation-frames`, 'Failed to load simulation frames')
export const fetchHistoryProjection = (scanId) => jsonRequest(`/history/${scanId}/simulation-frames?format=grid`, 'Failed to load the projection grid')
export const getHistoryReportPdfUrl = (scanId) => `${API_BASE}/history/${scanId}/report/pdf`
export const getHistoryReportExcelUrl = (scanId) => `${API_BASE}/history/${scanId}/report/excel`
export const getHistorySourceImageUrl = (scanId) => `${API_BASE}/history/${scanId}/image/source`
export const deleteAllHistoryScans = () => jsonRequest('/history', 'Failed to delete history', { method: 'DELETE' })
export const fetchLands = () => jsonRequest('/lands', 'Failed to fetch lands')
export const createLand = (name) => jsonRequest('/lands', 'Failed to create land', landRequest('POST', name))
export const fetchLandScans = (landId) => jsonRequest(`/lands/${landId}/scans`, 'Failed to fetch scans')
export const renameLand = (landId, name) => jsonRequest(`/lands/${landId}`, 'Failed to rename land', landRequest('PATCH', name))
export const deleteLand = (landId) => jsonRequest(`/lands/${landId}`, 'Failed to delete land', { method: 'DELETE' })
