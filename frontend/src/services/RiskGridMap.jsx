export function formatRiskHeading(risk) {
  if (risk === 'high') return 'High priority'
  if (risk === 'medium') return 'Medium priority'
  if (risk === 'low') return 'Low priority'
  return 'Priority unavailable'
}

export function zoneName({ x, y }) {
  return `${String.fromCharCode(65 + y)}${x + 1}`
}

function gridTracks(count, pixels) {
  if (!Number.isInteger(pixels) || pixels < count) return `repeat(${count}, minmax(0, 1fr))`
  // Match the server’s pixel boundaries, including the remainder in the last cell.
  const cellPixels = Math.floor(pixels / count)
  return [...Array(count - 1).fill(`minmax(0, ${cellPixels}fr)`), `minmax(0, ${pixels - cellPixels * (count - 1)}fr)`].join(' ')
}

export default function RiskGridMap({ cells, imageSize, src, alt, markers, selection, onError, annotated = false }) {
  const width = Number(imageSize?.width)
  const height = Number(imageSize?.height)
  const columns = Math.max(1, ...cells.map((cell) => cell.x + 1))
  const rows = Math.max(1, ...cells.map((cell) => cell.y + 1))

  return (
    <>
      <div className={`results-image-block risk-map-image${selection ? ' interactive' : ''}`}>
        <img src={src} alt={alt} className="results-image" width={imageSize?.width} height={imageSize?.height}
          onError={onError} loading={selection ? 'eager' : 'lazy'} />
        {cells.length > 0 ? (
          <div className="heatmap-grid-overlay" style={{
            gridTemplateColumns: gridTracks(columns, width), gridTemplateRows: gridTracks(rows, height),
          }}>
            {cells.map((cell) => {
              const isSelected = selection?.cell?.x === cell.x && selection?.cell?.y === cell.y
              const Cell = selection ? 'button' : 'span'
              return (
                <Cell key={zoneName(cell)} className={`heatmap-grid-cell${isSelected ? ' selected' : ''}`}
                  data-priority={annotated ? undefined : cell.risk} style={{ gridColumn: cell.x + 1, gridRow: cell.y + 1 }}
                  {...(selection ? {
                    type: 'button', onClick: () => selection.onSelect(cell), 'aria-pressed': isSelected,
                    'aria-controls': selection.detailsId, 'aria-label': `Select area row ${cell.y + 1}, column ${cell.x + 1}`,
                    'aria-description': formatRiskHeading(cell.risk),
                  } : { 'aria-hidden': true })}>
                  <span aria-hidden="true">{zoneName(cell)}</span>
                </Cell>
              )
            })}
          </div>
        ) : null}
        {!annotated && width > 0 && height > 0 && markers?.map((point, index) => (
          <span key={index} className="priority-detection-marker" aria-hidden="true"
            style={{ left: `${point.x / width * 100}%`, top: `${point.y / height * 100}%` }} />
        ))}
      </div>
      <div className={`results-map-legend scan-risk-legend${annotated ? ' annotated' : ''}`} aria-label="Map legend">
        <div className="results-map-legend-items">
          {[['high', 'High'], ['medium', 'Medium'], ['low', 'Low'], ['infected', 'Detection']].map(([tone, label]) => (
            <span className="results-map-legend-item" key={tone}>
              <span className={`results-map-legend-swatch risk-${tone}`} aria-hidden="true" />{label}
            </span>
          ))}
        </div>
      </div>
    </>
  )
}
