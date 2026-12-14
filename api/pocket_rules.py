"""Household rules applied to Axio rows. Payee rules win over Axio."""

from __future__ import annotations

import unicodedata
from collections import defaultdict

CATEGORIES = (
    'Rent', 'Bills', 'Groceries', 'Food & dining', 'Shopping', 'Travel',
    'Health & pet', 'Fuel', 'Cricket', 'Work & AI', 'Entertainment',
    'Family help', 'Child studies', 'One-time / yearly', 'Uncategorised',
)

AXIO_CATEGORY = {
    'FOOD & DRINKS': 'Food & dining',
    'FOOD AND DRINKS': 'Food & dining',
    'TRIP': 'Travel',
    'TRAVEL': 'Travel',
    'MAURITIUS': 'Travel',
    'WORK': 'Work & AI',
    'AI': 'Work & AI',
    'YEARLY': 'One-time / yearly',
    'VEENA': 'Family help',
    'PAMPERING': 'Shopping',
    'UNKNOWN': 'Uncategorised',
    'OTHER': 'Uncategorised',
    'RENT': 'Rent',
    'BILLS': 'Bills',
    'GROCERIES': 'Groceries',
    'SHOPPING': 'Shopping',
    'HEALTH': 'Health & pet',
    'HEALTH & PET': 'Health & pet',
    'FUEL': 'Fuel',
    'CRICKET': 'Cricket',
    'ENTERTAINMENT': 'Entertainment',
    'FAMILY HELP': 'Family help',
    'CHILD STUDIES': 'Child studies',
    'ONE-TIME / YEARLY': 'One-time / yearly',
}

# Keep this list in step with shared/transfers.ts.
UPI_SUFFIXES = {
    'OKAXIS', 'OKICICI', 'OKHDFCBANK', 'OKSBI', 'YBL', 'IBL', 'PAYTM', 'UPI', 'AXL', 'OKPAYTM',
}

BUSINESS_TOKENS = {
    'PVT', 'LTD', 'LIMITED', 'PRIVATE', 'BANK', 'TECHNOLOGIES', 'TECHNOLOGY',
    'SERVICES', 'STORE', 'STORES', 'INDIA', 'PAYMENT', 'FUNDS', 'TRANSFER',
    'INSURANCE', 'BROKING', 'RETAIL', 'ENTERPRISES', 'SOLUTIONS',
}


def payee_norm(value: str) -> str:
    text = unicodedata.normalize('NFKC', value or '').upper()
    parts: list[str] = []
    buf: list[str] = []
    for char in text:
        if char.isalnum():
            buf.append(char)
        elif buf:
            parts.append(''.join(buf))
            buf = []
    if buf:
        parts.append(''.join(buf))
    return ' '.join(parts)


def contains_tokens(haystack: str, needle: str) -> bool:
    hay = haystack.split()
    need = needle.split()
    if not need or len(need) > len(hay):
        return False
    width = len(need)
    for index in range(len(hay) - width + 1):
        if hay[index:index + width] == need:
            return True
    return False


def account_norm(value: str) -> str:
    return ' '.join((value or '').split())


def map_category(axio_category: str) -> str:
    key = (axio_category or '').strip().upper()
    if not key:
        return 'Uncategorised'
    if key in AXIO_CATEGORY:
        return AXIO_CATEGORY[key]
    titled = (axio_category or '').strip()
    if titled in CATEGORIES:
        return titled
    return 'Uncategorised'


def matches_label(norm: str, label: str) -> bool:
    """One word matches the whole payee or that payee plus UPI suffixes. Longer names match in order."""
    needle = payee_norm(label)
    if not needle:
        return False
    tokens = needle.split()
    if len(tokens) >= 2:
        return contains_tokens(norm, needle)
    core = norm.split()
    while core and core[-1] in UPI_SUFFIXES:
        core.pop()
    return core == tokens


def _is_member_transfer(norm: str, others: list[dict]) -> bool:
    for member in others:
        for name in member.get('bank_names') or []:
            if matches_label(norm, name):
                return True
        for handle in member.get('upi_handles') or []:
            if matches_label(norm, handle):
                return True
    return False


def _is_card_bill(norm: str, axio_category: str) -> bool:
    return norm == 'CREDIT CARD BILL PAYMENT' or (axio_category or '').strip().upper() == 'BILL PAYMENT'


def _investment_like(norm: str) -> bool:
    if contains_tokens(norm, 'MUTUAL FUND'):
        return True
    tokens = set(norm.split())
    if tokens & {'ZERODHA', 'NSE', 'GROWW', 'SIP', 'INSURANCE'}:
        return True
    compact = norm.replace(' ', '')
    return any(word in compact for word in ('ZERODHA', 'GROWW', 'INSURANCE'))


