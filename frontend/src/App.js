import { useEffect, useRef, useState } from 'react'
import AuthPage, { AuthLayout, dashboardUrl, loginUrl } from './pages/AuthPage'
import Home from './pages/Home'
import { accountRequest } from './services/accountApi'
import { PRODUCT_NAME } from './brand'

const views = new Set(['login', 'register', 'forgot', 'reset', 'analysis'])

export function getRoute(location) {
  const params = new URLSearchParams(location.search)
  const code = params.get('code')
  if (code || params.has('error') || params.has('error_code')) return { view: 'callback', code }
  const view = location.pathname.endsWith('/analysis.html') ? 'analysis' : params.get('view')
  if (views.has(view)) return { view, updated: params.get('updated') === '1' }
  return null
}

function AuthCallback({ code }) {
  const sent = useRef(false)
  const [error, setError] = useState(code ? '' : 'This sign-in or reset link could not be opened. Request a new link.')
  useEffect(() => {
    if (sent.current) return
    sent.current = true
    window.history.replaceState(null, '', '/?view=login')
    if (!code) return
    accountRequest('exchange', { code }).then(result => {
      window.location.replace(result.recovery ? '/?view=reset' : dashboardUrl)
    }).catch(failure => setError(failure.message))
  }, [code])

  return <AuthLayout title={error ? 'Link unavailable' : 'Checking your link'}>
    {error ? <><p className="auth-error" role="alert">{error}</p><a className="auth-back" href={loginUrl}>Back to log in</a></>
      : <p role="status">Please wait…</p>}
  </AuthLayout>
}

function Workspace() {
  const [account, setAccount] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const expired = () => window.location.replace(loginUrl)
    window.addEventListener('palmguard:session-expired', expired)
    accountRequest('session').then(result => {
      if (!active) return
      if (result.account) setAccount(result.account)
      else expired()
    }).catch(failure => { if (active) setError(failure.message) })
    return () => {
      active = false
      window.removeEventListener('palmguard:session-expired', expired)
    }
  }, [])

  async function signOut() {
    await accountRequest('logout', {})
    window.location.replace(loginUrl)
  }

  if (account) return <Home account={account} onSignOut={signOut} />
  return <AuthLayout title={error ? 'Account unavailable' : `Opening ${PRODUCT_NAME}`}>
    {error ? <><p className="auth-error" role="alert">{error}</p><a className="auth-back" href={loginUrl}>Back to log in</a></>
      : <p role="status">Checking your sign-in…</p>}
  </AuthLayout>
}

export default function App({ route }) {
  if (route.view === 'callback') return <AuthCallback code={route.code} />
  if (route.view === 'analysis') return <Workspace />
  return <AuthPage view={route.view} notice={route.updated ? 'Password updated. Log in with your new password.' : undefined} />
}
