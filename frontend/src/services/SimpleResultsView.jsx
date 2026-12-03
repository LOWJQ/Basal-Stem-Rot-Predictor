import { useEffect, useId, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import {
  fetchHistorySimulationFrames,
  fetchHistoryReport,
  getHistoryReportPdfUrl,
  getHistoryReportExcelUrl,
} from './api'

function formatRiskHeading(risk) {
  if (!risk) return ['RISK AREA', 'SELECTED']
  if (risk === 'high') return ['HIGH RISK', 'IMMEDIATE ACTION']
  if (risk === 'medium') return ['MEDIUM RISK', 'PREVENTIVE ACTION']
  return ['LOW RISK', 'MONITORING ADVISED']
}

function getRiskAdvisory(risk) {
  if (risk === 'high') {
    return 'This analysis suggests immediate intervention is required in this area.'
  }

  if (risk === 'medium') {
    return 'This analysis suggests preventive action should be planned for this area.'
  }

  return 'This analysis suggests continued monitoring is appropriate for this area.'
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

function buildExecutiveSummary(result) {
  const infectedCount = Array.isArray(result?.infected_points) ? result.infected_points.length : 0
  const highRiskCount = Array.isArray(result?.heatmap)
    ? result.heatmap.filter((cell) => cell.risk === 'high').length
    : 0

  if (infectedCount > 0 && highRiskCount > 0) {
    return `${infectedCount} infected tree${infectedCount === 1 ? '' : 's'} detected. Immediate action is recommended in ${highRiskCount} high-risk zone${highRiskCount === 1 ? '' : 's'}.`
  }

  if (infectedCount > 0) {
    return `${infectedCount} infected tree${infectedCount === 1 ? '' : 's'} detected. Targeted field inspection is recommended.`
  }

  if (highRiskCount > 0) {
    return `No infected trees were directly detected, but ${highRiskCount} high-risk zone${highRiskCount === 1 ? '' : 's'} still require close monitoring.`
  }

  return 'No infected trees were directly detected. Continue routine monitoring across the scanned area.'
}

export default function SimpleResultsView({ result, onReportUpdate, scanActions, scanContext, comparison }) {
  const cellDetailsRef = useRef(null)
  const mapVisualRef = useRef(null)
  const cellContentRef = useRef(null)
  const [detailsHeight, setDetailsHeight] = useState(0)
  const cellDetailsId = useId()
  const [selectedCell, setSelectedCell] = useState(null)
  const [selectedWeek, setSelectedWeek] = useState(0)
  const [detailView, setDetailView] = useState('overview')
  const [loadedMapSize, setLoadedMapSize] = useState(null)
  const suppliedMapRatio = Number(result?.image_size?.width) / Number(result?.image_size?.height)
  const mapRatio = loadedMapSize?.src === result.output_image
    ? loadedMapSize.ratio
    : (Number.isFinite(suppliedMapRatio) && suppliedMapRatio > 0 ? suppliedMapRatio : 1)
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
  const highRiskCount = Array.isArray(result?.heatmap)
    ? result.heatmap.filter((cell) => cell.risk === 'high').length
    : 0
  const simulationFrames = resolvedSimulationFrames.length
    ? resolvedSimulationFrames
    : (result?.output_image ? [result.output_image] : [])
  const maxSimulationWeek = Math.max(0, simulationFrames.length - 1)
  const simulationImage = simulationFrames[selectedWeek] || simulationFrames[0] || result.output_image
  const visibleNarrative = buildRiskNarrative(selectedCell, result.infected_points, result.image_size)
  const riskHeadingLines = formatRiskHeading(selectedCell?.risk)
  const visibleActions = buildContextActions(selectedCell)

  const infectedSignal = getMetricSignal('infected', infectedCount)
  const temperatureSignal = getMetricSignal('temperature', result.environment_summary.avg_temperature)
  const humiditySignal = getMetricSignal('humidity', result.environment_summary.avg_humidity)
  const soilSignal = getMetricSignal('soil', result.environment_summary.avg_soil_moisture)
  const detectionConfidenceRange = getDetectionConfidenceRange(result.infected_points)
  const executiveSummary = buildExecutiveSummary(result)
  const estimatedYieldAtRisk = localReport?.summary?.estimated_yield_at_risk_tonnes
  const yieldRiskAssumptions = localReport?.summary?.yield_risk_assumptions
  const yieldRiskSignal = getYieldAtRiskSignal(estimatedYieldAtRisk)
  const summaryTone = infectedCount > 0 ? 'danger' : highRiskCount > 0 ? 'warning' : 'neutral'
  const summaryAction = infectedCount > 0
    ? 'Recommended action: dispatch immediate field inspection and isolate the highest-risk zones first.'
    : highRiskCount > 0
      ? 'Recommended action: prioritize scouting and preventive treatment in the highlighted zones.'
      : 'Recommended action: continue routine monitoring and schedule the next scan normally.'

  const metricCards = [
    {
      key: 'infected',
      label: 'Infected Trees',
      status: infectedSignal.status,
      tone: infectedSignal.tone,
      value: infectedCount,
      description: infectedSignal.helper,
    },
    {
      key: 'yield',
      label: 'Estimated Yield at Risk',
      status: yieldRiskSignal.status,
      tone: yieldRiskSignal.tone,
      value: Number.isFinite(Number(estimatedYieldAtRisk))
        ? `${Number(estimatedYieldAtRisk).toFixed(2)} tons`
        : 'N/A',
      description: yieldRiskAssumptions
        ? `Estimate uses ${yieldRiskAssumptions.cpo_tonnes_per_infected_tree} tons/tree and ${(yieldRiskAssumptions.loss_factor * 100).toFixed(0)}% loss.`
        : yieldRiskSignal.helper,
    },
    {
      key: 'confidence',
      label: 'Avg Detection Confidence',
      status: 'YOLO-V8 model',
      tone: 'neutral',
      value: getDetectionConfidenceValue(result.infected_points),
      description: detectionConfidenceRange
        ? `${detectionConfidenceRange} confidence range`
        : 'No infected trees detected in this scan.',
    },
    {
      key: 'temperature',
      label: 'Avg Temperature',
      status: temperatureSignal.status,
      tone: temperatureSignal.tone,
      value: Number.isFinite(Number(result.environment_summary.avg_temperature))
        ? `${result.environment_summary.avg_temperature} C`
        : 'N/A',
      description: temperatureSignal.helper,
    },
    {
      key: 'humidity',
      label: 'Avg Humidity',
      status: humiditySignal.status,
      tone: humiditySignal.tone,
      value: Number.isFinite(Number(result.environment_summary.avg_humidity))
        ? `${result.environment_summary.avg_humidity}%`
        : 'N/A',
      description: humiditySignal.helper,
    },
    {
      key: 'soil',
      label: 'Avg Soil Moisture',
      status: soilSignal.status,
      tone: soilSignal.tone,
      value: Number.isFinite(Number(result.environment_summary.avg_soil_moisture))
        ? result.environment_summary.avg_soil_moisture
        : 'N/A',
      description: soilSignal.helper,
    },
  ]

  const closeCellTooltip = () => {
    setSelectedCell(null)
    setDetailView('overview')
  }

  const handleSelectCell = (cell) => {
    if (selectedCell && selectedCell.x === cell.x && selectedCell.y === cell.y) {
      closeCellTooltip()
      return
    }

    setDetailView('overview')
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
  }, [selectedCell, detailView])

  useEffect(() => {
    if (selectedCell && window.matchMedia('(max-width: 1080px)').matches) {
      cellDetailsRef.current?.scrollIntoView({ block: 'start' })
    }
  }, [selectedCell])

  useEffect(() => {
    closeCellTooltip()
  }, [result?.history_id])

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
  }, [result?.history_id, maxSimulationWeek])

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
                if (onReportUpdate) onReportUpdate(reportResponse.report)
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
          <h1 className="results-title">Field Risk Overview</h1>
          <p className="results-subtitle">
            {result.title || 'Plantation scan'}
          </p>
          <div className="scan-result-actions">
            {result.history_id && result.report ? (
              <div className="report-preview-actions">
                <a className="report-preview-download button-secondary" href={getHistoryReportPdfUrl(result.history_id)}>
                  <Download size={16} aria-hidden="true" /> Download PDF
                </a>
                {Array.isArray(result.heatmap) ? (
                  <a className="report-preview-download button-secondary" href={getHistoryReportExcelUrl(result.history_id)}>
                    <Download size={16} aria-hidden="true" /> Download Excel
                  </a>
                ) : null}
              </div>
            ) : null}
            {scanActions}
          </div>
        </header>

        {scanContext}

        <section className={`results-summary-banner severity-${summaryTone}`}>
          <div className="results-summary-banner-content">
            <strong>{executiveSummary}</strong>
            <p>{summaryAction}</p>
          </div>
        </section>

        <section className="results-section">
          <h2 className="results-section-title">Infection Risk Map</h2>
              <div className="results-map-legend" aria-label="Heatmap legend">
                <div className="results-map-legend-items">
                  <span className="results-map-legend-item">
                    <span className="results-map-legend-swatch risk-high" />
                    High risk
                  </span>
                  <span className="results-map-legend-item">
                    <span className="results-map-legend-swatch risk-medium" />
                    Medium risk
                  </span>
                  <span className="results-map-legend-item">
                    <span className="results-map-legend-swatch risk-low" />
                    Low risk
                  </span>
                  <span className="results-map-legend-item">
                    <span className="results-map-legend-swatch risk-infected" />
                    Blue dot = infected tree
                  </span>
                </div>
              </div>

          <div className="simple-results-heatmap-stack scan-media-grid" style={{ '--risk-map-ratio': mapRatio }}>
            <div className="simple-results-heatmap-visual" ref={mapVisualRef}>
              <div className="results-image-block interactive risk-map-image">
                <img
                  src={result.output_image}
                  alt="Drone image with infection risk zones marked in red, amber, and green"
                  className="results-image"
                  width={result.image_size?.width}
                  height={result.image_size?.height}
                  onLoad={(event) => {
                    const image = event.currentTarget
                    if (image.naturalWidth && image.naturalHeight) {
                      setLoadedMapSize({ src: result.output_image, ratio: image.naturalWidth / image.naturalHeight })
                    }
                  }}
                />

                <div className="heatmap-grid-overlay">
                  {result.heatmap.map((cell, index) => {
                    const isSelected =
                      selectedCell &&
                      selectedCell.x === cell.x &&
                      selectedCell.y === cell.y

                    return (
                      <button
                        key={index}
                        type="button"
                        className={`heatmap-grid-cell ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleSelectCell(cell)}
                        aria-pressed={Boolean(isSelected)}
                        aria-controls={cellDetailsId}
                        aria-label={`Select area row ${cell.y + 1}, column ${cell.x + 1}`}
                      />
                    )
                  })}
                </div>
              </div>
            </div>

            <aside ref={cellDetailsRef} id={cellDetailsId} className="risk-cell-details"
              style={detailsHeight ? { '--risk-details-height': `${detailsHeight}px` } : undefined}
              aria-labelledby={`${cellDetailsId}-title`}>
              <div className="risk-cell-details-header">
                <h3 id={`${cellDetailsId}-title`}>
                  {selectedCell ? `Row ${selectedCell.y + 1}, column ${selectedCell.x + 1}` : 'Area details'}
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
                      {detailView === 'overview' ? (
                        <>
                          <h3 className="results-priority-heading">
                            <span>{riskHeadingLines[0]}</span>
                            <span>{riskHeadingLines[1]}</span>
                          </h3>
                          <p className="results-priority-message">{getRiskAdvisory(selectedCell.risk)}</p>

                          <div className="simple-results-cell-highlights">
                            <span className="simple-results-cell-highlight">
                              {selectedCell.detected_infected_trees} tree{selectedCell.detected_infected_trees === 1 ? '' : 's'} detected
                            </span>
                            <span className="simple-results-cell-highlight">
                              Nearby infection: {selectedCell.infection_nearby ? 'Yes' : 'No'}
                            </span>
                          </div>

                          <div className="results-detail-block">
                            <h4>Why this area was assigned</h4>
                            <ul>
                              {visibleNarrative.map((item, index) => (
                                <li key={index}>{item}</li>
                              ))}
                            </ul>
                          </div>

                          <div className="results-detail-block">
                            <h4>{getRecommendationHeading(selectedCell.risk)}</h4>
                            <ul>
                              {visibleActions.map((action, index) => (
                                <li key={index}>{action}</li>
                              ))}
                            </ul>
                          </div>

                        </>
                      ) : (
                        <>
                          <div className="results-detail-block results-detail-block-first">
                            <h4>Supporting Details</h4>
                            <ul className="results-supporting-list">
                              <li><strong>Latitude:</strong> {selectedCell.lat}</li>
                              <li><strong>Longitude:</strong> {selectedCell.lon}</li>
                              <li><strong>Temperature:</strong> {selectedCell.factors.temperature} C</li>
                              <li><strong>Humidity:</strong> {selectedCell.factors.humidity}%</li>
                              <li><strong>Soil moisture:</strong> {selectedCell.factors.soil_moisture}</li>
                              <li><strong>Infected trees in this area:</strong> {selectedCell.detected_infected_trees}</li>
                              <li><strong>Nearby infected tree:</strong> {selectedCell.infection_nearby ? 'Yes' : 'No'}</li>
                            </ul>
                          </div>

                        </>
                      )}
                    </div>
              ) : <p className="risk-cell-details-placeholder">Select an area on the map to see its risk level, what caused it, and what to do next.</p>}
              {selectedCell ? (
                <div className="risk-cell-details-footer">
                  <button type="button" className="results-details-toggle button-secondary"
                    onClick={() => setDetailView(detailView === 'overview' ? 'details' : 'overview')}>
                    {detailView === 'overview' ? 'Show supporting details' : 'Back to summary'}
                  </button>
                </div>
              ) : null}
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
                <dd className="scan-reading-note">{card.description}</dd>
              </div>
            ))}
          </dl>
        </section>

        {comparison}

        <section className="results-section scan-projection">
          <h2 className="results-section-title">Estimated Risk Expansion</h2>
          <div className="scan-media-grid" style={{ '--risk-map-ratio': mapRatio }}>
            <div className="scan-projection-frame">
              <img
                src={simulationImage}
                alt={selectedWeek === 0 ? 'Current risk map' : `Projected risk map for week ${selectedWeek}`}
                className="results-simulation-image"
                width={result.image_size?.width}
                height={result.image_size?.height}
                loading="lazy"
              />
            </div>
            <div className="scan-projection-controls">
              <label htmlFor={`${cellDetailsId}-week`}>Projection timeline</label>
              <p className="scan-section-intro" id={`${cellDetailsId}-projection`}>
                Move the slider to see how risk could change if no action is taken.
              </p>
              <output htmlFor={`${cellDetailsId}-week`} className="scan-projection-week">
                {selectedWeek === 0 ? 'Current state' : `Week ${selectedWeek}`}
              </output>
              <input
                id={`${cellDetailsId}-week`}
                type="range"
                aria-describedby={`${cellDetailsId}-projection`}
                aria-valuetext={selectedWeek === 0 ? 'Current state' : `Week ${selectedWeek}`}
                min="0"
                max={maxSimulationWeek}
                value={selectedWeek}
                onChange={(e) => setSelectedWeek(Number(e.target.value))}
                className="results-slider"
                disabled={maxSimulationWeek === 0}
              />
              <div className="results-slider-caption">
                <span>Current state</span>
                <span>
                  {maxSimulationWeek === 0
                    ? `Week ${Math.max(0, expectedSimulationFrames - 1)}`
                    : `Week ${maxSimulationWeek}`}
                </span>
              </div>
              {simulationFrameStatus !== 'complete' ? (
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
