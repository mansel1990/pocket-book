"""Apply one Axio export to the pocketbook schema and rebuild regulars."""

from __future__ import annotations

import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

from pocket_rules import CATEGORIES, account_norm, assign_keys, classify_row, resolve_payee

KOLKATA = ZoneInfo('Asia/Kolkata')

REVIEW_OPTIONS = {
    'investment_expense': ['Yes, expense', 'No, not an expense'],
    'investment_like': ['Yes, expense', 'No, not an expense'],
    'transfer_expense': list(CATEGORIES),
    'person_payment': list(CATEGORIES),
    'uncategorised': list(CATEGORIES),
}

GROUPED_KINDS = {'uncategorised', 'person_payment', 'investment_like'}


def occurred_at(row: dict) -> datetime:
    text = f"{row.get('date', '')} {row.get('time', '')}".strip()
    for fmt in ('%Y-%m-%d %I:%M %p', '%Y-%m-%d %H:%M:%S', '%Y-%m-%d %H:%M', '%Y-%m-%d'):
        try:
            return datetime.strptime(text, fmt).replace(tzinfo=KOLKATA)
        except ValueError:
            continue
    raise ValueError(f'Unrecognised Axio date "{text}"')


def _members(conn, family_id: str) -> list[dict]:
    rows = conn.execute(
        """select u.id::text as id, u.bank_names, u.upi_handles
           from family_members fm
           join users u on u.id = fm.user_id
           where fm.family_id = %s""",
        (family_id,),
    ).fetchall()
    return [{'id': row[0], 'bank_names': list(row[1] or []), 'upi_handles': list(row[2] or [])} for row in rows]


def _rules(conn, family_id: str) -> list[dict]:
    rows = conn.execute(
        """select payee_pattern, category, is_expense, amount_min, amount_max, day_min, day_max
           from rules where family_id = %s""",
        (family_id,),
    ).fetchall()
    found = []
    for row in rows:
        found.append({
            'payee_pattern': row[0],
            'category': row[1],
            'is_expense': row[2],
            'amount_min': None if row[3] is None else float(row[3]),
            'amount_max': None if row[4] is None else float(row[4]),
            'day_min': None if row[5] is None else int(row[5]),
            'day_max': None if row[6] is None else int(row[6]),
        })
    return found


def _account_id(conn, family_id: str, user_id: str, axio_name: str) -> str:
    row = conn.execute(
        """insert into accounts (family_id, user_id, axio_name)
           values (%s, %s, %s)
           on conflict (family_id, user_id, axio_name) do update set axio_name = excluded.axio_name
           returning id::text""",
        (family_id, user_id, axio_name),
    ).fetchone()
    return row[0]


