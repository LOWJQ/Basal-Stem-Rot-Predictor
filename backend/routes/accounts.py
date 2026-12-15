import base64
import hashlib
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode
from uuid import UUID

import requests
from flask import Blueprint, g, jsonify, request

from services import postgres


accounts_bp = Blueprint('accounts', __name__)
SESSION = 'palmguard_session'
FLOW = 'palmguard_auth_flow'
RECOVERY = 'palmguard_recovery'
SESSION_TIME = timedelta(days=7)
FLOW_TIME = timedelta(hours=1)
RECOVERY_TIME = timedelta(minutes=10)
LOCAL_ORIGINS = frozenset(f'http://{host}:{port}' for host in ('localhost', '127.0.0.1') for port in (3000, 5000))


class SupabaseAuthError(Exception):
    def __init__(self, status, code=None):
        self.status = status
        self.code = code


def origin_allowed(origin):
    configured_origin = os.environ.get('BSR_APP_ORIGIN', '').rstrip('/')
    return origin == configured_origin if configured_origin else origin in LOCAL_ORIGINS


def auth_configured():
    return postgres.configured() and bool(os.environ.get('BSR_SUPABASE_URL') and os.environ.get('BSR_SUPABASE_PUBLISHABLE_KEY'))


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def cookie_hash(name):
    token = request.cookies.get(name, '')
    return token_hash(token) if 32 <= len(token) <= 128 else None


def cookie_options():
    origin = request.headers.get('Origin', '')
    return {'httponly': True, 'samesite': 'Lax', 'secure': request.is_secure or origin.startswith('https://')}


def call_auth(method, endpoint, *, body=None, access_token=None, params=None):
    url = os.environ['BSR_SUPABASE_URL'].rstrip('/') + '/auth/v1/' + endpoint
    headers = {'apikey': os.environ['BSR_SUPABASE_PUBLISHABLE_KEY']}
    if access_token:
        headers['Authorization'] = 'Bearer ' + access_token
    try:
        result = requests.request(method, url, headers=headers, json=body, params=params,
                                  timeout=(4, 8), allow_redirects=False)
        data = result.json() if result.content else {}
    except (requests.RequestException, ValueError) as error:
        raise SupabaseAuthError(503) from error
    if not result.ok or result.is_redirect or not isinstance(data, dict):
        raise SupabaseAuthError(result.status_code, data.get('error_code') if isinstance(data, dict) else None)
    return data


@accounts_bp.errorhandler(SupabaseAuthError)
def auth_service_error(error):
    if error.status == 429:
        return jsonify(error='Too many attempts. Wait a moment and try again.'), 429
    if error.code == 'email_address_not_authorized':
        return jsonify(error='Email delivery is limited on this prototype. Contact the project owner.'), 503
    return jsonify(error='The account service could not complete this request. Try again.'), 503


@accounts_bp.before_request
def check_configuration():
    if not auth_configured() and request.endpoint != 'accounts.session':
        return jsonify(error='Account service is being set up. Try again later.'), 503


def session_account():
    token = cookie_hash(SESSION)
    if not token or not auth_configured():
        return None
    with postgres.connect() as conn:
        return conn.execute('''
            SELECT a.id, a.email, a.username FROM sessions s
            JOIN accounts a ON a.id = s.account_id
            WHERE s.token_hash = %s AND s.expires_at > now()
        ''', (token,)).fetchone()


def require_account():
    account = session_account()
    if not account:
        return jsonify(error='Log in to continue.'), 401
    g.account_id = str(account['id'])


def request_owner():
    # Legacy device identity is only used by isolated fixtures and tooling
    # that register individual blueprints outside the production app factory.
    return g.get('account_id') or request.headers.get('X-Device-Id', 'unknown')


def identity(data):
    user = data.get('user') or {}
    try:
        account_id = UUID(user['id'])
        email = user['email'].strip().lower()
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        raise SupabaseAuthError(503) from error
    if not email or not user.get('email_confirmed_at'):
        raise SupabaseAuthError(503)
    metadata = user.get('user_metadata') or {}
    name = metadata.get('username') or metadata.get('full_name')
    name = str(name or email.partition('@')[0]).strip()
    name = ''.join(char for char in name if char.isprintable())[:40]
    return account_id, email, name or 'PalmGuard user'


