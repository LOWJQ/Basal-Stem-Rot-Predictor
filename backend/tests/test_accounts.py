import unittest
from unittest.mock import patch

from flask import Flask

from routes.accounts import SupabaseAuthError, accounts_bp, origin_allowed


class AccountFlowTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.register_blueprint(accounts_bp, url_prefix='/api')
        self.client = self.app.test_client()
        self.origin = {'Origin': 'http://localhost:3000'}
        configured = patch('routes.accounts.auth_configured', return_value=True)
        configured.start()
        self.addCleanup(configured.stop)

    def test_confirmation_required_signup_starts_a_pkce_flow(self):
        with patch('routes.accounts.create_flow', return_value=('test-token', {'code_challenge': 'challenge'})) as flow, \
                patch('routes.accounts.call_auth', return_value={'user': {'id': 'test-id'}}) as provider:
            result = self.client.post('/api/account/register', headers=self.origin, json={
                'username': 'Field tester', 'email': 'Tester@example.com',
                'password': 'test-password', 'confirm_password': 'test-password',
            })
        self.assertEqual(result.status_code, 202)
        self.assertIn('HttpOnly', result.headers['Set-Cookie'])
        self.assertIn('SameSite=Lax', result.headers['Set-Cookie'])
        flow.assert_called_once_with('register')
        self.assertEqual(provider.call_args.kwargs['body']['email'], 'tester@example.com')
        self.assertEqual(provider.call_args.kwargs['body']['data'], {'username': 'Field tester'})

    def test_wrong_credentials_have_a_generic_response(self):
        with patch('routes.accounts.call_auth', side_effect=SupabaseAuthError(400, 'invalid_credentials')):
            result = self.client.post('/api/account/login', headers=self.origin,
                                      json={'email': 'tester@example.com', 'password': 'bad-password'})
        self.assertEqual(result.status_code, 401)
        self.assertEqual(result.json['error'], 'The email or password is incorrect.')
        self.assertNotIn('Set-Cookie', result.headers)

    def test_recovery_response_does_not_reveal_unknown_email(self):
        with patch('routes.accounts.create_flow', return_value=('test-token', {})), \
                patch('routes.accounts.call_auth') as provider:
            payload = {'email': 'tester@example.com'}
            existing = self.client.post('/api/account/recover', headers=self.origin, json=payload)
            provider.side_effect = SupabaseAuthError(404, 'user_not_found')
            unknown = self.client.post('/api/account/recover', headers=self.origin, json=payload)
        self.assertEqual(existing.json, unknown.json)
        self.assertEqual(existing.status_code, unknown.status_code)

    def test_exchange_without_flow_cookie_is_denied(self):
        with patch('routes.accounts.call_auth') as provider:
            result = self.client.post('/api/account/exchange', headers=self.origin, json={'code': 'abc'})
        self.assertEqual(result.status_code, 400)
        provider.assert_not_called()

    def test_deployed_origin_must_match_exactly(self):
        with patch.dict('os.environ', {'BSR_APP_ORIGIN': 'https://app.example.com'}):
            self.assertTrue(origin_allowed('https://app.example.com'))
            self.assertFalse(origin_allowed('https://app.example.com.example.net'))
            self.assertFalse(origin_allowed('http://localhost:3000'))