def run_import(conn, *, user_id: str, family_id: str, rows: list[dict], source: str, file_name: str | None) -> dict:
    members = _members(conn, family_id)
    others = [member for member in members if member['id'] != user_id]
    rules = _rules(conn, family_id)
    keyed = assign_keys(rows)
    dates = [row['date'] for row in keyed if row.get('date')]
    range_from = min(dates) if dates else None
    range_to = max(dates) if dates else None

    import_row = conn.execute(
        """insert into imports (family_id, user_id, source, file_name, range_from, range_to, rows_read, rows_new, rows_updated)
           values (%s, %s, %s, %s, %s, %s, %s, 0, 0)
           returning id::text""",
        (family_id, user_id, source, file_name, range_from, range_to, len(keyed)),
    ).fetchone()
    import_id = import_row[0]

    rows_new = 0
    rows_updated = 0
    pending: list[dict] = []
    seen_group: set[tuple[str, str]] = set()

    existing_rows = conn.execute(
        """select import_key, id::text, edited_by_user, category, is_expense, axio_category, axio_expense, payee
           from transactions
           where family_id = %s and user_id = %s""",
        (family_id, user_id),
    ).fetchall()
    existing_by_key = {row[0]: row[1:] for row in existing_rows}
    account_rows = conn.execute(
        'select axio_name, id::text from accounts where family_id = %s and user_id = %s',
        (family_id, user_id),
    ).fetchall()
    accounts = {row[0]: row[1] for row in account_rows}
    answered = conn.execute(
        """select ri.kind, t.payee_norm, ri.transaction_id::text
           from review_items ri
           join transactions t on t.id = ri.transaction_id
           where t.family_id = %s and t.user_id = %s""",
        (family_id, user_id),
    ).fetchall()
    answered_tx = {(row[0], row[2]) for row in answered}
    answered_payee = {(row[0], row[1]) for row in answered}

    inserts: list[tuple] = []
    updates: list[tuple] = []
    fresh_rows: list[tuple[str, dict]] = []

    for raw in keyed:
        kept = classify_row(raw, others=others, rules=rules)
        if kept is None:
            continue
        kept['import_key'] = raw['import_key']
        when = occurred_at(kept)
        account = account_norm(kept.get('account') or '') or 'Axio'
        if account not in accounts:
            accounts[account] = _account_id(conn, family_id, user_id, account)
        account_id = accounts[account]
        existing = existing_by_key.get(kept['import_key'])
        if existing is None:
            transaction_id = str(uuid.uuid4())
            inserts.append((
                transaction_id, family_id, user_id, account_id, when, kept['amount'], kept['drcr'],
                kept.get('place') or '', kept['payee_norm'], kept['category'], kept['is_expense'],
                kept['axio_category'], kept['axio_expense'], source, kept['import_key'], kept.get('note') or '',
            ))
            existing_by_key[kept['import_key']] = (transaction_id, False, kept['category'], kept['is_expense'], kept['axio_category'], kept['axio_expense'], kept.get('place'))
            rows_new += 1
            fresh_rows.append((transaction_id, kept))
        else:
            transaction_id, edited, category, is_expense, axio_category, axio_expense, payee = existing
            if edited:
                continue
            payee_out, norm_out, payee_changed = resolve_payee(payee or '', kept.get('place') or '')
            # A shorter PDF name must not reclassify a row we already stored under the full name.
            if norm_out != kept.get('payee_norm'):
                again = classify_row({**raw, 'place': payee_out}, others=others, rules=rules)
                if again is None:
                    continue
                kept = again
            kept = {**kept, 'place': payee_out, 'payee_norm': norm_out, 'import_key': raw['import_key']}
            changed = (
                category != kept['category']
                or bool(is_expense) != bool(kept['is_expense'])
                or (axio_category or '') != kept['axio_category']
                or (axio_expense or '') != kept['axio_expense']
                or payee_changed
            )
            if changed:
                updates.append((
                    kept['category'], kept['is_expense'], kept['axio_category'], kept['axio_expense'],
                    payee_out, norm_out, kept.get('note') or '', account_id, source, transaction_id,
                ))
                rows_updated += 1
                fresh_rows.append((transaction_id, kept))

    with conn.pipeline():
        if inserts:
            conn.cursor().executemany(
                """insert into transactions (
                     id, family_id, user_id, account_id, occurred_at, amount, dr_cr, payee, payee_norm,
                     category, is_expense, axio_category, axio_expense, source, import_key, note
                   ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                inserts,
            )
        if updates:
            conn.cursor().executemany(
                """update transactions
                   set category = %s, is_expense = %s, axio_category = %s, axio_expense = %s,
                       payee = %s, payee_norm = %s, note = %s, account_id = %s, source = %s, updated_at = now()
                   where id = %s""",
                updates,
            )

    for transaction_id, kept in fresh_rows:
        kind = kept.get('review_kind')
        if not kind:
            continue
        group_key = (kind, kept['payee_norm'] if kind in GROUPED_KINDS else transaction_id)
        if group_key in seen_group:
            continue
        if kind in GROUPED_KINDS and (kind, kept['payee_norm']) in answered_payee:
            continue
        if kind not in GROUPED_KINDS and (kind, transaction_id) in answered_tx:
            continue
        seen_group.add(group_key)
        pending.append({
            'transaction_id': transaction_id,
            'kind': kind,
            'payee': kept.get('place') or '',
            'amount': float(kept['amount']),
            'category': kept['category'],
        })

    review = []
    for item in pending:
        saved = conn.execute(
            """insert into review_items (import_id, transaction_id, kind)
               values (%s, %s, %s)
               returning id::text""",
            (import_id, item['transaction_id'], item['kind']),
        ).fetchone()
        review.append({**item, 'id': saved[0], 'options': REVIEW_OPTIONS[item['kind']]})

    conn.execute(
        'update imports set rows_new = %s, rows_updated = %s where id = %s',
        (rows_new, rows_updated, import_id),
    )

    span_days = 0
    if range_from and range_to:
        start = datetime.strptime(range_from, '%Y-%m-%d')
        end = datetime.strptime(range_to, '%Y-%m-%d')
        span_days = (end - start).days
    label = 'Last 3 months' if 0 < span_days <= 100 else f'{range_from} – {range_to}'
    summary = f'{label}: {len(keyed)} rows · {rows_new} new · {rows_updated} updated · {len(review)} to review'
    return {
        'import_id': import_id,
        'rows_read': len(keyed),
        'rows_new': rows_new,
        'rows_updated': rows_updated,
        'range_from': range_from,
        'range_to': range_to,
        'review': review,
        'summary': summary,
    }