def _is_person(norm: str) -> bool:
    tokens = norm.split()
    if len(tokens) < 2:
        return False
    if any(token in BUSINESS_TOKENS for token in tokens):
        return False
    return all(token.isalpha() for token in tokens)


def _rule_rank(rule: dict) -> tuple[int, int]:
    conditions = 1 if rule.get('payee_pattern') else 0
    for key in ('amount_min', 'amount_max', 'day_min', 'day_max'):
        if rule.get(key) is not None:
            conditions += 1
    return conditions, len(payee_norm(rule.get('payee_pattern') or ''))


def _rule_matches(norm: str, amount: float, day: int, rule: dict) -> bool:
    pattern = payee_norm(rule.get('payee_pattern') or '')
    if not pattern or not (norm == pattern or contains_tokens(norm, pattern)):
        return False
    if rule.get('amount_min') is not None and amount < float(rule['amount_min']):
        return False
    if rule.get('amount_max') is not None and amount > float(rule['amount_max']):
        return False
    if rule.get('day_min') is not None and day < int(rule['day_min']):
        return False
    if rule.get('day_max') is not None and day > int(rule['day_max']):
        return False
    return True


def _match_rule(norm: str, amount: float, day: int, rules: list[dict]) -> dict | None:
    for rule in sorted(rules, key=_rule_rank, reverse=True):
        if _rule_matches(norm, amount, day, rule):
            return rule
    return None


def resolve_payee(stored: str, incoming: str) -> tuple[str, str, bool]:
    """Keep a stored payee when the new one is only a shorter prefix or the same letters with a wrap space.

    PDF names are cut around 15 characters, and a wrapped token can gain a space
    (OKHDFCBANK vs OKHDF CBANK). Returns payee, payee_norm, and whether the payee changed.
    """
    stored_norm = payee_norm(stored)
    incoming_norm = payee_norm(incoming)
    same_letters = stored_norm.replace(' ', '') == incoming_norm.replace(' ', '')
    if not incoming_norm or stored_norm == incoming_norm or stored_norm.startswith(incoming_norm) or same_letters:
        return stored, stored_norm, False
    return incoming, incoming_norm, True


def classify_row(row: dict, *, others: list[dict], rules: list[dict]) -> dict | None:
    """Return a kept row, or None when the row is dropped (₹0 or a member transfer)."""
    amount = float(row.get('amount') or 0)
    if abs(amount) < 0.001:
        return None
    norm = payee_norm(row.get('place') or '')
    if _is_member_transfer(norm, others):
        return None

    axio_category = (row.get('category') or '').strip()
    axio_expense = (row.get('expense') or '').strip()
    day = int(str(row.get('date') or '2000-01-01')[8:10])
    category = map_category(axio_category)
    is_expense = axio_expense == 'Yes' and row.get('drcr') == 'DR'
    axio_upper = axio_category.upper()

    if axio_upper == 'INVESTMENT':
        is_expense = False
    if _is_card_bill(norm, axio_category):
        is_expense = False
    if row.get('drcr') == 'CR':
        is_expense = False

    rule = _match_rule(norm, amount, day, rules)
    if rule is not None:
        if rule.get('category'):
            category = rule['category']
        if rule.get('is_expense') is not None:
            is_expense = bool(rule['is_expense'])

    review_kind = None
    if rule is None:
        if axio_upper == 'INVESTMENT' and axio_expense == 'Yes':
            review_kind = 'investment_expense'
        elif axio_upper == 'TRANSFER' and axio_expense == 'Yes' and is_expense:
            review_kind = 'transfer_expense'
        elif _investment_like(norm) and axio_expense == 'Yes' and is_expense:
            review_kind = 'investment_like'
        elif is_expense and category == 'Uncategorised' and amount > 10000 and _is_person(norm):
            review_kind = 'person_payment'
        elif is_expense and category == 'Uncategorised':
            review_kind = 'uncategorised'

    return {
        **row,
        'payee_norm': norm,
        'category': category,
        'is_expense': is_expense,
        'axio_category': axio_category,
        'axio_expense': axio_expense,
        'review_kind': review_kind,
    }


def import_key(row: dict, occurrence: int) -> str:
    account = account_norm(row.get('account') or '')
    amount = f"{float(row.get('amount') or 0):.2f}"
    return '|'.join([
        str(row.get('date') or ''),
        str(row.get('time') or ''),
        amount,
        str(row.get('drcr') or ''),
        account,
        str(occurrence),
    ])


def assign_keys(rows: list[dict]) -> list[dict]:
    """Occurrence counts identical date/time/amount/DR/CR/account rows inside one file."""
    seen: dict[str, int] = defaultdict(int)
    keyed: list[dict] = []
    for row in rows:
        base = import_key(row, 0)
        seen[base] += 1
        keyed.append({**row, 'import_key': import_key(row, seen[base])})
    return keyed

