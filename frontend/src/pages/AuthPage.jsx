import { useState } from 'react'
import { ArrowLeft, Eye, EyeOff, Leaf, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { accountRequest } from '../services/accountApi'
import { PRODUCT_NAME } from '../brand'
import './AuthPage.css'

export const loginUrl = '/?view=login'
export const dashboardUrl = '/?view=analysis'

const copy = {
  login: { title: 'Log in', button: 'Log in' },
  register: { title: 'Create account', button: 'Create account' },
  forgot: { title: 'Forgot password?', button: 'Send reset link', description: 'Enter your email and we’ll send you a link to reset your password.' },
  reset: { title: 'Reset password', button: 'Save password', description: 'Choose a new password for your account.' },
}

export function AuthLayout({ title, status, children }) {
  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-photo" aria-hidden="true" style={{ backgroundImage: 'url(/Palm_Oil_Background_IMG.jpg)' }} />
        <section className="auth-content" aria-labelledby="auth-heading">
          <a className="auth-brand" href="/" aria-label={`${PRODUCT_NAME} home`}>
            <Leaf size={24} fill="currentColor" aria-hidden="true" />
            <span>{PRODUCT_NAME}</span>
          </a>
          <h1 id="auth-heading">{title}</h1>
          {status && <p className="auth-notice" role="status">{status}</p>}
          {children}
        </section>
      </div>
    </main>
  )
}

function GoogleIcon() {
  return (
    <svg width="21" height="21" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.7-.4-4H24v7.6h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.8 6-14.8Z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5a12.3 12.3 0 0 1-18.2-6.4H5.9V33A20 20 0 0 0 24 44Z" />
      <path fill="#FBBC05" d="M12.7 27.8A12 12 0 0 1 12 24c0-1.3.2-2.6.6-3.8V15H5.9a20 20 0 0 0 0 18l6.8-5.2Z" />
      <path fill="#EA4335" d="M24 12a11 11 0 0 1 7.7 3l5.8-5.8A19.3 19.3 0 0 0 24 4 20 20 0 0 0 5.9 15l6.8 5.2A12 12 0 0 1 24 12Z" />
    </svg>
  )
}

function Field({ name, label, icon: Icon, type = 'text', ...attributes }) {
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  return (
    <div className="auth-field">
      <label htmlFor={`auth-${name}`}>{label}</label>
      <div className="auth-input">
        <Icon size={18} aria-hidden="true" />
        <input id={`auth-${name}`} name={name} type={visible ? 'text' : type} required {...attributes} />
        {password && <button className="auth-password-visibility" type="button"
          aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          aria-controls={`auth-${name}`} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </button>}
      </div>
    </div>
  )
}

export default function AuthPage({ view, notice }) {
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')
  const { title, button, description } = copy[view]
  const social = view === 'login' || view === 'register'
  const newPassword = view === 'register' || view === 'reset'

  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setError('')
    setMessage('')
    if (newPassword && data.password !== data.confirm_password) {
      setError('The passwords do not match.')
      event.currentTarget.elements.confirm_password.focus()
      return
    }
    setBusy('form')
    try {
      const result = await accountRequest(view === 'forgot' ? 'recover' : view, data)
      if (result.account) window.location.replace(dashboardUrl)
      else if (view === 'reset') window.location.replace(`${loginUrl}&updated=1`)
      else setMessage(result.message)
    } catch (failure) {
      setError(failure.message || 'Try again in a moment.')
    } finally {
      setBusy('')
    }
  }

  async function continueWithGoogle() {
    setError('')
    setMessage('')
    setBusy('google')
    try {
      const { url } = await accountRequest('google', {})
      window.location.assign(url)
    } catch (failure) {
      setError(failure.message || 'Google sign-in could not start. Try again.')
    } finally {
      setBusy('')
    }
  }

  return (
    <AuthLayout title={title} status={notice}>
      {description && <p className="auth-description">{description}</p>}
      {social && <>
        <button className="auth-google" type="button" onClick={continueWithGoogle} disabled={Boolean(busy)}>
          <GoogleIcon />{busy === 'google' ? 'Connecting…' : 'Continue with Google'}
        </button>
        <div className="auth-divider" aria-hidden="true">or</div>
      </>}
      <form className="auth-form" onSubmit={submit} aria-busy={Boolean(busy)}>
        {view === 'register' && <Field name="username" label="Username" icon={UserRound}
          placeholder="Choose a username" autoComplete="username" minLength={2} maxLength={40} />}
        {view !== 'reset' && <Field name="email" label="Email" icon={Mail} type="email"
          placeholder="Enter your email" autoComplete={view === 'login' ? 'username' : 'email'} maxLength={254} />}
        {view !== 'forgot' && <Field name="password" label={view === 'reset' ? 'New password' : 'Password'}
          icon={LockKeyhole} type="password" placeholder={newPassword ? 'Create a password' : 'Enter your password'}
          autoComplete={newPassword ? 'new-password' : 'current-password'} minLength={newPassword ? 8 : undefined} maxLength={256} />}
        {newPassword && <Field name="confirm_password" label="Confirm password" icon={LockKeyhole}
          type="password" placeholder="Confirm your password" autoComplete="new-password" maxLength={256} />}
        {view === 'login' && <a className="auth-forgot" href="/?view=forgot">Forgot password?</a>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="auth-notice" role="status">{message}</p>}
        <button className="auth-primary" type="submit" disabled={Boolean(busy)}>{busy === 'form' ? 'Please wait…' : button}</button>
      </form>
      {view === 'login' && <p className="auth-alternate">Don’t have an account? <a href="/?view=register">Sign up</a></p>}
      {view === 'register' && <p className="auth-alternate">Already have an account? <a href={loginUrl}>Log in</a></p>}
      {!social && <a className="auth-back" href={loginUrl}><ArrowLeft size={16} aria-hidden="true" />Back to log in</a>}
    </AuthLayout>
  )
}
