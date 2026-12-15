import { useEffect, useId, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import {
  fetchHistoryProjection,
  fetchHistorySimulationFrames,
  fetchHistoryReport,
  getHistoryReportPdfUrl,
  getHistoryReportExcelUrl,
  getHistorySourceImageUrl,
} from './api'
import { formatScanTime } from './scanTime'
import RiskGridMap, { formatRiskHeading, zoneName } from './RiskGridMap'

function getRiskAdvisory(risk) {
  if (risk === 'high') {
    return 'Inspect this area first.'
  }

  if (risk === 'medium') {
    return 'Review this area during your next field inspection.'
  }

  return risk === 'low' ? 'Continue routine monitoring in this area.' : 'Review the available readings.'
}

function getRecommendationHeading(risk) {
  if (risk === 'high') return 'Immediate Actions'
  if (risk === 'medium') return 'Preventive Actions'
  return 'Monitoring Actions'
}

function formatMetric(value, digits = 1) {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) return 'N/A'
  return numericValue.toFixed(digits)
}

function formatPercent(value, digits = 1) {
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) return 'N/A'
  return `${(numericValue * 100).toFixed(digits)}%`
}

function getPointsInCell(cell, infectedPoints, imageSize, gridSize = 6) {
  if (!cell || !Array.isArray(infectedPoints) || !infectedPoints.length || !imageSize) {
    return []
  }

  const width = Number(imageSize.width)
  const height = Number(imageSize.height)

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return []
  }

  const cellWidth = Math.max(1, Math.floor(width / gridSize))
  const cellHeight = Math.max(1, Math.floor(height / gridSize))

  const x1 = cell.x * cellWidth
  const y1 = cell.y * cellHeight
  const x2 = cell.x === gridSize - 1 ? width : (cell.x + 1) * cellWidth
  const y2 = cell.y === gridSize - 1 ? height : (cell.y + 1) * cellHeight

  return infectedPoints.filter((point) => (
    Number(point.x) >= x1 &&
    Number(point.x) < x2 &&
    Number(point.y) >= y1 &&
    Number(point.y) < y2
  ))
}

function buildInfectionNarrative(pointsInCell) {
  if (!pointsInCell.length) return null

  const confidenceValues = pointsInCell
    .map((point) => Number(point.conf))
    .filter((value) => Number.isFinite(value))

  if (!confidenceValues.length) {
    return `${pointsInCell.length} infected tree${pointsInCell.length > 1 ? 's were' : ' was'} detected here, increasing local spread risk.`
  }

  if (confidenceValues.length === 1) {
    return `1 infected tree was detected here with ${formatPercent(confidenceValues[0])} confidence, increasing local spread risk.`
  }

  const averageConfidence =
    confidenceValues.reduce((sum, value) => sum + value, 0) / confidenceValues.length

  return `${pointsInCell.length} infected trees were detected here with ${formatPercent(averageConfidence)} average confidence, increasing local spread risk.`
}

function buildRiskNarrative(cell, infectedPoints, imageSize) {
  if (!cell) return []

  const points = []
  const temperature = Number(cell.factors?.temperature)
  const humidity = Number(cell.factors?.humidity)
  const soilMoisture = Number(cell.factors?.soil_moisture)
  const infectionNarrative = buildInfectionNarrative(
    getPointsInCell(cell, infectedPoints, imageSize)
  )

  if (infectionNarrative) {
    points.push(infectionNarrative)
  } else if (cell.infection_nearby) {
    points.push('Nearby infection increases the chance of spread into this zone.')
  }

  if (Number.isFinite(humidity)) {
    if (humidity >= 85) {
      points.push(`High humidity (${formatMetric(humidity)}%) supports pathogen survival.`)
    } else if (humidity >= 75) {
      points.push(`Humidity (${formatMetric(humidity)}%) remains favorable for disease activity.`)
    }
  }

  if (Number.isFinite(temperature)) {
    if (temperature >= 27) {
      points.push(`Warm temperature (${formatMetric(temperature)}C) may accelerate pathogen activity.`)
    } else if (temperature >= 24) {
      points.push(`Moderate temperature (${formatMetric(temperature)}C) can still support disease activity.`)
    }
  }

  if (Number.isFinite(soilMoisture)) {
    if (soilMoisture >= 0.2) {
      points.push(`Higher soil moisture (${formatMetric(soilMoisture, 3)}) may support fungal persistence.`)
    } else if (soilMoisture >= 0.12) {
      points.push(`Moderate soil moisture (${formatMetric(soilMoisture, 3)}) suggests continued monitoring.`)
    }
  }

  if (!points.length) {
    return cell.explanation?.reasons?.slice(0, 2) ?? []
  }

  return points.slice(0, 2)
}

