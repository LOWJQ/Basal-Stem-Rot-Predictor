import os
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv


def configured():
    url = os.environ.get('BSR_DATABASE_URL')
    if not url:
        return False
    parsed = urlsplit(url)
    host = parsed.hostname or ''
    if host.endswith(('.supabase.com', '.supabase.co')):
        return bool(parsed.password or os.environ.get('BSR_DATABASE_PASSWORD'))
    return True


@contextmanager
def connect():
    import psycopg
    from psycopg.rows import dict_row

    options = {'connect_timeout': 5, 'row_factory': dict_row}
    password = os.environ.get('BSR_DATABASE_PASSWORD')
    if password:
        options['password'] = password
    with psycopg.connect(os.environ['BSR_DATABASE_URL'], **options) as conn:
        conn.execute('SET LOCAL search_path TO palmguard, pg_catalog')
        yield conn


def migrate():
    migration = Path(__file__).resolve().parents[1] / 'migrations' / '001_palmguard.sql'
    with connect() as conn:
        conn.execute('SELECT pg_advisory_xact_lock(637025404)')
        conn.execute(migration.read_text(encoding='utf-8'))


if __name__ == '__main__':
    load_dotenv(Path(__file__).resolve().parents[1] / '.env')
    if not configured():
        raise SystemExit('Set BSR_DATABASE_URL and any required BSR_DATABASE_PASSWORD before running the migration.')
    migrate()
    print('Basal Stem Rot Predictor PostgreSQL schema is ready.')
