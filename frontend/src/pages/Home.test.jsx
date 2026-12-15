import { act, Simulate } from 'react-dom/test-utils'
import { createRoot } from 'react-dom/client'
import Home from './Home'
import { createLand, fetchHistory, fetchHistoryScan, fetchLands, fetchLandScans, predictScan, renameLand } from '../services/api'

jest.mock('../services/api', () => ({
  createLand: jest.fn(),
  fetchHistory: jest.fn(),
  fetchHistoryScan: jest.fn(),
  fetchLands: jest.fn(),
  fetchLandScans: jest.fn(),
  predictScan: jest.fn(),
  renameLand: jest.fn(),
}))
jest.mock('../services/UploadSection', () => ({ onAnalyze }) => (
  <button onClick={() => onAnalyze({
    file: new File(['image'], 'scan.jpg', { type: 'image/jpeg' }),
    lat: '3.3', lon: '101.8', altitude: '50',
  })}>Run Analysis</button>
))
jest.mock('../services/AgentStream', () => ({ onComplete }) => <button onClick={onComplete}>Open Results</button>)
jest.mock('../services/SimpleResultsView', () => ({ scanActions, scanContext, comparison }) => (
  <div>Scan results{scanActions}{scanContext}{comparison}</div>
))
jest.mock('../services/AgentChat', () => ({ prevScan }) => <div>Previous scan: {prevScan?.id ?? 'none'}</div>)