function buildContextActions(cell) {
  if (!cell) return []

  const humidity = Number(cell.factors?.humidity)
  const temperature = Number(cell.factors?.temperature)
  const actions = []

  if (cell.risk === 'low') {
    if (Number.isFinite(humidity) && humidity >= 80) {
      actions.push(`Increase airflow in areas with humidity around ${formatMetric(humidity)}%.`)
    }

    if (cell.infection_nearby) {
      actions.push('Monitor the nearby high-risk cluster boundary for spread.')
    }

    actions.push('Reassess this zone within 3-5 days.')
    return actions.slice(0, 3)
  }

  if (cell.risk === 'medium') {
    if (Number.isFinite(humidity) && humidity >= 80) {
      actions.push(`Improve airflow and drainage where humidity remains near ${formatMetric(humidity)}%.`)
    }

    if (cell.infection_nearby || cell.detected_infected_trees > 0) {
      actions.push('Inspect nearby trees for early infection symptoms.')
    }

    if (cell.infection_nearby) {
      actions.push('Monitor adjacent areas closely for outward spread.')
    }

    actions.push('Schedule a follow-up scan within the next few days.')
    return actions.slice(0, 3)
  }

  if (cell.detected_infected_trees > 0) {
    actions.push('Isolate infected trees in this zone immediately.')
  }

  if (cell.infection_nearby) {
    actions.push('Inspect surrounding areas immediately to contain nearby spread.')
  }

  if (Number.isFinite(humidity) && humidity >= 80) {
    actions.push(`Reduce moisture buildup in areas with humidity near ${formatMetric(humidity)}%.`)
  }

  if (Number.isFinite(temperature) && temperature >= 27) {
    actions.push(`Prioritize this warm zone (${formatMetric(temperature)}C) for urgent treatment.`)
  }

  return actions.slice(0, 3)
}

function getMetricSignal(metric, value) {
  const numericValue = Number(value)

  if (!Number.isFinite(numericValue)) {
    return { tone: 'neutral', status: 'Unavailable', helper: 'No reading available' }
  }

  if (metric === 'infected') {
    if (numericValue >= 3) {
      return { tone: 'high', status: 'Critical', helper: 'Immediate field attention needed' }
    }
    if (numericValue >= 1) {
      return { tone: 'medium', status: 'Detected', helper: 'Infection has been identified' }
    }
    return { tone: 'low', status: 'Clear', helper: 'No infected trees detected' }
  }

  if (metric === 'temperature') {
    if (numericValue >= 27) {
      return { tone: 'medium', status: 'Favorable', helper: 'Warm conditions may aid spread' }
    }
    if (numericValue >= 24) {
      return { tone: 'low', status: 'Monitor', helper: 'Conditions are moderately supportive' }
    }
    return { tone: 'low', status: 'Stable', helper: 'Less favorable for pathogen activity' }
  }

  if (metric === 'humidity') {
    if (numericValue >= 85) {
      return { tone: 'high', status: 'High', helper: 'Humidity strongly supports spread' }
    }
    if (numericValue >= 75) {
      return { tone: 'medium', status: 'Elevated', helper: 'Humidity remains supportive' }
    }
    return { tone: 'low', status: 'Moderate', helper: 'Humidity is less concerning' }
  }

  if (metric === 'soil') {
    if (numericValue >= 0.2) {
      return { tone: 'high', status: 'High', helper: 'Moisture may encourage fungal growth' }
    }
    if (numericValue >= 0.12) {
      return { tone: 'medium', status: 'Monitor', helper: 'Moisture should be watched' }
    }
    return { tone: 'low', status: 'Lower', helper: 'Moisture risk is relatively limited' }
  }

  if (metric === 'confidence') {
    if (numericValue >= 85) {
      return { tone: 'low', status: 'Strong', helper: 'Detections are highly reliable' }
    }
    if (numericValue >= 70) {
      return { tone: 'medium', status: 'Moderate', helper: 'Detections are reasonably reliable' }
    }
    return { tone: 'high', status: 'Review', helper: 'Confidence is lower than expected' }
  }

  return { tone: 'neutral', status: 'Unknown', helper: 'No interpretation available' }
}