def start_session(data):
    account_id, email, username = identity(data)
    token = secrets.token_urlsafe(32)
    expiry = datetime.now(timezone.utc) + SESSION_TIME
    with postgres.connect() as conn:
        account = conn.execute('''
            INSERT INTO accounts (id, email, username) VALUES (%s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email
            RETURNING id, email, username
        ''', (account_id, email, username)).fetchone()
        conn.execute('DELETE FROM sessions WHERE token_hash = %s', (cookie_hash(SESSION),))
        conn.execute('DELETE FROM sessions WHERE account_id = %s AND expires_at <= now()', (account_id,))
        conn.execute('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (%s, %s, %s)',
                     (token_hash(token), account_id, expiry))
    response = jsonify(account=account)
    response.set_cookie(SESSION, token, expires=expiry, **cookie_options())
    return response


def body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def normalized_email(email):
    if isinstance(email, str):
        email = email.strip().lower()
        if len(email) <= 254 and re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email):
            return email
    return ''


def login_fields(data):
    email = normalized_email(data.get('email'))
    password = data.get('password')
    return (email, password) if email and isinstance(password, str) and 0 < len(password) <= 256 else ('', '')


def create_flow(purpose):
    cookie = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
    with postgres.connect() as conn:
        conn.execute('DELETE FROM auth_flows WHERE token_hash = %s OR expires_at <= now()', (cookie_hash(FLOW),))
        conn.execute('INSERT INTO auth_flows (token_hash, verifier, purpose, expires_at) VALUES (%s, %s, %s, %s)',
                     (token_hash(cookie), verifier, purpose, datetime.now(timezone.utc) + FLOW_TIME))
    return cookie, {'code_challenge': challenge, 'code_challenge_method': 's256'}


def flow_response(response, cookie):
    response.set_cookie(FLOW, cookie, max_age=int(FLOW_TIME.total_seconds()), **cookie_options())
    return response


def redirect_url():
    return request.headers['Origin'] + '/'


@accounts_bp.get('/account/session')
def session():
    return jsonify(account=session_account())


@accounts_bp.post('/account/login')
def login():
    email, password = login_fields(body())
    if not email:
        return jsonify(error='Enter a valid email and your password.'), 400
    try:
        user = call_auth('POST', 'token', params={'grant_type': 'password'}, body={'email': email, 'password': password})
    except SupabaseAuthError as error:
        if error.code == 'email_not_confirmed':
            return jsonify(error='Check your email and confirm your account before logging in.'), 401
        if error.status in (400, 401) and error.code in ('invalid_credentials', 'invalid_grant', None):
            return jsonify(error='The email or password is incorrect.'), 401
        raise
    return start_session(user)


@accounts_bp.post('/account/register')
def register():
    data = body()
    email, password = login_fields(data)
    username = data.get('username')
    username = username.strip() if isinstance(username, str) else ''
    if not 2 <= len(username) <= 40 or not username.isprintable():
        return jsonify(error='Choose a username between 2 and 40 characters.'), 400
    if not email or not 8 <= len(password.encode('utf-8')) <= 72:
        return jsonify(error='Enter a valid email and a password between 8 and 72 UTF-8 bytes.'), 400
    if data.get('confirm_password') != password:
        return jsonify(error='The passwords do not match.'), 400
    cookie, challenge = create_flow('register')
    try:
        user = call_auth('POST', 'signup', params={'redirect_to': redirect_url()},
                         body={'email': email, 'password': password, 'data': {'username': username}, **challenge})
    except SupabaseAuthError as error:
        if error.code == 'weak_password':
            return jsonify(error='Choose a stronger password and try again.'), 400
        if error.code not in ('user_already_exists', 'email_exists'):
            raise
    else:
        if user.get('access_token'):
            return start_session(user)
    response = jsonify(message='Check your email for a confirmation link. Open it in this browser to finish creating your account.')
    response.status_code = 202
    return flow_response(response, cookie)


@accounts_bp.post('/account/recover')
def recover():
    email = normalized_email(body().get('email'))
    if not email:
        return jsonify(error='Enter a valid email address.'), 400
    cookie, challenge = create_flow('recovery')
    try:
        call_auth('POST', 'recover', params={'redirect_to': redirect_url()}, body={'email': email, **challenge})
    except SupabaseAuthError as error:
        if error.code not in ('user_not_found', 'email_address_not_authorized'):
            raise
    return flow_response(jsonify(message='If an account can receive a reset link, it will arrive by email. Open it in this browser.'), cookie)


