import React from 'react'
import ReactDOM from 'react-dom/client'
import App, { getRoute } from './App'
import './App.css'

const route = getRoute(window.location)

document.documentElement.dataset.view = route ? 'analysis' : 'landing'

if (route) {
  const root = ReactDOM.createRoot(document.getElementById('root'))

  root.render(
    <React.StrictMode>
      <App route={route} />
    </React.StrictMode>
  )
}