function getDetectionConfidenceValue(points) {
  if (!Array.isArray(points) || !points.length) {
    return 'N/A'
  }

  const validConfidences = points
    .map((point) => Number(point.conf))
    .filter((value) => Number.isFinite(value))

  if (!validConfidences.length) {
    return 'N/A'
  }

  const averageConfidence =
    validConfidences.reduce((sum, value) => sum + value, 0) / validConfidences.length

  return `${(averageConfidence * 100).toFixed(1)}%`
}

function getDetectionConfidenceRange(points) {
  if (!Array.isArray(points) || !points.length) {
    return null
  }

  const validConfidences = points
    .map((point) => Number(point.conf))
    .filter((value) => Number.isFinite(value))

  if (!validConfidences.length) {
    return null
  }

  const minConfidence = Math.min(...validConfidences)
  const maxConfidence = Math.max(...validConfidences)

  return `${(minConfidence * 100).toFixed(1)}% - ${(maxConfidence * 100).toFixed(1)}%`
}

function getYieldAtRiskSignal(estimatedTonnes) {
  const numericValue = Number(estimatedTonnes)

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return { tone: 'low', status: 'Limited', helper: 'No immediate yield exposure estimated' }
  }

  if (numericValue >= 1) {
    return { tone: 'high', status: 'Elevated', helper: 'Estimated output exposure is significant' }
  }

  if (numericValue >= 0.25) {
    return { tone: 'medium', status: 'Watch', helper: 'Potential output loss should be monitored' }
  }

  return { tone: 'low', status: 'Early', helper: 'Estimated exposure is currently limited' }
}

