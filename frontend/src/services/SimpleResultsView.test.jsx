import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { Simulate } from 'react-dom/test-utils'
import SimpleResultsView from './SimpleResultsView'
import { fetchHistoryProjection } from './api'

jest.mock('./api', () => ({
  ...jest.requireActual('./api'),
  fetchHistoryProjection: jest.fn(),
  fetchHistorySimulationFrames: jest.fn(),
  fetchHistoryReport: jest.fn(),
}))

describe('risk map descriptions', () => {
  let root
  let container
  const cells = [
    { x: 0, y: 0, risk: 'medium', detected_infected_trees: 2, infection_nearby: true, lat: 3.3, lon: 101.8,
      factors: { temperature: 28, humidity: 85, soil_moisture: 0.5 } },
    { x: 1, y: 0, risk: 'low', detected_infected_trees: 0, infection_nearby: false, lat: 3.4, lon: 101.9,
      factors: { temperature: 24, humidity: 60, soil_moisture: 0.2 } },
  ]
  const result = { history_id: 1, output_image: 'sample.png', image_size: { width: 1000, height: 1000 },
    infected_points: [], heatmap: cells, environment_summary: { avg_temperature: 28, avg_humidity: 85, avg_soil_moisture: 0.5 } }
  const click = async (node) => { await act(async () => { node.click() }) }

  beforeEach(async () => {
    global.IS_REACT_ACT_ENVIRONMENT = true
    window.matchMedia = jest.fn(() => ({ matches: false }))
    Element.prototype.scrollIntoView = jest.fn()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(<SimpleResultsView result={result} />) })
  })

  afterEach(async () => {
    await act(async () => { root.unmount() })
    container.remove()
  })

  test('links to both report downloads for the current saved scan with a report', async () => {
    expect(container.querySelector('.report-preview-actions')).toBeNull()
    await act(async () => {
      root.render(<SimpleResultsView result={{ ...result, history_id: 42, report: { summary: {} } }} />)
    })
    const links = [...container.querySelectorAll('.report-preview-actions a')]
    expect(links.map((link) => [link.getAttribute('aria-label'), new URL(link.href).pathname])).toEqual([
      ['Download PDF', '/api/history/42/report/pdf'],
      ['Download Excel', '/api/history/42/report/excel'],
    ])
  })

  test('opens supporting details immediately and updates them when another cell is selected', async () => {
    const cell = container.querySelector('[aria-label="Select area row 1, column 1"]')
    await click(cell)
    const details = container.querySelector('.risk-cell-details')
    expect(container.querySelector('.risk-map-image').contains(details)).toBe(false)
    expect(cell.getAttribute('aria-pressed')).toBe('true')
    expect(details.textContent).toContain('Medium priority')
    expect(details.querySelectorAll('button')).toHaveLength(1)
    expect(details.textContent).toContain('Why this area was assigned')
    expect(details.textContent).toContain('Preventive Actions')
    expect(details.textContent).toContain('Latitude: 3.3')
    container.querySelector('.risk-cell-details-content').scrollTop = 100
    await click(container.querySelector('[aria-label="Select area row 1, column 2"]'))
    expect(container.querySelector('.risk-cell-details-content').scrollTop).toBe(0)
    expect(details.textContent).toContain('Low priority')
    expect(details.textContent).toContain('Latitude: 3.4')
    expect(details.textContent).toContain('Monitoring Actions')
    await click(container.querySelector('[aria-label="Close risk details"]'))
    expect(details.textContent).toContain('Select an area on the map')
  })

  test('uses the same photo and grid at week zero, then shows the saved-area projection for the selected week', async () => {
    fetchHistoryProjection.mockResolvedValue({ priority_frames: [cells, [{ ...cells[0], risk: 'high' }, cells[1]]] })
    await act(async () => { root.render(<SimpleResultsView result={{ ...result, heatmap_grid: [cells] }} />) })
    const current = container.querySelector('.priority-map-section')
    const projection = container.querySelector('.scan-projection')
    expect(projection.querySelector('img').getAttribute('src')).toBe(current.querySelector('img').getAttribute('src'))
    expect(projection.querySelector('.heatmap-grid-overlay').style.gridTemplateColumns).toBe(current.querySelector('.heatmap-grid-overlay').style.gridTemplateColumns)
    const slider = projection.querySelector('input[type="range"]')
    expect(slider.max).toBe('1')
    slider.value = '1'
    await act(async () => { Simulate.change(slider) })
    expect(slider.getAttribute('aria-valuetext')).toBe('Week 1')
    expect(current.querySelector('.heatmap-grid-cell').dataset.priority).toBe('medium')
    expect(projection.querySelector('.heatmap-grid-cell').dataset.priority).toBe('high')
    expect(projection.querySelector('img').getAttribute('src')).toBe(current.querySelector('img').getAttribute('src'))
  })

  test('places cells from their saved coordinates and falls back to the annotated map', async () => {
    const map = container.querySelector('.risk-map-image')
    const grid = map.querySelector('.heatmap-grid-overlay')
    const secondCell = grid.querySelector('[aria-label="Select area row 1, column 2"]')
    expect(grid.style.gridTemplateColumns).toBe('minmax(0, 500fr) minmax(0, 500fr)')
    expect(secondCell.style.gridColumn).toBe('2')
    expect(secondCell.dataset.priority).toBe('low')
    const photograph = map.querySelector('img')
    expect(photograph.getAttribute('src')).toBe('/api/history/1/image/source')
    await act(async () => { photograph.dispatchEvent(new Event('error')) })
    expect(photograph.getAttribute('src')).toBe('sample.png')
  })

  test('brings the description into view on smaller screens and clears it for a different scan', async () => {
    window.matchMedia.mockReturnValue({ matches: true })
    await click(container.querySelector('[aria-label="Select area row 1, column 1"]'))
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
    await act(async () => { root.render(<SimpleResultsView result={{ ...result, history_id: 2 }} />) })
    expect(container.querySelector('.risk-cell-details').textContent).toContain('Select an area on the map')
    expect(container.querySelector('[aria-pressed="true"]')).toBeNull()
  })
})
