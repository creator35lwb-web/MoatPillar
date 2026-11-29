"""Copy Robert Shiller's newest monthly E10 to docs/data/shiller-e10.json (W34, the CAPE backup).

CAPE is the S&P 500 over its 10-year average of inflation-adjusted earnings (E10). Shiller publishes
the monthly series in ie_data.xls at shillerdata.com. For the newest month that has both a price and
a CAPE, E10 = P / CAPE, in that month's dollars. The US fetch divides today's S&P 500 by it when
multpl.com cannot be read (src/n8n/fetch-market-helpers.js, shillerCapeFromE10).

  python scripts/build-shiller-e10.py            print what would be written
  python scripts/build-shiller-e10.py --write    write docs/data/shiller-e10.json
  python scripts/build-shiller-e10.py --file ie_data.xls [--write]   read a downloaded copy

Any surprise in the page or the file (a moved link, a changed header, an implausible value) exits
non-zero and leaves the published file as it was. Needs xlrd 2.0.1 (the Action pins it by hash).
"""
import argparse
import datetime
import json
import pathlib
import re
import sys
import urllib.request

import xlrd

PAGE = 'https://shillerdata.com/'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'data' / 'shiller-e10.json'
UA = {'User-Agent': 'MoatPillar shiller-e10 refresh (+https://github.com/creator35lwb-web/MoatPillar)'}
MAX_AGE_MONTHS = 6


def fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as response:
        return response.read()


def file_url(page_html):
    links = re.findall(r'href="([^"]*ie_data\.xls[^"]*)"', page_html)
    if not links:
        raise SystemExit('no ie_data.xls link on ' + PAGE)
    link = links[0].replace('&amp;', '&')
    return 'https:' + link if link.startswith('//') else link


def newest_month(book):
    sheet = book.sheet_by_name('Data')
    header = next((r for r in range(min(sheet.nrows, 20)) if str(sheet.cell_value(r, 0)).strip() == 'Date'), None)
    if header is None:
        raise SystemExit('no "Date" header row in the Data sheet')
    names = [str(sheet.cell_value(header, c)).strip() for c in range(sheet.ncols)]
    if 'P' not in names or 'CAPE' not in names:
        raise SystemExit('the header row has no "P" or "CAPE" column: ' + repr(names[:16]))
    col_p, col_cape = names.index('P'), names.index('CAPE')
    newest = None
    for r in range(header + 1, sheet.nrows):
        date, price, cape = (sheet.cell_value(r, c) for c in (0, col_p, col_cape))
        if not all(isinstance(v, float) and v > 0 for v in (date, price, cape)):
            continue
        # Shiller writes months as decimals: 2026.01 is January and 2026.1 is October.
        year, month = int(date), round((date - int(date)) * 100)
        if 1 <= month <= 12:
            newest = (year, month, price, cape)
    if newest is None:
        raise SystemExit('no row with a date, a price and a CAPE')
    return newest


def build(xls_bytes, source_file, today):
    year, month, price, cape = newest_month(xlrd.open_workbook(file_contents=xls_bytes))
    age = (today.year * 12 + today.month) - (year * 12 + month)
    e10 = price / cape
    if not (0 <= age <= MAX_AGE_MONTHS and 5 <= cape <= 80 and 50 <= e10 <= 1000):
        raise SystemExit('implausible newest row: %d-%02d P=%s CAPE=%s E10=%.2f' % (year, month, price, cape, e10))
    return {
        'schemaVersion': 1,
        'source': 'Robert J. Shiller, U.S. Stock Markets 1871-Present and CAPE Ratio',
        'sourceUrl': PAGE,
        'sourceFile': re.sub(r'\?.*$', '', source_file),
        'month': '%d-%02d' % (year, month),
        'price': round(price, 2),
        'cape': round(cape, 4),
        'e10': round(e10, 3),
        'method': 'E10 = P / CAPE for the newest month; the daily CAPE is the S&P 500 close over E10',
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--file', help='read a downloaded ie_data.xls instead of the website')
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    if args.file:
        source_file, xls = 'ie_data.xls', pathlib.Path(args.file).read_bytes()
    else:
        source_file = file_url(fetch(PAGE).decode('utf-8', 'replace'))
        xls = fetch(source_file)
    data = build(xls, source_file, datetime.date.today())
    text = json.dumps(data, indent=2) + '\n'
    if args.write:
        OUT.write_text(text, encoding='utf-8', newline='\n')
        print('wrote', OUT.relative_to(OUT.parent.parent.parent), data['month'], 'CAPE', data['cape'], 'E10', data['e10'])
    else:
        sys.stdout.write(text)


if __name__ == '__main__':
    main()
