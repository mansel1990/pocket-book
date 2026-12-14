"""POST /api/import — Axio CSV, PDF, or a walnut_reports link.

Also the command line used by tests:
  python api/import.py parse <file>
  python api/import.py selftest
"""

from __future__ import annotations

import json
import os
import sys
import traceback
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from axio_parse import expense_total, parse_path  # noqa: E402
from pocket_rules import classify_row  # noqa: E402

ALLOWED_PREFIX = 'https://storage.googleapis.com/walnut_reports/'


def _json(handler: BaseHTTPRequestHandler, status: int, body: dict) -> None:
    raw = json.dumps(body).encode()
    handler.send_response(status)
    handler.send_header('Content-Type', 'application/json; charset=utf-8')
    handler.send_header('Content-Length', str(len(raw)))
    handler.end_headers()
    handler.wfile.write(raw)


def _b64(part: str) -> bytes:
    import base64
    import binascii

    try:
        return base64.urlsafe_b64decode(part + '=' * (-len(part) % 4))
    except (binascii.Error, ValueError) as error:
        raise PermissionError('invalid or expired token') from error


def _verify_jwt(token: str) -> dict:
    import hashlib
    import hmac
    import time

    secret = os.environ.get('JWT_SECRET')
    if not secret:
        raise RuntimeError('JWT_SECRET is required')
    try:
        header_b, payload_b, sig_b = token.split('.')
    except ValueError as error:
        raise PermissionError('invalid or expired token') from error
    try:
        header = json.loads(_b64(header_b))
        data = json.loads(_b64(payload_b))
        signature = _b64(sig_b)
    except (PermissionError, json.JSONDecodeError, UnicodeError) as error:
        raise PermissionError('invalid or expired token') from error
    if not isinstance(header, dict) or header.get('alg') != 'HS256':
        raise PermissionError('invalid or expired token')
    if not isinstance(data, dict) or 'exp' not in data or not data.get('sub'):
        raise PermissionError('invalid or expired token')
    expected = hmac.new(secret.encode(), f'{header_b}.{payload_b}'.encode(), hashlib.sha256).digest()
    if not hmac.compare_digest(expected, signature):
        raise PermissionError('invalid or expired token')
    try:
        expires = float(data['exp'])
    except (TypeError, ValueError) as error:
        raise PermissionError('invalid or expired token') from error
    if expires < time.time():
        raise PermissionError('invalid or expired token')
    return {'id': data['sub'], 'username': data.get('username') or ''}


def _load_env() -> None:
    env = Path(__file__).resolve().parents[1] / '.env'
    if not env.exists():
        return
    for line in env.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        os.environ.setdefault(key.strip(), value.strip())


def _connect():
    import psycopg

    _load_env()
    url = os.environ.get('DATABASE_URL')
    if not url:
        raise RuntimeError('DATABASE_URL is required')
    conn = psycopg.connect(url)
    conn.execute('set search_path to pocketbook')
    return conn


