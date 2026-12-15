const malaysiaScanTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit', hour12: true,
})

export function parseScanTime(value) {
  if (!value) return new Date(NaN)
  // The server writes older timestamps in UTC without an explicit offset.
  const isNaive = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)
  return new Date(isNaive ? `${value}Z` : value)
}

export function formatScanTime(value) {
  const date = parseScanTime(value)
  return Number.isNaN(date.getTime()) ? '' : `${malaysiaScanTime.format(date).replace(/\b[ap]m\b/g, (part) => part.toUpperCase())} MYT`
}
