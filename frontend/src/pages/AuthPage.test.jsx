import { act } from 'react'
import { createRoot } from 'react-dom/client'
import AuthPage from './AuthPage'
import { getRoute } from '../App'
import { accountRequest } from '../services/accountApi'

jest.mock('../services/accountApi', () => ({ accountRequest: jest.fn() }))

let container
let root

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true
  jest.clearAllMocks()
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

test('keeps the landing page as the default and recognizes sign-in and callback URLs', () => {
  expect(getRoute(new URL('http://localhost:3000/'))).toBeNull()
  expect(getRoute(new URL('http://localhost:3000/?view=login')).view).toBe('login')
  expect(getRoute(new URL('http://localhost:3000/?code=fixture'))).toEqual({ view: 'callback', code: 'fixture' })
})

test('logs in with an email field, supports password visibility, and links to recovery', async () => {
  await act(async () => { root.render(<AuthPage view="login" />) })
  const password = container.querySelector('#auth-password')
  expect(password.type).toBe('password')
  await act(async () => { container.querySelector('[aria-label="Show password"]').click() })
  expect(password.type).toBe('text')
  expect(container.querySelector('a[href="/?view=forgot"]').textContent).toBe('Forgot password?')
})

test('registration confirms the password before asking Supabase to create the account', async () => {
  await act(async () => { root.render(<AuthPage view="register" />) })
  container.querySelector('#auth-username').value = 'Field tester'
  container.querySelector('#auth-email').value = 'tester@example.com'
  container.querySelector('#auth-password').value = 'test-password'
  container.querySelector('#auth-confirm_password').value = 'test-password2'
  const form = container.querySelector('form')
  await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  expect(accountRequest).not.toHaveBeenCalled()
  expect(container.querySelector('[role="alert"]').textContent).toBe('The passwords do not match.')

  container.querySelector('#auth-confirm_password').value = 'test-password'
  accountRequest.mockResolvedValue({ message: 'Check your email.' })
  await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  expect(accountRequest).toHaveBeenCalledWith('register', {
    username: 'Field tester', email: 'tester@example.com', password: 'test-password', confirm_password: 'test-password',
  })
  expect(container.querySelector('[role="status"]').textContent).toBe('Check your email.')
})
