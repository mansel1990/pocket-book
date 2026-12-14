"""Read an Axio CSV or PDF export into rows.

PDF pages with a table are read from that table. The first page has no table,
so it is read from text as three-line blocks (date, amount line, then AM/PM
and a wrapped note). Amounts are rounded to paise. Account names keep their
words, with repeated spaces collapsed later by the importer.
"""

from __future__ import annotations

import csv
import re
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

COLUMNS = (
    'date', 'time', 'place', 'amount', 'drcr', 'account',
    'expense', 'income', 'category', 'tags', 'note',
)

_DATE_TIME = re.compile(r'(20\d\d-\d\d-\d\d) (\d\d:\d\d)\s*(AM|PM)?')
_PAGE1_DATE = re.compile(r'^(20\d\d-\d\d-\d\d) (\d\d:\d\d)\s*(.*)$')
_PAGE1_MID = re.compile(
    r'^(.*?)\s*([\d,]+(?:\.\d+)?) (DR|CR) (.+?) (Yes|No|-) (Yes|No|-)\s*(.*)$'
)
_PAGE1_AMPM = re.compile(r'^(AM|PM)\s*(.*)$')
_TAG = re.compile(r'#\S+')


def _money(raw: str) -> float:
    cleaned = re.sub(r'[\s,]', '', raw or '')
    if cleaned in ('', '-', '.'):
        return 0.0
    # Match the checked reader: binary float, then round to paise.
    return round(float(cleaned), 2)


def _cell(value: object) -> str:
    if value is None:
        return ''
    return str(value).replace('\n', ' ').strip()


def _flag(value: object) -> str:
    """Axio writes a leading apostrophe so a dash is text, not a spreadsheet formula."""
    text = _cell(value)
    if text.startswith("'"):
        text = text[1:].strip()
    return text


def parse_csv(path: str | Path) -> list[dict]:
    text = Path(path).read_text(encoding='utf-8-sig')
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if line.startswith('"DATE"') or line.startswith('DATE')), None)
    if start is None:
        raise ValueError('This CSV has no Axio DATE header')
    reader = csv.DictReader(lines[start:])
    rows: list[dict] = []
    for raw in reader:
        date = (raw.get('DATE') or '').strip()
        if not re.match(r'20\d\d-\d\d-\d\d', date):
            continue
        rows.append({
            'date': date,
            'time': (raw.get('TIME') or '').strip(),
            'place': (raw.get('PLACE') or '').strip(),
            'amount': _money(raw.get('AMOUNT') or ''),
            'drcr': (raw.get('DR/CR') or '').strip(),
            'account': (raw.get('ACCOUNT') or '').strip(),
            'expense': _flag(raw.get('EXPENSE')),
            'income': _flag(raw.get('INCOME')),
            'category': (raw.get('CATEGORY') or '').strip(),
            'tags': (raw.get('TAGS') or '').strip(),
            'note': (raw.get('NOTE') or '').strip(),
        })
    return rows


def _row_from_table(cells: list) -> dict | None:
    head = _cell(cells[0] if cells else '')
    matched = _DATE_TIME.match(head.replace('\n', ' '))
    if not matched:
        return None
    padded = list(cells) + [''] * (10 - len(cells))
    ampm = matched.group(3) or ''
    clock = f'{matched.group(2)} {ampm}'.strip()
    return {
        'date': matched.group(1),
        'time': clock,
        'place': _cell(padded[1]),
        'amount': _money(_cell(padded[2])),
        'drcr': _cell(padded[3]),
        'account': _cell(padded[4]),
        'expense': _cell(padded[5]),
        'income': _cell(padded[6]),
        'category': _cell(padded[7]),
        'tags': _cell(padded[8]),
        'note': _cell(padded[9]),
    }


def _page_from_text(text: str) -> list[dict]:
    lines = [line.strip() for line in (text or '').split('\n')]
    found: list[dict] = []
    for index, line in enumerate(lines):
        matched = _PAGE1_DATE.match(line)
        if not matched or index + 1 >= len(lines):
            continue
        mid = _PAGE1_MID.match(lines[index + 1])
        if not mid:
            continue
        third = lines[index + 2] if index + 2 < len(lines) else ''
        ampm_match = _PAGE1_AMPM.match(third)
        if ampm_match:
            ampm, suffix = ampm_match.group(1), ampm_match.group(2)
        else:
            ampm, suffix = '', ''
        place_bits = [bit for bit in (matched.group(3), mid.group(1)) if bit]
        place = ' '.join(place_bits)
        if suffix:
            place = f'{place}{suffix}' if len(suffix) <= 3 and ' ' not in suffix else f'{place} {suffix}'
        rest = mid.group(7)
        tags = ' '.join(_TAG.findall(rest))
        category = rest.split('#')[0].strip()
        found.append({
            'date': matched.group(1),
            'time': f'{matched.group(2)} {ampm}'.strip(),
            'place': place.strip(),
            'amount': _money(mid.group(2)),
            'drcr': mid.group(3),
            'account': mid.group(4).strip(),
            'expense': mid.group(5),
            'income': mid.group(6),
            'category': category,
            'tags': tags,
            'note': '',
        })
    return found


def parse_pdf(path: str | Path) -> list[dict]:
    import pdfplumber

    rows: list[dict] = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            tables = page.extract_tables() or []
            extracted = []
            for table in tables:
                for record in table or []:
                    if record and record[0] and str(record[0])[:2] == '20':
                        parsed = _row_from_table(record)
                        if parsed:
                            extracted.append(parsed)
            if extracted:
                rows.extend(extracted)
            else:
                rows.extend(_page_from_text(page.extract_text() or ''))
    return rows


def parse_path(path: str | Path) -> list[dict]:
    suffix = Path(path).suffix.lower()
    if suffix == '.csv':
        return parse_csv(path)
    if suffix == '.pdf':
        return parse_pdf(path)
    raise ValueError('Pocketbook can read an Axio CSV or PDF')


def expense_total(rows: list[dict]) -> str:
    """Sum of Axio EXPENSE = Yes, before Pocketbook rules. Two decimal places."""
    total = sum(Decimal(str(row['amount'])) for row in rows if row.get('expense') == 'Yes')
    return format(total.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP), 'f')
