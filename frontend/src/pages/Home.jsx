import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  FileImage,
  Home as HomeIcon,
  MapPinned,
  MoreHorizontal,
  Plus,
  Settings,
  Upload,
} from 'lucide-react'
import UploadSection from '../services/UploadSection'
import SimpleResultsView from '../services/SimpleResultsView'
import ResultChat from '../services/ResultChat'
import RenameLandDialog from '../services/RenameLandDialog'
import AgentStream from '../services/AgentStream'
import {
  deleteAllHistoryScans,
  createLand,
  deleteLand,
  fetchHistory,
  fetchHistoryScan,
  fetchLands,
  fetchLandScans,
  predictScan,
  renameLand,
} from '../services/api'

function buildAnalysisFormData(entry, landId) {
  const formData = new FormData()
  formData.append('image', entry.file)

  if (entry.lat) formData.append('lat', entry.lat)
  if (entry.lon) formData.append('lon', entry.lon)
  if (entry.altitude) formData.append('altitude', entry.altitude)
  if (landId != null) formData.append('land_id', landId)

  return formData
}

export default function Home() {
  const [isLoading, setIsLoading] = useState(false)
  const [isLandsLoading, setIsLandsLoading] = useState(true)
  const [isHistoryLoading, setIsHistoryLoading] = useState(true)
  const [error, setError] = useState('')
  const [historyItems, setHistoryItems] = useState([])
  const [lands, setLands] = useState([])
  const [selectedLandId, setSelectedLandId] = useState(null)
  const [isUploadingImage, setIsUploadingImage] = useState(false)
  const [uploadLandId, setUploadLandId] = useState(null)
  const [isCreatingLand, setIsCreatingLand] = useState(false)
  const [createLandName, setCreateLandName] = useState('')
  const [isCreatingLandSaving, setIsCreatingLandSaving] = useState(false)
  const [currentResult, setCurrentResult] = useState(null)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [isDeletingAllHistory, setIsDeletingAllHistory] = useState(false)
  const [isDeleteAllConfirmOpen, setIsDeleteAllConfirmOpen] = useState(false)
  const [agentStreamData, setAgentStreamData] = useState(null)
  const [showAgentStream, setShowAgentStream] = useState(false)
  const [newLandId, setNewLandId] = useState(null)
  const [landNameInput, setLandNameInput] = useState('')
  const [isSavingLandName, setIsSavingLandName] = useState(false)
  const [landNameSaved, setLandNameSaved] = useState(false)
  const [landMenuOpenId, setLandMenuOpenId] = useState(null)
  const [renamingLandId, setRenamingLandId] = useState(null)
  const [renamingLandValue, setRenamingLandValue] = useState('')
  const [isRenamingLand, setIsRenamingLand] = useState(false)
  const [renameError, setRenameError] = useState('')
  const renameReturnFocusRef = useRef(null)
  const [isDeletingLandId, setIsDeletingLandId] = useState(null)
  const [deleteConfirmLandId, setDeleteConfirmLandId] = useState(null)
  const [landScans, setLandScans] = useState([])
  const [isLandScansLoading, setIsLandScansLoading] = useState(false)
  const [selectedScanId, setSelectedScanId] = useState(null)
  const [selectedScanResult, setSelectedScanResult] = useState(null)
  const [isLoadingScan, setIsLoadingScan] = useState(false)
  const workspaceView = showAgentStream && agentStreamData ? 'progress'
    : currentResult || (selectedScanResult && selectedLandId !== null) ? 'results'
    : isCreatingLand ? 'create'
    : isUploadingImage ? 'upload'
    : selectedLandId !== null ? 'land'
    : 'home'

  useEffect(() => {
    document.scrollingElement?.scrollTo({ top: 0, behavior: 'instant' })
  }, [workspaceView])

  const loadLands = async () => {
    try {
      setIsLandsLoading(true)
      const response = await fetchLands()
      setLands(response.lands || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setIsLandsLoading(false)
    }
  }

  const loadHistory = async () => {
    try {
      setIsHistoryLoading(true)
      const response = await fetchHistory()
      setHistoryItems(response.scans || [])
    } catch {
      setHistoryItems([])
    } finally {
      setIsHistoryLoading(false)
    }
  }

  useEffect(() => {
    loadLands()
    loadHistory()
  }, [])

  useEffect(() => {
    const handleWindowClick = () => setLandMenuOpenId(null)
    window.addEventListener('click', handleWindowClick)
    return () => window.removeEventListener('click', handleWindowClick)
  }, [])

  useEffect(() => {
    if (selectedLandId === null) {
      setLandScans([])
      setSelectedScanId(null)
      setSelectedScanResult(null)
      return
    }

    let cancelled = false
    const load = async () => {
      try {
        setIsLandScansLoading(true)
        const response = await fetchLandScans(selectedLandId)
        if (cancelled) return
        const scans = (response.scans || []).reverse()
        setLandScans(scans)
      } catch (err) {
        if (!cancelled) setError(err.message)
      } finally {
        if (!cancelled) setIsLandScansLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [selectedLandId])

  const resetToNewAnalysis = (landId = null) => {
    setAgentStreamData(null)
    setShowAgentStream(false)
    setCurrentResult(null)
    setNewLandId(null)
    setLandNameInput('')
    setLandNameSaved(false)
    setSelectedLandId(null)
    setSelectedScanId(null)
    setSelectedScanResult(null)
    setIsUploadingImage(true)
    setUploadLandId(landId)
    setIsCreatingLand(false)
    setError('')
    setIsLoading(false)
  }

  const openCreateLand = () => {
    goHome()
    setCreateLandName('')
    setIsCreatingLand(true)
  }

  const handleCreateLand = async (event) => {
    event.preventDefault()
    if (!createLandName.trim() || isCreatingLandSaving) return
    try {
      setIsCreatingLandSaving(true)
      setError('')
      const response = await createLand(createLandName.trim())
      setLands((current) => [{ ...response.land, scan_count: 0 }, ...current])
      setIsCreatingLand(false)
      setSelectedLandId(response.land.id)
      setCreateLandName('')
    } catch (err) {
      setError(err.message || 'Could not create land. Please try again.')
    } finally {
      setIsCreatingLandSaving(false)
    }
  }

  const handleAnalyzeImage = async (entry) => {
    try {
      setIsLoading(true)
      setError('')
      setCurrentResult(null)
      setSelectedLandId(null)
      setSelectedScanId(null)
      setSelectedScanResult(null)
      setAgentStreamData(null)
      setShowAgentStream(false)

      const response = await predictScan(buildAnalysisFormData(entry, uploadLandId))
      const result = response.data

      setCurrentResult(result)
      setIsUploadingImage(false)
      setAgentStreamData(result)
      setShowAgentStream(true)
      setLandNameSaved(false)

      if (result?.land_id) {
        const scansResponse = await fetchLandScans(result.land_id)
        setLandScans((scansResponse.scans || []).reverse())
      } else {
        setLandScans([])
      }

      await loadLands()
      const landId = result?.land_id ?? null
      if (landId) {
        const updatedLands = await fetchLands()
        const matchedLand = (updatedLands.lands || []).find((land) => land.id === landId)
        setLands(updatedLands.lands || [])
        if (matchedLand && !matchedLand.name) {
          setNewLandId(landId)
          setLandNameInput('')
          setLandNameSaved(false)
        } else {
          setNewLandId(null)
        }
      } else {
        setNewLandId(null)
      }
      await loadHistory()
    } catch (err) {
      setError(err.message || 'Analysis failed. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  const handleDeleteAllHistory = async () => {
    try {
      setIsDeletingAllHistory(true)
      setError('')

      await deleteAllHistoryScans()
      await loadHistory()

      setCurrentResult(null)
      setIsDeleteAllConfirmOpen(false)
      setIsSettingsOpen(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setIsDeletingAllHistory(false)
    }
  }

  const handleSaveLandName = async () => {
    if (!landNameInput.trim() || !newLandId) return

    try {
      setIsSavingLandName(true)
      await renameLand(newLandId, landNameInput.trim())
      await loadLands()
      setLandNameSaved(true)
      setNewLandId(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setIsSavingLandName(false)
    }
  }

  const closeRenameDialog = () => {
    setRenamingLandId(null)
    setRenamingLandValue('')
    setRenameError('')
  }

  const handleRenameLand = async () => {
    const name = renamingLandValue.trim()
    if (!name || renamingLandId === null || isRenamingLand) return
    setIsRenamingLand(true)
    setRenameError('')
    try {
      await renameLand(renamingLandId, name)
      setLands((current) => current.map((land) => land.id === renamingLandId ? { ...land, name } : land))
      closeRenameDialog()
    } catch (err) {
      setRenameError(`${err.message}. Please try again.`)
    } finally {
      setIsRenamingLand(false)
    }
  }

  const handleDeleteLand = async (landId) => {
    try {
      setIsDeletingLandId(landId)
      await deleteLand(landId)
      await loadLands()
      setDeleteConfirmLandId(null)
      setLandMenuOpenId(null)
      if (selectedLandId === landId) setSelectedLandId(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setIsDeletingLandId(null)
    }
  }

  const goHome = () => {
    setSelectedLandId(null)
    setSelectedScanId(null)
    setSelectedScanResult(null)
    setIsUploadingImage(false)
    setUploadLandId(null)
    setIsCreatingLand(false)
    setCurrentResult(null)
    setNewLandId(null)
    setLandNameInput('')
    setLandNameSaved(false)
    setLandMenuOpenId(null)
    setRenamingLandId(null)
    setRenamingLandValue('')
    setDeleteConfirmLandId(null)
    setAgentStreamData(null)
    setShowAgentStream(false)
    setError('')
  }

  const formatRelativeTime = (value) => {
    if (!value) return 'No scans yet'

    // Saved timestamps without an offset are UTC, as written by the backend.
    const normalizedValue = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)
      ? `${value}Z` : value
    const timestamp = new Date(normalizedValue).getTime()
    if (Number.isNaN(timestamp)) return 'Unknown'

    const diffMs = Date.now() - timestamp
    const minute = 60 * 1000
    const hour = 60 * minute
    const day = 24 * hour
    const week = 7 * day
    const month = 30 * day

    if (diffMs < hour) {
      const minutes = Math.max(1, Math.round(diffMs / minute))
      return `${minutes} minute${minutes === 1 ? '' : 's'} ago`
    }

    if (diffMs < day) {
      const hours = Math.round(diffMs / hour)
      return `${hours} hour${hours === 1 ? '' : 's'} ago`
    }

    if (diffMs < week) {
      const days = Math.round(diffMs / day)
      return `${days} day${days === 1 ? '' : 's'} ago`
    }

    if (diffMs < month) {
      const weeks = Math.round(diffMs / week)
      return `${weeks} week${weeks === 1 ? '' : 's'} ago`
    }

    const months = Math.round(diffMs / month)
    return `${months} month${months === 1 ? '' : 's'} ago`
  }

  const getRiskMeta = (land) => {
    if (!land.scan_count) return { label: 'No scans yet', className: 'neutral' }
    const score = Number(land?.latest_risk_score ?? 0)

    if (score >= 0.68) {
      return { label: 'High risk', className: 'high' }
    }

    if (score >= 0.4) {
      return { label: 'Medium risk', className: 'medium' }
    }

    return { label: 'Low risk', className: 'low' }
  }

  const getAreaScans = (scans, currentScanId) => {
    const current = scans?.find((scan) => scan.id === currentScanId)
    if (current?.lat == null || current?.lon == null) return []
    return scans.filter((scan) => (
      scan.lat != null && scan.lon != null &&
      Math.abs(Number(scan.lat) - Number(current.lat)) <= 0.0001 &&
      Math.abs(Number(scan.lon) - Number(current.lon)) <= 0.0001
    ))
  }

  const buildScanComparison = (scans, currentScanId) => {
    if (!scans || scans.length === 0) return null

    const orderedScans = getAreaScans(scans, currentScanId).reverse()
    const currentIndex = orderedScans.findIndex((scan) => scan.id === currentScanId)
    if (currentIndex === -1) return null

    const first = orderedScans[0]
    const current = orderedScans[currentIndex]
    const previous = currentIndex > 0 ? orderedScans[currentIndex - 1] : null

    const toPercent = (val) => {
      const n = Number(val ?? 0)
      return `${(n * 100).toFixed(1)}%`
    }

    const getRiskClass = (val) => {
      const n = Number(val ?? 0)
      if (n >= 0.68) return 'high'
      if (n >= 0.4) return 'medium'
      return 'low'
    }

    return {
      first,
      previous,
      current,
      toPercent,
      getRiskClass,
      isFirstScan: currentIndex === 0,
      isSecondScan: currentIndex === 1,
    }
  }

  const getPrevScan = (scans, currentId) => {
    const areaScans = getAreaScans(scans, currentId)
    const currentIndex = areaScans.findIndex((scan) => scan.id === currentId)
    return currentIndex >= 0 ? areaScans[currentIndex + 1] ?? null : null
  }

  const handleSelectScan = async (scanId) => {
    try {
      setIsLoadingScan(true)
      setSelectedScanId(scanId)
      const response = await fetchHistoryScan(scanId)
      const scan = response.scan
      const payload = scan?.payload ?? {}
      setCurrentResult(null)
      setSelectedScanResult({ ...payload, history_id: scan.id, land_id: scan.land_id })
    } catch (err) {
      setError(err.message)
    } finally {
      setIsLoadingScan(false)
    }
  }

  const ScanComparisonBar = ({ scans, currentScanId }) => {
    const data = buildScanComparison(scans, currentScanId)
    if (!data) return null

    const { first, previous, current, toPercent, getRiskClass, isFirstScan, isSecondScan } = data

    if (isFirstScan) {
      return (
        <div className="scan-comparison-bar baseline">
          <span className="scan-comparison-label">
            This is the first scan for this area - baseline established.
          </span>
        </div>
      )
    }

    if (isSecondScan) {
      return (
        <div className="scan-comparison-bar">
          <div className="scan-comparison-point">
            <span className="scan-comparison-point-label">First Scan</span>
            <span className={`scan-comparison-score ${getRiskClass(first.avg_risk_score)}`}>
              {toPercent(first.avg_risk_score)}
            </span>
            <span className="scan-comparison-date">{formatRelativeTime(first.timestamp)}</span>
          </div>
          <div className="scan-comparison-arrow">{'->'}</div>
          <div className="scan-comparison-point current">
            <span className="scan-comparison-point-label">Now</span>
            <span className={`scan-comparison-score ${getRiskClass(current.avg_risk_score)}`}>
              {toPercent(current.avg_risk_score)}
            </span>
            <span className="scan-comparison-date">{formatRelativeTime(current.timestamp)}</span>
          </div>
        </div>
      )
    }

    const change =
      Number(current.avg_risk_score ?? 0) - Number(previous.avg_risk_score ?? 0)
    const changeLabel =
      change > 0
        ? `+${(change * 100).toFixed(1)}%`
        : change < 0
          ? `${(change * 100).toFixed(1)}%`
          : 'No change'

    return (
      <div className="scan-comparison-bar">
        <div className="scan-comparison-point">
          <span className="scan-comparison-point-label">First Scan</span>
          <span className={`scan-comparison-score ${getRiskClass(first.avg_risk_score)}`}>
            {toPercent(first.avg_risk_score)}
          </span>
          <span className="scan-comparison-date">{formatRelativeTime(first.timestamp)}</span>
        </div>
        <div className="scan-comparison-arrow">{'->'}</div>
        <div className="scan-comparison-point">
          <span className="scan-comparison-point-label">Last Scan</span>
          <span className={`scan-comparison-score ${getRiskClass(previous.avg_risk_score)}`}>
            {toPercent(previous.avg_risk_score)}
          </span>
          <span className="scan-comparison-date">{formatRelativeTime(previous.timestamp)}</span>
        </div>
        <div className="scan-comparison-arrow">{'->'}</div>
        <div className="scan-comparison-point current">
          <span className="scan-comparison-point-label">Now</span>
          <span className={`scan-comparison-score ${getRiskClass(current.avg_risk_score)}`}>
            {toPercent(current.avg_risk_score)}
          </span>
          <span className="scan-comparison-date">{formatRelativeTime(current.timestamp)}</span>
          <span className={`scan-comparison-change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>
            {changeLabel}
          </span>
        </div>
        <div className="scan-comparison-history">
          <button
            type="button"
            className="button-secondary scan-comparison-history-btn"
            onClick={() => setSelectedScanResult(null)}
          >
            {'View full history ->'}
          </button>
        </div>
      </div>
    )
  }

  const renderMainContent = () => {
    if (workspaceView === 'progress') {
      return (
        <section className="dashboard-page scan-workspace scan-progress-page">
          <header className="scan-workspace-header">
            <h1 className="dashboard-page-title">Preparing your scan summary</h1>
            <p>The image analysis is complete. You can open your results while the summary is being prepared.</p>
          </header>

          <div>
            <button className="button-dark scan-primary-action" type="button" onClick={() => setShowAgentStream(false)}>
              View results now <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>

          <AgentStream
            analysisData={agentStreamData}
            onComplete={() => setShowAgentStream(false)}
          />
        </section>
      )
    }

    if (currentResult) {
      return (
        <section className="dashboard-page scan-workspace scan-results-page">
          <div>
            <button type="button" className="scan-back-link" onClick={goHome}>
              <ArrowLeft size={16} aria-hidden="true" /> Back to lands
            </button>
          </div>
          <SimpleResultsView result={currentResult} scanActions={
            <ResultChat key={currentResult.history_id} result={currentResult}
              prevScan={getPrevScan(landScans, currentResult.history_id)} />
          } scanContext={newLandId && !landNameSaved ? (
                <div className="new-land-banner">
                  <label className="new-land-banner-content" htmlFor="scan-land-name">
                    <MapPinned size={16} aria-hidden="true" />
                    Name your new land
                  </label>
                  <div className="new-land-banner-actions">
                    <input
                      className="new-land-banner-input"
                      id="scan-land-name"
                      type="text"
                      maxLength={100}
                      placeholder="e.g. Sabah North Block A"
                      value={landNameInput}
                      onChange={(e) => setLandNameInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSaveLandName()}
                      disabled={isSavingLandName}
                    />
                    <button
                      className="button-dark new-land-banner-save"
                      onClick={handleSaveLandName}
                      disabled={isSavingLandName || !landNameInput.trim()}
                    >
                      {isSavingLandName ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      className="button-secondary new-land-banner-skip"
                      onClick={() => setNewLandId(null)}
                      disabled={isSavingLandName}
                    >
                      Skip
                    </button>
                  </div>
                </div>
          ) : null} comparison={<ScanComparisonBar scans={landScans} currentScanId={currentResult.history_id} />} />
        </section>
      )
    }

    if (selectedScanResult && selectedLandId !== null) {
      return (
        <section className="dashboard-page scan-workspace scan-results-page">
          <div className="scan-result-topbar">
            <button
              type="button"
              className="scan-back-link"
              onClick={() => {
                setSelectedScanResult(null)
                setSelectedScanId(null)
              }}
            >
              <ArrowLeft size={16} aria-hidden="true" /> Back to Land
            </button>
          </div>

          <SimpleResultsView result={selectedScanResult} scanActions={
            <ResultChat key={selectedScanResult.history_id} result={selectedScanResult}
              prevScan={getPrevScan(landScans, selectedScanResult.history_id)} />
          } comparison={<ScanComparisonBar scans={landScans} currentScanId={selectedScanResult.history_id} />} />
        </section>
      )
    }

    if (workspaceView === 'create') {
      return (
        <section className="dashboard-page scan-workspace lands-create-page">
          <button className="scan-back-link land-detail-back" type="button" onClick={goHome} disabled={isCreatingLandSaving}>
            <ArrowLeft size={16} aria-hidden="true" /> Back to Home
          </button>
          <header className="scan-workspace-header">
            <h1 className="dashboard-page-title">Create Land</h1>
            <p className="dashboard-page-description">Give your plantation or block a name. You can upload images after creating it.</p>
          </header>
          <form className="create-land-form" onSubmit={handleCreateLand}>
            <label htmlFor="create-land-name">Land name</label>
            <input id="create-land-name" value={createLandName} onChange={(event) => setCreateLandName(event.target.value)} placeholder="e.g. Sabah North Block A" maxLength={100} required autoFocus disabled={isCreatingLandSaving} />
            <p>Each image keeps its own location, so you can scan different parts of this land.</p>
            {error ? <div className="error-message" role="alert">{error}</div> : null}
            <div className="create-land-form-actions">
              <button className="button-secondary" type="button" onClick={goHome} disabled={isCreatingLandSaving}>Cancel</button>
              <button className="button-dark" type="submit" disabled={!createLandName.trim() || isCreatingLandSaving}>
                {isCreatingLandSaving ? 'Creating...' : 'Create Land'}
              </button>
            </div>
          </form>
        </section>
      )
    }

    if (workspaceView === 'upload') {
      const uploadLand = lands.find((land) => land.id === uploadLandId)
      return (
        <section className="dashboard-page scan-workspace scan-upload-page">
          <div>
            <button className="scan-back-link" type="button" disabled={isLoading} onClick={() => {
              setIsUploadingImage(false)
              setSelectedLandId(uploadLandId)
              setUploadLandId(null)
              setError('')
            }}><ArrowLeft size={16} aria-hidden="true" /> {uploadLandId != null ? 'Back to Land' : 'Back to Home'}</button>
          </div>
          <header className="scan-workspace-header">
            <h1 className="dashboard-page-title">Upload a drone image</h1>
            <p className="dashboard-page-description">
              {uploadLandId != null
                ? `This scan will be saved under ${uploadLand?.name || 'Unnamed Land'}.`
                : 'A new land will be created after your image is successfully analyzed.'}
            </p>
          </header>

          <UploadSection
            onAnalyze={handleAnalyzeImage}
            isLoading={isLoading}
            error={error}
          />
        </section>
      )
    }

    if (workspaceView === 'land') {
      const selectedLand = lands.find((land) => land.id === selectedLandId)
      const scanCount = isLandScansLoading ? (selectedLand?.scan_count || 0) : landScans.length

      return (
        <section className="dashboard-page scan-workspace land-detail-page">
          <header className="land-detail-header">
            <button
              type="button"
              className="scan-back-link land-detail-back"
              onClick={() => {
                setSelectedLandId(null)
                setSelectedScanId(null)
              }}
            >
              <ArrowLeft size={16} aria-hidden="true" /> Back to lands
            </button>

            <div className="land-detail-title-row">
              <div className="land-detail-title scan-workspace-header">
                <h1 className="dashboard-page-title">
                  {selectedLand?.name || 'Unnamed Land'}
                </h1>
                <p className="land-detail-description">Review past scans or upload a new image for this land.</p>
              </div>

              <button
                type="button"
                className="button-dark land-detail-new-scan"
                onClick={() => resetToNewAnalysis(selectedLandId)}
              >
                <Upload size={16} aria-hidden="true" />
                <span>Upload Image</span>
              </button>
            </div>
          </header>

          {error ? <div className="error-message" role="alert">{error}</div> : null}
          <section className="land-record-panel" aria-labelledby="scan-history-heading">
            <header className="land-record-header">
              <h2 id="scan-history-heading">Scan history</h2>
              {!isLandScansLoading ? <span className="land-record-count">{scanCount} scan{scanCount !== 1 ? 's' : ''}</span> : null}
            </header>
            {isLandScansLoading || isLoadingScan ? (
              <p className="land-record-empty" role="status">{isLoadingScan ? 'Opening scan…' : 'Loading scans…'}</p>
            ) : landScans.length === 0 ? (
              <p className="land-record-empty">No scans yet. Upload an image to add your first scan.</p>
            ) : (
            <ul className="land-scans-list" role="list">
              {landScans.map((scan, index) => {
                const riskScore = Number(scan.avg_risk_score ?? 0)
                const riskLabel = riskScore >= 0.68 ? 'High' : riskScore >= 0.4 ? 'Medium' : 'Low'
                const riskClass = riskScore >= 0.68 ? 'high' : riskScore >= 0.4 ? 'medium' : 'low'
                const scanNumber = landScans.length - index

                return (
                  <li key={scan.id} className="land-record-row">
                  <button
                    type="button"
                    className={`land-scan-card ${selectedScanId === scan.id ? 'active' : ''}`}
                    onClick={() => handleSelectScan(scan.id)}
                    disabled={isLoadingScan}
                  >
                    <div className="land-scan-card-left">
                      <span className="land-scan-preview">
                        {scan.thumbnail ? <img src={scan.thumbnail} alt="" width={56} height={56} /> : <FileImage size={24} aria-hidden="true" />}
                      </span>
                      <span className="land-scan-info">
                        <span className="land-scan-number">{`Scan #${scanNumber}`}{index === 0 ? <span className="land-scan-latest">Latest</span> : null}</span>
                        <span className="land-scan-title">{scan.title || `Scan #${scanNumber}`}</span>
                        <span className="land-scan-date">{formatRelativeTime(scan.timestamp)}</span>
                      </span>
                    </div>
                    <div className="land-scan-card-right">
                      <span className={`land-risk-badge ${riskClass}`}>
                        {riskLabel} risk
                      </span>
                      <span className="land-scan-meta">
                        {scan.infected_count ?? 0} infected tree{scan.infected_count !== 1 ? 's' : ''}
                      </span>
                    </div>
                    <ChevronRight className="land-scan-arrow" size={20} aria-hidden="true" />
                  </button>
                  </li>
                )
              })}
            </ul>
            )}
          </section>
        </section>
      )
    }

    return (
      <section className="dashboard-page scan-workspace lands-home-page">
        <header className="scan-workspace-header">
          <h1 className="dashboard-page-title">My Plantation Lands</h1>
          <p className="lands-home-description">Start with an image or create a land to keep your scans together.</p>
        </header>

        <div className="lands-start-options">
          <article className="lands-start-option">
            <span className="lands-start-icon"><Upload size={22} aria-hidden="true" /></span>
            <h2>Start with an image</h2>
            <p>Upload a drone image. We’ll analyze it and create a new land for the results.</p>
            <button className="button-dark" type="button" onClick={() => resetToNewAnalysis()}>
              Upload Image <ChevronRight size={16} aria-hidden="true" />
            </button>
          </article>
          <article className="lands-start-option">
            <span className="lands-start-icon"><MapPinned size={22} aria-hidden="true" /></span>
            <h2>Set up your land first</h2>
            <p>Name your plantation or block, then upload images from different areas when you’re ready.</p>
            <button className="button-secondary" type="button" onClick={openCreateLand}>
              <Plus size={16} aria-hidden="true" /> Create Land
            </button>
          </article>
        </div>

        {error ? <div className="error-message" role="alert">{error}</div> : null}
        <section className="land-record-panel" aria-labelledby="your-lands-heading">
          <header className="land-record-header">
            <h2 id="your-lands-heading">Your lands</h2>
            {!isLandsLoading ? <span className="land-record-count">{lands.length} land{lands.length !== 1 ? 's' : ''}</span> : null}
          </header>
          {isLandsLoading ? (
            <p className="land-record-empty" role="status">Loading plantation lands…</p>
          ) : !lands.length ? (
            <p className="land-record-empty">Your lands will appear here after your first upload or when you create a land.</p>
          ) : (
          <ul className="land-overview-list" role="list">
            {lands.map((land) => {
              const riskMeta = getRiskMeta(land)
              const landName = land.name || 'Unnamed Land'

              return (
                <li
                  key={land.id}
                  className={`land-record-row land-overview-row${landMenuOpenId === land.id ? ' land-card-menu-open' : ''}`}
                >
                  <button className="land-scan-card land-overview-open" type="button" aria-label={`Open ${landName}`}
                    onClick={() => { setSelectedLandId(land.id); setError('') }}>
                    <span className="land-scan-card-left">
                      <span className="land-scan-preview">
                        {land.latest_thumbnail
                          ? <img src={land.latest_thumbnail} alt="" width={68} height={68} />
                          : <MapPinned size={24} aria-hidden="true" />}
                      </span>
                      <span className="land-scan-info">
                        <span className="land-scan-title land-card-title">{landName}</span>
                        <span className="land-scan-date">
                          {land.scan_count || 0} scan{land.scan_count !== 1 ? 's' : ''}
                          {land.last_scan_at ? ` · ${formatRelativeTime(land.last_scan_at)}` : ''}
                        </span>
                      </span>
                    </span>
                    <span className={`land-risk-badge ${riskMeta.className}`}>
                      {riskMeta.label}
                    </span>
                    <ChevronRight className="land-scan-arrow" size={20} aria-hidden="true" />
                  </button>

                    <div className="land-card-menu-wrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="land-card-menu-btn"
                        aria-label={`Options for ${landName}`}
                        aria-expanded={landMenuOpenId === land.id}
                        onClick={() => setLandMenuOpenId(landMenuOpenId === land.id ? null : land.id)}
                      >
                        <MoreHorizontal size={18} aria-hidden="true" />
                      </button>

                      {landMenuOpenId === land.id ? (
                        <div className="land-card-menu-dropdown">
                          <button
                            type="button"
                            className="land-card-menu-item"
                            onClick={(event) => {
                              renameReturnFocusRef.current = event.currentTarget.closest('.land-card-menu-wrap').querySelector('.land-card-menu-btn')
                              setRenamingLandId(land.id)
                              setRenamingLandValue(land.name || '')
                              setRenameError('')
                              setLandMenuOpenId(null)
                            }}
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            className="land-card-menu-item danger"
                            onClick={() => {
                              setDeleteConfirmLandId(land.id)
                              setLandMenuOpenId(null)
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      ) : null}
                    </div>
                </li>
            )
          })}
        </ul>
          )}
        </section>
      </section>
    )
  }

  return (
    <div className="analysis-shell">
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <p className="sidebar-app-kicker">Palm Oil Disease Analytics</p>
            <div className="sidebar-app-name">PalmGuard AI</div>
          </div>

          <nav className="sidebar-nav">
            <button
              className="sidebar-nav-item active"
              type="button"
              onClick={goHome}
            >
              <HomeIcon size={16} />
              <span>Home</span>
            </button>
          </nav>
        </div>

        <div className="sidebar-bottom-nav">
          <button
            className="sidebar-nav-item"
            type="button"
            onClick={() => setIsSettingsOpen(true)}
          >
            <Settings size={16} />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        {renderMainContent()}
      </main>

      {renamingLandId !== null ? (
        <RenameLandDialog value={renamingLandValue} onChange={setRenamingLandValue}
          onSave={handleRenameLand} onCancel={closeRenameDialog} isSaving={isRenamingLand}
          error={renameError} returnFocusRef={renameReturnFocusRef} />
      ) : null}

      {isSettingsOpen ? (
        <div className="settings-modal-backdrop" onClick={() => setIsSettingsOpen(false)}>
          <div
            className="settings-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="settings-modal-header">
              <h2>Settings</h2>
              <button
                type="button"
                className="settings-close-button button-secondary"
                onClick={() => setIsSettingsOpen(false)}
              >
                Close
              </button>
            </div>

            <div className="settings-modal-body">
              <div className="settings-section">
                <h3>History</h3>
                <p className="settings-section-text">
                  Delete every saved analysis from the sidebar at once.
                </p>

                <button
                  type="button"
                  className="settings-danger-button"
                  onClick={() => setIsDeleteAllConfirmOpen(true)}
                  disabled={isDeletingAllHistory || !historyItems.length}
                >
                  {isDeletingAllHistory ? 'Deleting...' : 'Delete all history'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {deleteConfirmLandId ? (
        <div className="settings-modal-backdrop" onClick={() => setDeleteConfirmLandId(null)}>
          <div className="delete-modal" onClick={(e) => e.stopPropagation()}>
            <div className="delete-modal-body">
              <h2>Delete this land?</h2>
              <p>This will permanently delete the land and all its scan history. This cannot be undone.</p>
            </div>
            <div className="delete-modal-actions">
              <button
                className="button-secondary"
                type="button"
                onClick={() => setDeleteConfirmLandId(null)}
                disabled={!!isDeletingLandId}
              >
                Cancel
              </button>
              <button
                className="button-dark delete-confirm-button"
                type="button"
                onClick={() => handleDeleteLand(deleteConfirmLandId)}
                disabled={!!isDeletingLandId}
              >
                {isDeletingLandId ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isDeleteAllConfirmOpen ? (
        <div className="settings-modal-backdrop" onClick={() => setIsDeleteAllConfirmOpen(false)}>
          <div
            className="delete-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="delete-modal-body">
              <h2>Delete all history?</h2>
              <p>
                This will delete every saved history entry. This cannot be undone.
              </p>
            </div>

            <div className="delete-modal-actions">
              <button
                type="button"
                className="delete-cancel-button button-secondary"
                onClick={() => setIsDeleteAllConfirmOpen(false)}
                disabled={isDeletingAllHistory}
              >
                Cancel
              </button>

              <button
                type="button"
                className="delete-confirm-button button-dark"
                onClick={handleDeleteAllHistory}
                disabled={isDeletingAllHistory}
              >
                {isDeletingAllHistory ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

