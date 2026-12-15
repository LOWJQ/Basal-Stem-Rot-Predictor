import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Download, ImagePlus } from 'lucide-react'
import { buildImageEntries } from './imageEntryUtils'

const sampleUrl = 'https://drive.google.com/uc?export=download&id=1gj41lPXMzr0JjqIXjFu1Fnt7rxXVNgCt'
const coordinates = [
  { name: 'lat', label: 'Latitude', min: -90, max: 90 },
  { name: 'lon', label: 'Longitude', min: -180, max: 180 },
  { name: 'altitude', label: 'Altitude (m)' },
]

export default function UploadSection({ onAnalyze, isLoading, error }) {
  const fileInputRef = useRef(null)
  const reviewRef = useRef(null)
  const readInProgress = useRef(false)
  const [dragActive, setDragActive] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [pendingEntry, setPendingEntry] = useState(null)
  const [fileError, setFileError] = useState('')
  const busy = isLoading || extracting

  const entryId = pendingEntry?.id
  useEffect(() => {
    if (entryId) reviewRef.current?.focus()
  }, [entryId])

  const openFilePicker = () => {
    if (busy) return
    fileInputRef.current.value = ''
    fileInputRef.current.click()
  }

  const processFiles = async (fileList) => {
    if (isLoading || readInProgress.current || !fileList?.length) return
    const file = fileList[0]
    setFileError('')
    if (fileList.length !== 1 || !['image/jpeg', 'image/png'].includes(file.type)) {
      setFileError('Choose one JPEG or PNG image.')
      return
    }
    if (file.size === 0 || file.size >= 10 * 1024 * 1024) {
      setFileError('Choose an image smaller than 10 MB that isn’t empty.')
      return
    }

    readInProgress.current = true
    setExtracting(true)
    try {
      const [entry] = await buildImageEntries([file])
      if (!entry?.preview) throw new Error('Preview unavailable')
      setPendingEntry(entry)
    } catch {
      setFileError('We couldn’t read this image. Try choosing another JPEG or PNG.')
    } finally {
      readInProgress.current = false
      setExtracting(false)
    }
  }

  return (
    <div className="scan-upload">
      <input ref={fileInputRef} type="file" name="image" accept="image/jpeg,image/png"
        onChange={(event) => processFiles(event.target.files)} hidden />

      {pendingEntry ? (
        <form className="scan-upload-review" autoComplete="off" onSubmit={(event) => {
          event.preventDefault()
          if (!busy) onAnalyze(pendingEntry)
        }}>
          <figure className="scan-upload-preview">
            <img src={pendingEntry.preview} alt="Selected drone image" />
            <figcaption>
              <span>{pendingEntry.file.name}</span>
              <button type="button" className="scan-change-image" onClick={openFilePicker} disabled={busy}>Change image</button>
            </figcaption>
          </figure>
          <div className="scan-upload-location">
            <h2 ref={reviewRef} tabIndex={-1}>Check the location</h2>
            <p id="scan-location-help">
              {pendingEntry.exifFound
                ? (pendingEntry.locationEdited ? 'Location edited manually' : 'GPS from image')
                : 'This image has no GPS coordinates. Enter the location below, or leave both fields blank to use the default location (Kuala Lumpur).'}
            </p>
            <div className="scan-upload-coordinates">
              {coordinates.map(({ name, label, min, max }) => (
                <div className="scan-upload-field" key={name}>
                  <label htmlFor={`scan-upload-${name}`}>{label}</label>
                  <input id={`scan-upload-${name}`} name={name} type="number" step="any" min={min} max={max}
                    aria-describedby="scan-location-help"
                    required={name === 'lat' ? pendingEntry.lon !== '' : name === 'lon' && pendingEntry.lat !== ''}
                    value={pendingEntry[name] ?? ''} disabled={busy}
                    onChange={(event) => {
                      const value = event.target.value
                      setPendingEntry((entry) => ({
                        ...entry, [name]: value, locationEdited: entry.locationEdited || name !== 'altitude',
                      }))
                    }} />
                </div>
              ))}
            </div>
            {error ? <p className="scan-upload-error" role="alert">{error}</p> : null}
            <div className="scan-upload-actions">
              <button type="submit" className="button-dark scan-primary-action" disabled={busy}>
                {isLoading ? 'Analysing…' : 'Run Analysis'} <ArrowRight size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div className="scan-upload-start">
          <button type="button" className={`scan-upload-drop${dragActive ? ' is-dragging' : ''}`}
            aria-describedby="scan-upload-limits" disabled={busy} onClick={openFilePicker}
            onDragOver={(event) => { event.preventDefault(); if (!busy) setDragActive(true) }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragActive(false)
              if (!busy) processFiles(event.dataTransfer.files)
            }}>
            <ImagePlus size={32} strokeWidth={1.5} aria-hidden="true" />
            <strong>Choose a drone image</strong>
            <span>or drop it here</span>
          </button>
          <div className="scan-upload-help">
            <h2>Before you scan</h2>
            <p id="scan-upload-limits">Use one JPEG or PNG image under 10&nbsp;MB.</p>
            <p>You’ll confirm the location before running the scan.</p>
            <a className="scan-sample-link" href={sampleUrl}>
              <Download size={16} aria-hidden="true" /> Download a sample image
            </a>
          </div>
        </div>
      )}
      {fileError ? <p className="scan-upload-error" role="alert">{fileError}</p> : null}
      {!pendingEntry && error ? <p className="scan-upload-error" role="alert">{error}</p> : null}
      <p className="scan-upload-status" role="status">
        {extracting ? 'Reading image and checking GPS…' : isLoading ? 'Analysing the image and preparing results…' : ''}
      </p>
      {busy ? <progress className="scan-progress" aria-label={extracting ? 'Reading image' : 'Analysing image'} /> : null}
    </div>
  )
}