describe('land entry workflows', () => {
  let container
  let root
  const land = { id: 7, name: 'North Block', scan_count: 0 }
  const button = (text) => [...container.querySelectorAll('button')].find((node) => node.textContent.trim() === text)
  const click = async (node) => { await act(async () => { node.click() }) }

  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () {
      this.open = false
      this.dispatchEvent(new Event('close'))
    }
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    global.IS_REACT_ACT_ENVIRONMENT = true
    fetchHistory.mockResolvedValue({ scans: [] })
    fetchLands.mockResolvedValue({ lands: [] })
    fetchLandScans.mockResolvedValue({ scans: [] })
    createLand.mockResolvedValue({ land })
    predictScan.mockResolvedValue({ data: { history_id: 11, land_id: 7 } })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(<Home />) })
  })

  afterEach(async () => {
    await act(async () => { root.unmount() })
    container.remove()
  })

  test('shows both choices on an empty home and returns from upload', async () => {
    expect(button('Upload Image')).toBeDefined()
    expect(button('Create Land')).toBeDefined()
    await click(button('Upload Image'))
    expect(container.textContent).toContain('A new land will be created after')
    await click(button('Back to Home'))
    expect(button('Upload Image')).toBeDefined()
    expect(button('Create Land')).toBeDefined()
  })

  test('creates a named land first and attaches a later image to it', async () => {
    await click(button('Create Land'))
    const input = container.querySelector('#create-land-name')
    await act(async () => { Simulate.change(input, { target: { value: 'North Block' } }) })
    await act(async () => { Simulate.submit(container.querySelector('form')) })
    expect(createLand).toHaveBeenCalledWith('North Block')
    expect(container.querySelector('h1').textContent.trim()).toBe('North Block')
    expect(container.textContent).toContain('No scans yet.')
    await click(button('Upload Image'))
    expect(container.textContent).toContain('This scan will be saved under North Block.')
    await click(button('Run Analysis'))
    const formData = predictScan.mock.calls[0][0]
    expect(formData.get('land_id')).toBe('7')
    expect(formData.get('lat')).toBe('3.3')
    await click(button('Open Results'))
    expect(container.textContent).toContain('Scan results')
  })

  test('homepage upload uses automatic land creation', async () => {
    fetchLands.mockClear()
    fetchLands.mockResolvedValue({ lands: [{ id: 7, name: null, scan_count: 1 }] })
    await click(button('Upload Image'))
    await click(button('Run Analysis'))
    expect(predictScan.mock.calls[0][0].has('land_id')).toBe(false)
    expect(createLand).not.toHaveBeenCalled()
    expect(fetchLands).toHaveBeenCalledTimes(1)
    await click(button('View results now'))
    expect(container.textContent).toContain('Scan results')
    expect(container.textContent).toContain('Name your new land')
  })

  test('existing lands still show both choices and retain the upload target after going back', async () => {
    fetchLands.mockResolvedValue({ lands: [land] })
    await act(async () => { root.unmount(); root = createRoot(container); root.render(<Home />) })
    expect(button('Upload Image')).toBeDefined()
    expect(button('Create Land')).toBeDefined()
    await click(container.querySelector('.land-overview-open'))
    await click(button('Upload Image'))
    await click(button('Back to Land'))
    expect(container.textContent).toContain('North Block')
    await click(button('Upload Image'))
    await click(button('Run Analysis'))
    expect(predictScan.mock.calls[0][0].get('land_id')).toBe('7')
  })

  test('opens land history and goes straight to a recent scan from another land', async () => {
    const east = { id: 8, name: 'East Block', scan_count: 1 }
    const scan = { id: 12, land_id: east.id, timestamp: '2026-12-15T04:42:00', payload: {} }
    fetchLands.mockResolvedValue({ lands: [land, east] })
    fetchHistory.mockResolvedValue({ scans: [scan] })
    fetchHistoryScan.mockResolvedValue({ scan })
    await act(async () => { root.unmount(); root = createRoot(container); root.render(<Home />) })
    await click(button('My Lands'))
    expect(container.querySelector('#sidebar-land-list').hidden).toBe(true)
    await click(button('My Lands'))
    await click(container.querySelector('#sidebar-land-list button'))
    expect(container.querySelector('h1').textContent).toContain(land.name)
    expect(fetchLandScans).toHaveBeenLastCalledWith(land.id)
    const recent = container.querySelector('.sidebar-recent')
    expect(recent.textContent).toContain('12:42 PM MYT')
    await click(recent)
    expect(fetchHistoryScan).toHaveBeenCalledWith(scan.id)
    expect(fetchLandScans).toHaveBeenLastCalledWith(east.id)
    expect(recent.getAttribute('aria-current')).toBe('page')
    await click(button('Back to Land'))
    expect(container.querySelector('h1').textContent).toContain(east.name)
  })

  test('failed land creation keeps the form open with an error', async () => {
    createLand.mockRejectedValue(new Error('Could not create land'))
    await click(button('Create Land'))
    await act(async () => { Simulate.change(container.querySelector('input'), { target: { value: 'North Block' } }) })
    await act(async () => { Simulate.submit(container.querySelector('form')) })
    expect(container.querySelector('form')).not.toBeNull()
    expect(container.querySelector('[role="alert"]').textContent).toBe('Could not create land')
    expect(button('Create Land').disabled).toBe(false)
  })

  test('renames through a dialog without changing the card layout and returns focus', async () => {
    fetchLands.mockResolvedValue({ lands: [land] })
    renameLand.mockResolvedValue({ success: true })
    await act(async () => { root.unmount(); root = createRoot(container); root.render(<Home />) })
    const options = container.querySelector('.land-card-menu-btn')
    await click(options)
    await click(button('Rename'))
    const dialog = container.querySelector('dialog')
    const input = dialog.querySelector('input')
    expect(dialog.open).toBe(true)
    expect(document.activeElement).toBe(input)
    expect(input.value).toBe('North Block')
    expect(container.querySelector('.land-overview-row input')).toBeNull()
    await act(async () => { Simulate.change(input, { target: { value: '   ' } }) })
    expect(button('Save changes').disabled).toBe(true)
    await act(async () => { Simulate.change(input, { target: { value: '  South Block  ' } }) })
    await act(async () => { Simulate.submit(dialog.querySelector('form')) })
    expect(renameLand).toHaveBeenCalledWith(7, 'South Block')
    expect(container.querySelector('dialog')).toBeNull()
    expect(container.querySelector('.land-card-title').textContent.trim()).toBe('South Block')
    expect(document.activeElement).toBe(options)
  })

  test('rename failure keeps the typed name for retry and Escape cancels without changing the land', async () => {
    fetchLands.mockResolvedValue({ lands: [land] })
    renameLand.mockRejectedValue(new Error('Failed to rename land'))
    await act(async () => { root.unmount(); root = createRoot(container); root.render(<Home />) })
    await click(container.querySelector('.land-card-menu-btn'))
    await click(button('Rename'))
    const dialog = container.querySelector('dialog')
    await act(async () => { Simulate.change(dialog.querySelector('input'), { target: { value: 'South Block' } }) })
    await click(button('Save changes'))
    expect(dialog.open).toBe(true)
    expect(dialog.querySelector('[role="alert"]').textContent).toContain('Please try again')
    expect(dialog.querySelector('input').value).toBe('South Block')
    expect(button('Save changes').disabled).toBe(false)
    await act(async () => { dialog.dispatchEvent(new Event('cancel', { cancelable: true })) })
    expect(container.querySelector('dialog')).toBeNull()
    expect(container.querySelector('.land-card-title').textContent.trim()).toBe('North Block')
    expect(renameLand).toHaveBeenCalledTimes(1)
  })

  test('disables rename controls while saving and prevents repeated requests', async () => {
    fetchLands.mockResolvedValue({ lands: [land] })
    let finishSave
    renameLand.mockImplementation(() => new Promise((resolve) => { finishSave = resolve }))
    await act(async () => { root.unmount(); root = createRoot(container); root.render(<Home />) })
    await click(container.querySelector('.land-card-menu-btn'))
    await click(button('Rename'))
    const dialog = container.querySelector('dialog')
    await act(async () => { Simulate.submit(dialog.querySelector('form')) })
    expect(button('Saving…').disabled).toBe(true)
    expect(button('Cancel').disabled).toBe(true)
    expect(dialog.querySelector('input').disabled).toBe(true)
    await act(async () => {
      Simulate.submit(dialog.querySelector('form'))
      dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect(dialog.open).toBe(true)
    expect(renameLand).toHaveBeenCalledTimes(1)
    await act(async () => { finishSave({ success: true }) })
    expect(container.querySelector('dialog')).toBeNull()
  })

  test('compares earlier scans from the same area within the land', async () => {
    const scans = [
      { id: 1, title: 'Earlier here', lat: 3.1, lon: 101.6, avg_risk_score: 0.1 },
      { id: 2, title: 'Different area', lat: 3.3, lon: 101.8, avg_risk_score: 0.9 },
      { id: 3, title: 'Latest here', lat: 3.1, lon: 101.6, avg_risk_score: 0.3 },
    ]
    fetchLands.mockResolvedValue({ lands: [{ ...land, scan_count: 3 }] })
    fetchLandScans.mockResolvedValue({ scans })
    fetchHistoryScan.mockResolvedValue({ scan: { ...scans[2], land_id: 7, payload: {} } })
    await act(async () => { root.unmount(); root = createRoot(container); root.render(<Home />) })
    await click(container.querySelector('.land-overview-open'))
    await click([...container.querySelectorAll('.land-scan-card')].find((node) => node.textContent.includes('Latest here')))
    expect(container.textContent).toContain('10.0%')
    expect(container.textContent).toContain('30.0%')
    expect(container.textContent).not.toContain('90.0%')
    await click(button('Ask about this result'))
    expect(container.textContent).toContain('Previous scan: 1')
  })

  test('shows results first and opens chat only when requested, preserving it when closed', async () => {
    await click(button('Upload Image'))
    await click(button('Run Analysis'))
    await click(button('Open Results'))
    const launcher = button('Ask about this result')
    const dialog = container.querySelector('dialog')
    expect(dialog.open).toBe(false)
    expect(container.textContent).toContain('Scan results')
    expect(container.textContent).not.toContain('Previous scan:')
    await click(launcher)
    expect(dialog.open).toBe(true)
    expect(launcher.getAttribute('aria-expanded')).toBe('true')
    const chat = dialog.querySelector('.result-chat-panel > div:last-child')
    await click(container.querySelector('[aria-label="Close chat"]'))
    expect(dialog.open).toBe(false)
    expect(document.activeElement).toBe(launcher)
    await click(launcher)
    expect(dialog.querySelector('.result-chat-panel > div:last-child')).toBe(chat)
    await act(async () => { dialog.close() })
    expect(launcher.getAttribute('aria-expanded')).toBe('false')
    await click(button('Home'))
    expect(container.querySelector('dialog')).toBeNull()
  })
})