@accounts_bp.post('/account/google')
def google():
    settings = call_auth('GET', 'settings')
    if not (settings.get('external') or {}).get('google'):
        return jsonify(error='Google sign-in is not configured. You can log in with email.'), 503
    cookie, challenge = create_flow('google')
    query = urlencode({'provider': 'google', 'redirect_to': redirect_url(), **challenge})
    url = os.environ['BSR_SUPABASE_URL'].rstrip('/') + '/auth/v1/authorize?' + query
    return flow_response(jsonify(url=url), cookie)


@accounts_bp.post('/account/exchange')
def exchange():
    code = body().get('code')
    cookie = cookie_hash(FLOW)
    if not isinstance(code, str) or not 1 <= len(code) <= 256 or not cookie:
        return jsonify(error='Open the email link in the browser that requested it, or request a new link.'), 400
    with postgres.connect() as conn:
        flow = conn.execute('''
            DELETE FROM auth_flows WHERE token_hash = %s AND expires_at > now()
            RETURNING verifier, purpose
        ''', (cookie,)).fetchone()
    if not flow:
        return jsonify(error='This link has expired. Go back and request a new link.'), 400
    try:
        data = call_auth('POST', 'token', params={'grant_type': 'pkce'},
                         body={'auth_code': code, 'code_verifier': flow['verifier']})
    except SupabaseAuthError as error:
        if error.status in (400, 401, 403):
            return jsonify(error='This sign-in link is no longer valid. Request a new one.'), 400
        raise
    if flow['purpose'] == 'recovery':
        account_id, _, _ = identity(data)
        access_token = data.get('access_token')
        if not isinstance(access_token, str) or not access_token:
            raise SupabaseAuthError(503)
        token = secrets.token_urlsafe(32)
        with postgres.connect() as conn:
            conn.execute('DELETE FROM recoveries WHERE account_id = %s OR expires_at <= now()', (account_id,))
            conn.execute('INSERT INTO recoveries VALUES (%s, %s, %s, %s)',
                         (token_hash(token), access_token, account_id, datetime.now(timezone.utc) + RECOVERY_TIME))
        response = jsonify(recovery=True)
        response.set_cookie(RECOVERY, token, max_age=int(RECOVERY_TIME.total_seconds()), **cookie_options())
    else:
        response = start_session(data)
    response.delete_cookie(FLOW, **cookie_options())
    return response


@accounts_bp.post('/account/reset')
def reset():
    data = body()
    password = data.get('password')
    if not isinstance(password, str) or not 8 <= len(password.encode('utf-8')) <= 72:
        return jsonify(error='Choose a password between 8 and 72 UTF-8 bytes.'), 400
    if data.get('confirm_password') != password:
        return jsonify(error='The passwords do not match.'), 400
    token = cookie_hash(RECOVERY)
    with postgres.connect() as conn:
        recovery = conn.execute('SELECT * FROM recoveries WHERE token_hash = %s AND expires_at > now() FOR UPDATE', (token,)).fetchone()
        if not recovery:
            return jsonify(error='Request a new password reset link.'), 401
        try:
            call_auth('PUT', 'user', body={'password': password}, access_token=recovery['access_token'])
        except SupabaseAuthError as error:
            if error.code in ('weak_password', 'same_password'):
                return jsonify(error='Choose a stronger password that differs from your current password.'), 400
            if error.status in (401, 403):
                return jsonify(error='Request a new password reset link.'), 401
            raise
        conn.execute('DELETE FROM sessions WHERE account_id = %s', (recovery['account_id'],))
        conn.execute('DELETE FROM recoveries WHERE token_hash = %s', (token,))
    response = jsonify(message='Password updated. You can now log in.')
    response.delete_cookie(RECOVERY, **cookie_options())
    response.delete_cookie(SESSION, **cookie_options())
    return response


@accounts_bp.post('/account/logout')
def logout():
    token = cookie_hash(SESSION)
    if token:
        with postgres.connect() as conn:
            conn.execute('DELETE FROM sessions WHERE token_hash = %s', (token,))
    response = jsonify(account=None)
    response.delete_cookie(SESSION, **cookie_options())
    return response