export default function SimpleResultsView({ result, scanActions, scanContext, comparison }) {
  const cellDetailsRef = useRef(null)
  const mapVisualRef = useRef(null)
  const cellContentRef = useRef(null)
  const [detailsHeight, setDetailsHeight] = useState(0)
  const cellDetailsId = useId()
  const [selectedCell, setSelectedCell] = useState(null)
  const [selectedWeek, setSelectedWeek] = useState(0)
  const [missingSourceId, setMissingSourceId] = useState(null)
  const [priorityProjection, setPriorityProjection] = useState(null)
  const hasSource = Boolean(result.history_id && missingSourceId !== result.history_id)
  const mapSource = hasSource ? getHistorySourceImageUrl(result.history_id) : result.output_image
  const markSourceUnavailable = () => { if (hasSource) setMissingSourceId(result.history_id) }
  const hasSavedGrid = Boolean(result.heatmap_grid?.length)
  const [resolvedSimulationFrames, setResolvedSimulationFrames] = useState(() => (
    Array.isArray(result?.simulation_frames) && result.simulation_frames.length
      ? result.simulation_frames
      : (result?.output_image ? [result.output_image] : [])
  ))
  const [simulationFrameStatus, setSimulationFrameStatus] = useState(
    result?.simulation_frames_status || 'complete'
  )
  const [expectedSimulationFrames, setExpectedSimulationFrames] = useState(
    Number(result?.simulation_expected_frames) || (
      Array.isArray(result?.simulation_frames) && result.simulation_frames.length
        ? result.simulation_frames.length
        : 1
    )
  )
  const [localReport, setLocalReport] = useState(result?.report ?? null)

  const infectedCount = result?.infected_points?.length ?? 0
  const cells = Array.isArray(result.heatmap) ? result.heatmap : []
  const highRiskCount = cells.filter((cell) => cell.risk === 'high').length
  const scanTime = formatScanTime(result.timestamp || result.report?.generated_at)
  const simulationFrames = resolvedSimulationFrames.length
    ? resolvedSimulationFrames
    : (result?.output_image ? [result.output_image] : [])
  const priorityFrames = hasSource && priorityProjection?.scanId === result.history_id ? priorityProjection.frames : []
  const maxSimulationWeek = Math.max(0, (priorityFrames.length || simulationFrames.length) - 1)
  const week = Math.min(selectedWeek, maxSimulationWeek)
  const projectedCells = week === 0 ? cells : priorityFrames[week]
  const hasProjectedOverlay = hasSource && Boolean(projectedCells?.length)
  const simulationImage = hasProjectedOverlay ? mapSource : simulationFrames[week] || result.output_image
  const visibleNarrative = buildRiskNarrative(selectedCell, result.infected_points, result.image_size)
  const visibleActions = buildContextActions(selectedCell)

  const infectedSignal = getMetricSignal('infected', infectedCount)
  const temperatureSignal = getMetricSignal('temperature', result.environment_summary.avg_temperature)
  const humiditySignal = getMetricSignal('humidity', result.environment_summary.avg_humidity)
  const soilSignal = getMetricSignal('soil', result.environment_summary.avg_soil_moisture)
  const detectionConfidenceRange = getDetectionConfidenceRange(result.infected_points)
  const estimatedYieldAtRisk = localReport?.summary?.estimated_yield_at_risk_tonnes
  const yieldRiskAssumptions = localReport?.summary?.yield_risk_assumptions
  const yieldRiskSignal = getYieldAtRiskSignal(estimatedYieldAtRisk)

  const metricCards = [
    {
      key: 'infected',
      label: 'Suspected detections',
      status: infectedSignal.status,
      tone: infectedSignal.tone,
      value: infectedCount,
      description: 'Screening model detections for field verification.',
    },
    {
      key: 'yield',
      label: 'Estimated yield at risk',
      status: yieldRiskSignal.status,
      tone: yieldRiskSignal.tone,
      value: estimatedYieldAtRisk != null && Number.isFinite(Number(estimatedYieldAtRisk))
        ? `${Number(estimatedYieldAtRisk).toFixed(2)} t`
        : 'N/A',
      description: yieldRiskAssumptions
        ? `Estimate uses ${yieldRiskAssumptions.cpo_tonnes_per_infected_tree} tons/tree and ${(yieldRiskAssumptions.loss_factor * 100).toFixed(0)}% loss.`
        : yieldRiskSignal.helper,
    },
    {
      key: 'confidence',
      label: 'Average detection confidence',
      status: 'YOLO-V8 model',
      tone: 'neutral',
      value: getDetectionConfidenceValue(result.infected_points),
      description: detectionConfidenceRange
        ? `${detectionConfidenceRange} confidence range`
        : 'No detection confidence available.',
    },
    {
      key: 'temperature',
      label: 'Temperature',
      status: temperatureSignal.status,
      tone: temperatureSignal.tone,
      value: Number.isFinite(Number(result.environment_summary.avg_temperature))
        ? `${result.environment_summary.avg_temperature} °C`
        : 'N/A',
      description: temperatureSignal.helper,
    },
    {
      key: 'humidity',
      label: 'Humidity',
      status: humiditySignal.status,
      tone: humiditySignal.tone,
      value: Number.isFinite(Number(result.environment_summary.avg_humidity))
        ? `${result.environment_summary.avg_humidity}%`
        : 'N/A',
      description: humiditySignal.helper,
    },
    {
      key: 'soil',
      label: 'Soil moisture',
      status: soilSignal.status,
      tone: soilSignal.tone,
      value: Number.isFinite(Number(result.environment_summary.avg_soil_moisture))
        ? result.environment_summary.avg_soil_moisture
        : 'N/A',
      description: soilSignal.helper,
    },
  ]

  const closeCellTooltip = () => setSelectedCell(null)

  const handleSelectCell = (cell) => {
    if (selectedCell && selectedCell.x === cell.x && selectedCell.y === cell.y) {
      closeCellTooltip()
      return
    }

    setSelectedCell(cell)
  }

  useEffect(() => {
    if (!mapVisualRef.current || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(([entry]) => {
      setDetailsHeight(Math.ceil(entry.contentRect.height))
    })
    observer.observe(mapVisualRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (cellContentRef.current) cellContentRef.current.scrollTop = 0
  }, [selectedCell])

  useEffect(() => {
    if (selectedCell && window.matchMedia('(max-width: 760px)').matches) {
      cellDetailsRef.current?.scrollIntoView({ block: 'start' })
    }
  }, [selectedCell])

  useEffect(() => {
    closeCellTooltip()
  }, [result?.history_id])

  useEffect(() => {
    setLocalReport(result.report ?? null)
  }, [result.history_id, result.report])

  useEffect(() => {
    const nextFrames = Array.isArray(result?.simulation_frames) && result.simulation_frames.length
      ? result.simulation_frames
      : (result?.output_image ? [result.output_image] : [])

    setResolvedSimulationFrames(nextFrames)
    setSimulationFrameStatus(result?.simulation_frames_status || 'complete')
    setExpectedSimulationFrames(
      Number(result?.simulation_expected_frames) || nextFrames.length || 1
    )
  }, [result])

  useEffect(() => {
    setSelectedWeek(0)
  }, [result.history_id])

  useEffect(() => {
    if (!hasSavedGrid || !result.history_id) return undefined
    let cancelled = false
    const scanId = result.history_id
    fetchHistoryProjection(scanId).then(({ priority_frames: frames }) => {
      if (!cancelled && Array.isArray(frames)) setPriorityProjection({ scanId, frames })
    }).catch(() => {}) // Older scans can still use their saved preview frames.
    return () => { cancelled = true }
  }, [hasSavedGrid, result.history_id])

  useEffect(() => {
    if (!result?.history_id) return undefined
    if (
      simulationFrameStatus === 'complete' &&
      resolvedSimulationFrames.length >= expectedSimulationFrames
    ) {
      return undefined
    }
    if (simulationFrameStatus === 'error') {
      return undefined
    }

    let isCancelled = false
    let timeoutId

    const pollSimulationFrames = async () => {
      try {
        const response = await fetchHistorySimulationFrames(result.history_id)
        if (isCancelled) return

        const nextFrames = Array.isArray(response.simulation_frames) && response.simulation_frames.length
          ? response.simulation_frames
          : (result.output_image ? [result.output_image] : [])

        const nextStatus = response.status || 'complete'
        const nextExpectedFrames = Number(response.expected_frames) || nextFrames.length || 1

        setResolvedSimulationFrames(nextFrames)
        setSimulationFrameStatus(nextStatus)
        setExpectedSimulationFrames(nextExpectedFrames)

        if (nextStatus === 'error') {
          return
        }

        if (nextStatus === 'complete' && nextFrames.length >= nextExpectedFrames) {
          if (result?.history_id) {
            try {
              const reportResponse = await fetchHistoryReport(result.history_id)
              if (reportResponse?.report) {
                setLocalReport(reportResponse.report)
              }
            } catch {
            }
          }
          return
        }

        if (nextStatus !== 'complete' || nextFrames.length < nextExpectedFrames) {
          timeoutId = window.setTimeout(pollSimulationFrames, 2000)
        }
      } catch {
        if (!isCancelled) {
          timeoutId = window.setTimeout(pollSimulationFrames, 4000)
        }
      }
    }

    pollSimulationFrames()

    return () => {
      isCancelled = true
      if (timeoutId) window.clearTimeout(timeoutId)
    }
  }, [
    expectedSimulationFrames,
    resolvedSimulationFrames.length,
    result?.history_id,
    result?.output_image,
    simulationFrameStatus,
  ])

  return (
    <div className="simple-results-layout">
      <div className="simple-results-main">
        <header className="results-page-intro">
          <div>
            <h1 className="results-title">Field Risk Overview</h1>
            <p className="results-subtitle">{scanTime || result.title || 'Plantation scan'}</p>
          </div>
          <div className="scan-result-actions">
            {result.history_id && localReport ? (
              <div className="report-preview-actions">
                <a className="report-preview-download button-secondary" aria-label="Download PDF" href={getHistoryReportPdfUrl(result.history_id)}>
                  <Download size={16} aria-hidden="true" /> PDF
                </a>
                {Array.isArray(result.heatmap) ? (
                  <a className="report-preview-download button-secondary" aria-label="Download Excel" href={getHistoryReportExcelUrl(result.history_id)}>
                    <Download size={16} aria-hidden="true" /> Excel
                  </a>
                ) : null}
              </div>
            ) : null}
            {scanActions}
          </div>
        </header>

        {scanContext}

        <section className="results-summary-banner" aria-label="Screening summary">
          <div className="results-summary-banner-content">
            <strong>{infectedCount} suspected detection{infectedCount === 1 ? '' : 's'}</strong>
            <p>{highRiskCount ? `${highRiskCount} ${highRiskCount === 1 ? 'zone' : 'zones'} to prioritise for field inspection` : 'No high-priority zones in this scan'}</p>
            <span>Preliminary screening</span>
          </div>
        </section>

        <section className="results-section priority-map-section">
          <h2 className="results-section-title">Inspection priority map</h2>
          <div className="simple-results-heatmap-stack scan-media-grid">
            <div className="simple-results-heatmap-visual" ref={mapVisualRef}>
              <RiskGridMap cells={cells} imageSize={result.image_size} src={mapSource}
                alt="Drone image divided into inspection zones" markers={result.infected_points} annotated={!hasSource}
                onError={markSourceUnavailable}
                selection={{ cell: selectedCell, onSelect: handleSelectCell, detailsId: cellDetailsId }} />
            </div>

            <aside ref={cellDetailsRef} id={cellDetailsId} className="risk-cell-details"
              style={detailsHeight ? { '--risk-details-height': `${detailsHeight}px` } : undefined}
              aria-labelledby={`${cellDetailsId}-title`}>
              <div className="risk-cell-details-header">
                <h3 id={`${cellDetailsId}-title`}>
                  {selectedCell ? `Zone ${zoneName(selectedCell)}` : 'Area details'}
                </h3>
                {selectedCell ? (
                    <button
                      type="button"
                      className="risk-cell-details-close button-secondary"
                      onClick={closeCellTooltip}
                      aria-label="Close risk details"
                    >
                      &times;
                    </button>
                ) : null}
              </div>

              {selectedCell ? (
                <div ref={cellContentRef} className="risk-cell-details-content" tabIndex={0}
                  role="region" aria-label="Area explanation">
                  <span className="priority-tag" data-priority={selectedCell.risk}>{formatRiskHeading(selectedCell.risk)}</span>
                  <p className="results-priority-message">{getRiskAdvisory(selectedCell.risk)}</p>

                  <div className="results-detail-block">
                    <h4>Supporting details</h4>
                    <ul className="results-supporting-list">
                      <li><strong>Latitude:</strong> {selectedCell.lat ?? 'Unavailable'}</li>
                      <li><strong>Longitude:</strong> {selectedCell.lon ?? 'Unavailable'}</li>
                      <li><strong>Temperature:</strong> {selectedCell.factors?.temperature == null ? 'Unavailable' : `${selectedCell.factors.temperature} °C`}</li>
                      <li><strong>Humidity:</strong> {selectedCell.factors?.humidity == null ? 'Unavailable' : `${selectedCell.factors.humidity}%`}</li>
                      <li><strong>Soil moisture:</strong> {selectedCell.factors?.soil_moisture ?? 'Unavailable'}</li>
                      <li><strong>Suspected detections in this area:</strong> {selectedCell.detected_infected_trees ?? 'Unavailable'}</li>
                      <li><strong>Nearby suspected detection:</strong> {selectedCell.infection_nearby == null ? 'Unavailable' : selectedCell.infection_nearby ? 'Yes' : 'No'}</li>
                    </ul>
                  </div>

                  <div className="results-detail-block">
                    <h4>Why this area was assigned</h4>
                    <ul>{visibleNarrative.map((item, index) => <li key={index}>{item}</li>)}</ul>
                  </div>

                  <div className="results-detail-block">
                    <h4>{getRecommendationHeading(selectedCell.risk)}</h4>
                    <ul>{visibleActions.map((action, index) => <li key={index}>{action}</li>)}</ul>
                  </div>
                </div>
              ) : <p className="risk-cell-details-placeholder">Select an area on the map to see its inspection priority and supporting details.</p>}
            </aside>
          </div>
        </section>

        <section className="results-section">
          <h2 className="results-section-title">Scan readings</h2>
          <dl className="scan-readings">
            {metricCards.map((card) => (
              <div className="scan-reading" key={card.key}>
                <dt>{card.label}</dt>
                <dd className="scan-reading-value">{card.value}</dd>
              </div>
            ))}
          </dl>
          <details className="scan-reading-details">
            <summary>Reading details</summary>
            <ul>{metricCards.map((card) => <li key={card.key}><strong>{card.label}:</strong> {card.description}</li>)}</ul>
          </details>
          {comparison}
        </section>

        <section className="results-section scan-projection">
          <h2 className="results-section-title">Estimated Risk Expansion</h2>
          <div className="scan-media-grid">
            <div className="simple-results-heatmap-visual">
              <RiskGridMap cells={projectedCells || cells} imageSize={result.image_size} src={simulationImage}
                alt={week === 0 ? 'Current risk map' : `Projected risk map for week ${week}`}
                markers={week === 0 ? result.infected_points : undefined}
                annotated={!hasProjectedOverlay} onError={hasProjectedOverlay ? markSourceUnavailable : undefined} />
            </div>
            <div className="scan-projection-controls">
              <label htmlFor={`${cellDetailsId}-week`}>Projection timeline</label>
              <p className="scan-section-intro" id={`${cellDetailsId}-projection`}>
                Estimated scenario if no action is taken.
              </p>
              <output htmlFor={`${cellDetailsId}-week`} className="scan-projection-week">
                {week === 0 ? 'Current state' : `Week ${week}`}
              </output>
              <input
                id={`${cellDetailsId}-week`}
                type="range"
                aria-describedby={`${cellDetailsId}-projection`}
                aria-valuetext={week === 0 ? 'Current state' : `Week ${week}`}
                min="0"
                max={maxSimulationWeek}
                value={week}
                onChange={(e) => setSelectedWeek(Number(e.target.value))}
                className="results-slider"
                disabled={maxSimulationWeek === 0}
              />
              <div className="results-slider-caption">
                <span>Current</span>
                {maxSimulationWeek === 12 && <><span>Week 4</span><span>Week 8</span></>}
                <span>
                  {maxSimulationWeek === 0
                    ? `Week ${Math.max(0, expectedSimulationFrames - 1)}`
                    : `Week ${maxSimulationWeek}`}
                </span>
              </div>
              {!priorityFrames.length && simulationFrameStatus !== 'complete' ? (
                <p className="results-simulation-status" role="status">
                  {simulationFrameStatus === 'error'
                      ? 'Future simulation frames could not be prepared right now.'
                      : 'Preparing future simulation frames…'}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