def _download(url: str) -> tuple[str, bytes]:
    if not url.startswith(ALLOWED_PREFIX):
        raise ValueError('Axio links must start with https://storage.googleapis.com/walnut_reports/')

    class Stay(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001
            if not str(newurl).startswith(ALLOWED_PREFIX):
                raise ValueError('That Axio link redirected away from walnut_reports')
            return super().redirect_request(req, fp, code, msg, headers, newurl)

    opener = urllib.request.build_opener(Stay)
    request = urllib.request.Request(url, headers={'User-Agent': 'Pocketbook'})
    with opener.open(request, timeout=30) as response:
        data = response.read(20 * 1024 * 1024 + 1)
    if len(data) > 20 * 1024 * 1024:
        raise ValueError('That export is larger than 20 MB')
    name = url.split('?', 1)[0].rstrip('/').split('/')[-1] or 'axio-export'
    return name, data


def _file_from_request(handler: BaseHTTPRequestHandler) -> tuple[str, bytes, str]:
    """Return file name, bytes, and origin: 'url' for an Axio link, 'file' for an upload."""
    length = int(handler.headers.get('Content-Length') or '0')
    body = handler.rfile.read(length) if length else b''
    content_type = handler.headers.get('Content-Type') or ''
    if 'application/json' in content_type or (body[:1] == b'{' and b'multipart' not in content_type.encode()):
        try:
            payload = json.loads(body.decode() or '{}')
        except json.JSONDecodeError as error:
            raise ValueError('request body is not JSON') from error
        url = payload.get('url') if isinstance(payload, dict) else None
        if not isinstance(url, str) or not url:
            raise ValueError('Send an Axio link or a CSV/PDF file')
        name, data = _download(url)
        return name, data, 'url'
    if 'multipart/form-data' not in content_type:
        raise ValueError('Send an Axio link or a CSV/PDF file')
    boundary = content_type.split('boundary=', 1)[1].split(';')[0].strip().strip('"')
    for part in body.split(('--' + boundary).encode()):
        if b'filename="' not in part:
            continue
        head, _, data = part.partition(b'\r\n\r\n')
        if data.endswith(b'\r\n'):
            data = data[:-2]
        header = head.decode('utf-8', 'replace')
        name = header.split('filename="', 1)[1].split('"', 1)[0] or 'axio-export'
        return name, data, 'file'
    raise ValueError('No file in the upload')


def import_source(origin: str, parsed: str) -> str:
    return 'url' if origin == 'url' else parsed


def _rows_from_bytes(name: str, data: bytes) -> tuple[str, list[dict]]:
    import tempfile

    suffix = '.pdf' if data[:4] == b'%PDF' or name.lower().endswith('.pdf') else '.csv'
    source = 'pdf' if suffix == '.pdf' else 'csv'
    handle = tempfile.NamedTemporaryFile(suffix=suffix, delete=False)
    handle.write(data)
    handle.close()
    try:
        return source, parse_path(handle.name)
    finally:
        os.unlink(handle.name)


def _deployment_origin(handler: BaseHTTPRequestHandler) -> str | None:
    """Prefer https://$VERCEL_URL; fall back to the request Host."""
    vercel = (os.environ.get('VERCEL_URL') or '').strip()
    if vercel:
        if vercel.startswith('http://') or vercel.startswith('https://'):
            return vercel.rstrip('/')
        return f'https://{vercel}'.rstrip('/')
    host = (handler.headers.get('Host') or '').strip()
    if host:
        return f'https://{host}'.rstrip('/')
    return None


def _refresh_regulars(token: str, origin: str | None) -> bool:
    """POST /api/regulars/recompute on this deployment. Failures are soft."""
    if not origin:
        return False
    req = urllib.request.Request(
        f'{origin}/api/regulars/recompute',
        data=b'',
        method='POST',
        headers={
            'Authorization': f'Bearer {token}',
            'Content-Type': 'application/json',
            'Content-Length': '0',
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return 200 <= getattr(resp, 'status', 200) < 300
    except Exception:
        return False


def handle_post(handler: BaseHTTPRequestHandler) -> dict:
    from import_run import run_import

    header = handler.headers.get('Authorization') or ''
    if not header.startswith('Bearer '):
        raise PermissionError('missing bearer token')
    token = header.split(' ', 1)[1].strip()
    _verify_jwt(token)
    conn = _connect()
    try:
        user_id, family_id = _caller(conn, token)
        name, data, origin = _file_from_request(handler)
        parsed, rows = _rows_from_bytes(name, data)
        source = import_source(origin, parsed)
        result = run_import(conn, user_id=user_id, family_id=family_id, rows=rows, source=source, file_name=name)
        conn.commit()
        result['regulars_refreshed'] = _refresh_regulars(token, _deployment_origin(handler))
        return result
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _caller(conn, token: str) -> tuple[str, str]:
    user = _verify_jwt(token)
    row = conn.execute(
        """select u.id::text, fm.family_id::text
           from users u
           join family_members fm on fm.user_id = u.id
           where u.id = %s""",
        (user['id'],),
    ).fetchone()
    if not row:
        raise PermissionError('invalid or expired token')
    return row[0], row[1]


class handler(BaseHTTPRequestHandler):
    def do_POST(self) -> None:  # noqa: N802
        try:
            _json(self, 200, handle_post(self))
        except PermissionError as error:
            _json(self, 401, {'error': 'unauthorized', 'message': str(error)})
        except ValueError as error:
            _json(self, 400, {'error': 'validation', 'message': str(error)})
        except Exception:
            traceback.print_exc()
            _json(self, 500, {'error': 'internal'})

    def do_GET(self) -> None:  # noqa: N802
        _json(self, 405, {'error': 'method_not_allowed', 'message': 'method not allowed'})

    def log_message(self, fmt: str, *args) -> None:
        return


def _row(place: str, amount: float, *, day: str = '2026-12-02', expense: str = 'Yes', category: str = 'UNKNOWN', drcr: str = 'DR') -> dict:
    return {
        'date': day, 'time': '10:00 AM', 'place': place, 'amount': amount, 'drcr': drcr,
        'account': 'HDFC  0365', 'expense': expense, 'income': '-', 'category': category, 'tags': '', 'note': '',
    }


def _household_rules() -> list[dict]:
    path = Path(__file__).resolve().parents[1] / 'fixtures' / 'household-rules.json'
    return json.loads(path.read_text(encoding='utf-8'))


def _rule_checks() -> None:
    from pocket_rules import resolve_payee

    sanjay = {'id': 's', 'bank_names': ['Sanjay'], 'upi_handles': ['sanjay.example@okaxis']}
    mithila = {'id': 'm', 'bank_names': ['Mithila Kannan'], 'upi_handles': ['mithila.example@okicici']}
    household = _household_rules()

    def keep(row, who, rules=None):
        others = [mithila] if who == 's' else [sanjay]
        return classify_row(row, others=others, rules=household if rules is None else rules)

    kept_payee, kept_norm, changed = resolve_payee('Amazon India Private', 'Amazon India Pr')
    assert kept_payee == 'Amazon India Private' and not changed and kept_norm.startswith('AMAZON'), (kept_payee, changed)
    longer_payee, _, longer_changed = resolve_payee('Amazon', 'Amazon India Private')
    assert longer_payee == 'Amazon India Private' and longer_changed
    different, _, different_changed = resolve_payee('Swiggy', 'Zomato')
    assert different == 'Zomato' and different_changed
    wrapped, wrapped_norm, wrapped_changed = resolve_payee('Name OKHDFCBANK', 'Name OKHDF CBANK')
    assert wrapped == 'Name OKHDFCBANK' and wrapped_norm == 'NAME OKHDFCBANK' and not wrapped_changed

    bare = keep(_row('LANDLORD ONE', 11500, day='2026-12-01', category='TRANSFER'), 's', rules=[])
    assert bare and bare['category'] != 'Rent', bare
    rent = keep(_row('LANDLORD ONE', 11500, day='2026-12-01', category='TRANSFER'), 's')
    assert rent and rent['category'] == 'Rent' and rent['is_expense'] and rent['review_kind'] is None, rent
    late = keep(_row('LANDLORD ONE', 11500, day='2026-12-10', category='TRANSFER'), 's')
    assert late and late['category'] != 'Rent', late
    named = keep(_row('RENT EXAMPLE', 11500, day='2026-12-15'), 's')
    assert named and named['category'] == 'Rent' and named['is_expense']
    veena = keep(_row('Aunt Example', 2000), 'm')
    assert veena and veena['category'] == 'Family help' and veena['is_expense']
    veena_upi = keep(_row('AUNTEXAMPLE-3@OKAXIS', 2000), 'm')
    assert veena_upi and veena_upi['category'] == 'Family help'
    household_only = keep(_row('UPI FUNDS TRANSFER', 35000, day='2026-12-01', category='TRANSFER'), 's')
    assert household_only and household_only['category'] != 'Rent'
    invested = keep(_row('Zerodha', 25000, category='INVESTMENT', expense='Yes'), 's')
    assert invested and invested['is_expense'] is False and invested['review_kind'] == 'investment_expense'
    assert keep(_row('MITHILA KANNAN', 30000, category='TRANSFER', expense='No'), 's') is None
    assert keep(_row('MITHILA.KANNAN@OKAXIS', 100, category='CREDIT', expense='-', drcr='CR'), 's') is None
    assert keep(_row('mithila.example@okicici', 100, category='CREDIT', expense='-', drcr='CR'), 's') is None
    services = keep(_row('MITHILA SERVICES', 500), 's')
    assert services is not None
    assert keep(_row('SANJAYKUMAR', 100), 'm') is not None
    assert keep(_row('SANJAY KUMAR', 100), 'm') is not None
    assert keep(_row('SANJAY', 100), 'm') is None
    assert keep(_row('SANJAY OKAXIS', 100), 'm') is None
    assert keep(_row('sanjay.example@okaxis', 50), 'm') is None
    loan = keep(_row('SAMPLE TRANSFER', 44000, expense='No', category='TRANSFER'), 's')
    assert loan and loan['is_expense'] is False
    other = keep(_row('SAMPLE TRANSFER', 500, category='BILLS'), 's')
    assert other and other['is_expense'] is True and other['category'] == 'Bills'
    canara = keep(_row('EXAMPLE BANK', 55500, expense='No', category='TRANSFER'), 's')
    assert canara and canara['is_expense'] is False
    card = keep(_row('CREDIT CARD BILL PAYMENT', 20000, category='BILL PAYMENT'), 's')
    assert card and card['is_expense'] is False
    bill = keep(_row('SOME BILLER', 400, category='BILL PAYMENT'), 's')
    assert bill and bill['is_expense'] is False
    assert keep(_row('GOOGLE PLAY', 0), 's') is None
    food = keep(_row('ZOMATO', 400, category='FOOD & DRINKS'), 's')
    assert food and food['category'] == 'Food & dining' and food['is_expense']
    ruled = keep(_row('ZOMATO', 400, category='FOOD & DRINKS'), 's', rules=[{'payee_pattern': 'ZOMATO', 'category': 'Groceries', 'is_expense': True}])
    assert ruled and ruled['category'] == 'Groceries' and ruled['review_kind'] is None
    salary = keep(_row('KUMARAN', 200000, drcr='CR', expense='-', category='SALARY'), 's')
    assert salary and salary['is_expense'] is False
    flagged = keep(_row('CHAI TRUCK', 80, expense='No', category='FOOD & DRINKS'), 's')
    assert flagged and flagged['is_expense'] is False
    like = keep(_row('NSE CLEARING LTD', 25000, category='UNKNOWN'), 's')
    assert like and like['review_kind'] == 'investment_like'


def _selftest() -> None:
    from datetime import datetime, timedelta

    from import_run import run_import

    root = Path(__file__).resolve().parents[1]
    private = root / 'fixtures' / 'private'
    csv_rows = parse_path(private / 'sanjay.csv')
    pdf_rows = parse_path(private / 'sanjay.pdf')
    mithila_rows = parse_path(private / 'mithila.pdf')
    csv_total = expense_total(csv_rows)
    pdf_total = expense_total(pdf_rows)
    if len(csv_rows) != 1349 or len(pdf_rows) != 1349 or csv_total != pdf_total or csv_total != '1295925.39':
        raise SystemExit(f'sanjay mismatch csv={len(csv_rows)} {csv_total} pdf={len(pdf_rows)} {pdf_total}')
    if len(mithila_rows) != 2102:
        raise SystemExit(f'mithila rows {len(mithila_rows)}')
    _checks()

    members_path = private / 'members.json'
    if not members_path.exists():
        print(
            'Skipping database selftest: fixtures/private/members.json is missing. '
            'Add each member\'s bank_names and upi_handles there.',
            file=sys.stderr,
        )
        print(json.dumps({
            'ok': True,
            'db': 'skipped',
            'csv_rows': len(csv_rows),
            'pdf_rows': len(pdf_rows),
            'expense': csv_total,
            'mithila_rows': len(mithila_rows),
        }))
        return

    members = json.loads(members_path.read_text(encoding='utf-8'))
    sanjay_member = members['sanjay']
    mithila_member = members.get('mithila')

    end = max(row['date'] for row in csv_rows)
    start = (datetime.strptime(end, '%Y-%m-%d') - timedelta(days=92)).strftime('%Y-%m-%d')
    window = [row for row in csv_rows if row['date'] >= start]

    conn = _connect()
    try:
        conn.execute("delete from families where name = 'Pocketbook selftest'")
        conn.execute("delete from users where username like 'pbselftest%'")
        sanjay = conn.execute(
            """insert into users (username, password_hash, name, bank_names, upi_handles)
               values ('pbselftest-sanjay', 'x', 'Sanjay', %s, %s) returning id::text""",
            (list(sanjay_member.get('bank_names') or []), list(sanjay_member.get('upi_handles') or [])),
        ).fetchone()[0]
        family = conn.execute(
            "insert into families (name, invite_code) values ('Pocketbook selftest', 'SELFTESTPB') returning id::text",
        ).fetchone()[0]
        conn.execute(
            "insert into family_members (family_id, user_id, colour) values (%s, %s, 'member1')",
            (family, sanjay),
        )
        if mithila_member:
            mithila = conn.execute(
                """insert into users (username, password_hash, name, bank_names, upi_handles)
                   values ('pbselftest-mithila', 'x', 'Mithila', %s, %s) returning id::text""",
                (list(mithila_member.get('bank_names') or []), list(mithila_member.get('upi_handles') or [])),
            ).fetchone()[0]
            conn.execute(
                "insert into family_members (family_id, user_id, colour) values (%s, %s, 'member2')",
                (family, mithila),
            )
        first = run_import(conn, user_id=sanjay, family_id=family, rows=csv_rows, source='csv', file_name='sanjay.csv')
        second = run_import(conn, user_id=sanjay, family_id=family, rows=csv_rows, source='csv', file_name='sanjay.csv')
        if second['rows_new'] != 0:
            raise SystemExit(f'second import added {second["rows_new"]}')
        overlap = run_import(conn, user_id=sanjay, family_id=family, rows=window, source='csv', file_name='sanjay-3m.csv')
        if overlap['rows_new'] != 0:
            raise SystemExit(f'overlap added {overlap["rows_new"]}')
        before = {
            row[0]: row[1]
            for row in conn.execute(
                'select import_key, payee_norm from transactions where family_id = %s and user_id = %s',
                (family, sanjay),
            ).fetchall()
        }
        pdf_import = run_import(conn, user_id=sanjay, family_id=family, rows=pdf_rows, source='pdf', file_name='sanjay.pdf')
        if pdf_import['rows_new'] != 0 or pdf_import['rows_updated'] != 0:
            raise SystemExit(f'pdf after csv new={pdf_import["rows_new"]} updated={pdf_import["rows_updated"]}')
        after = {
            row[0]: row[1]
            for row in conn.execute(
                'select import_key, payee_norm from transactions where family_id = %s and user_id = %s',
                (family, sanjay),
            ).fetchall()
        }
        shorter = [key for key, norm in before.items() if key in after and len(after[key]) < len(norm)]
        if shorter:
            raise SystemExit(f'pdf import shortened {len(shorter)} payees')

        conn.execute("delete from families where name = 'Pocketbook selftest partial'")
        other = conn.execute(
            """insert into users (username, password_hash, name, bank_names, upi_handles)
               values ('pbselftest-sanjay-b', 'x', 'Sanjay', %s, %s) returning id::text""",
            (list(sanjay_member.get('bank_names') or []), list(sanjay_member.get('upi_handles') or [])),
        ).fetchone()[0]
        family2 = conn.execute(
            "insert into families (name, invite_code) values ('Pocketbook selftest partial', 'SELFTESTPC') returning id::text",
        ).fetchone()[0]
        conn.execute(
            "insert into family_members (family_id, user_id, colour) values (%s, %s, 'member1')",
            (family2, other),
        )
        partial = run_import(conn, user_id=other, family_id=family2, rows=window, source='csv', file_name='window.csv')
        rest = run_import(conn, user_id=other, family_id=family2, rows=csv_rows, source='csv', file_name='sanjay.csv')
        older = conn.execute(
            """select count(*) from transactions
               where family_id = %s and user_id = %s
                 and (occurred_at at time zone 'Asia/Kolkata')::date < %s""",
            (family2, other, start),
        ).fetchone()[0]
        if rest['rows_new'] != older or rest['rows_new'] == 0:
            raise SystemExit(f'partial then full new={rest["rows_new"]} older={older} partial={partial["rows_new"]}')
        conn.commit()
        print(json.dumps({
            'ok': True,
            'csv_rows': len(csv_rows),
            'pdf_rows': len(pdf_rows),
            'expense': csv_total,
            'mithila_rows': len(mithila_rows),
            'inserted': first['rows_new'],
            'second_new': second['rows_new'],
            'overlap_new': overlap['rows_new'],
            'pdf_new': pdf_import['rows_new'],
            'pdf_updated': pdf_import['rows_updated'],
            'top_up_new': rest['rows_new'],
        }))
    except Exception:
        conn.rollback()
        raise
    finally:
        try:
            conn.execute("delete from families where name in ('Pocketbook selftest', 'Pocketbook selftest partial')")
            conn.execute("delete from users where username like 'pbselftest%'")
            conn.commit()
        finally:
            conn.close()


def _token(header: dict, payload: dict, secret: str = 'test-secret') -> str:
    import base64
    import hashlib
    import hmac

    def part(value: dict) -> str:
        raw = base64.urlsafe_b64encode(json.dumps(value).encode()).rstrip(b'=').decode()
        return raw

    head, body = part(header), part(payload)
    sig = base64.urlsafe_b64encode(
        hmac.new(secret.encode(), f'{head}.{body}'.encode(), hashlib.sha256).digest(),
    ).rstrip(b'=').decode()
    return f'{head}.{body}.{sig}'


def _jwt_checks() -> None:
    import time

    os.environ['JWT_SECRET'] = 'test-secret'
    good = _token({'alg': 'HS256', 'typ': 'JWT'}, {'sub': 'user-1', 'exp': time.time() + 60})
    assert _verify_jwt(good)['id'] == 'user-1'
    samples = [
        'not-a-jwt',
        'a.b.c',
        _token({'alg': 'none'}, {'sub': 'user-1', 'exp': time.time() + 60}),
        _token({'alg': 'HS256'}, {'sub': 'user-1'}),
        '@@@.@@@.@@@',
    ]
    for sample in samples:
        try:
            _verify_jwt(sample)
        except PermissionError:
            continue
        raise AssertionError(f'accepted a bad token: {sample[:40]}')

    class Body:
        def read(self, _n: int) -> bytes:
            raise AssertionError('body was read before auth')

    class Early:
        headers = {'Authorization': 'Bearer nope'}
        rfile = Body()

    try:
        handle_post(Early())  # type: ignore[arg-type]
    except PermissionError:
        return
    raise AssertionError('a bad token should be 401 before the body is read')


def _regulars_refresh_checks() -> None:
    class FakeHandler:
        def __init__(self, host: str = '') -> None:
            self.headers = {'Host': host} if host else {}

    previous = os.environ.get('VERCEL_URL')
    try:
        os.environ['VERCEL_URL'] = 'pocket-book.vercel.app'
        assert _deployment_origin(FakeHandler('ignored.example')) == 'https://pocket-book.vercel.app'
        os.environ['VERCEL_URL'] = 'https://already.example'
        assert _deployment_origin(FakeHandler('ignored.example')) == 'https://already.example'
        os.environ.pop('VERCEL_URL', None)
        assert _deployment_origin(FakeHandler('app.example:443')) == 'https://app.example:443'
        assert _deployment_origin(FakeHandler()) is None
    finally:
        if previous is None:
            os.environ.pop('VERCEL_URL', None)
        else:
            os.environ['VERCEL_URL'] = previous

    calls: list[tuple[str, str | None, float | None]] = []

    class OkResp:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

    def fake_ok(req, timeout=None):  # noqa: ANN001
        calls.append((req.full_url, req.get_header('Authorization'), timeout))
        return OkResp()

    real = urllib.request.urlopen
    urllib.request.urlopen = fake_ok  # type: ignore[assignment]
    try:
        assert _refresh_regulars('tok', 'https://pocket-book.vercel.app') is True
        assert calls == [('https://pocket-book.vercel.app/api/regulars/recompute', 'Bearer tok', 10)]
        assert _refresh_regulars('tok', None) is False
    finally:
        urllib.request.urlopen = real  # type: ignore[assignment]

    def boom(*_args, **_kwargs):
        raise urllib.error.URLError('down')

    urllib.request.urlopen = boom  # type: ignore[assignment]
    try:
        assert _refresh_regulars('tok', 'https://pocket-book.vercel.app') is False
    finally:
        urllib.request.urlopen = real  # type: ignore[assignment]


def _checks() -> None:
    assert import_source('url', 'csv') == 'url'
    assert import_source('file', 'pdf') == 'pdf'
    _rule_checks()
    _jwt_checks()
    _regulars_refresh_checks()


if __name__ == '__main__':
    command = sys.argv[1] if len(sys.argv) > 1 else ''
    if command == 'parse':
        parsed = parse_path(sys.argv[2])
        print(json.dumps({'rows': len(parsed), 'expense': expense_total(parsed)}))
    elif command == 'selftest':
        _selftest()
    elif command == 'checks':
        _checks()
        print(json.dumps({'ok': True}))
    else:
        print('usage: import.py parse <file> | checks | selftest', file=sys.stderr)
        sys.exit(2)
