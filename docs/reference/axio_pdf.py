"""Reference Axio PDF export reader (tested in planning, not production code).

Checked against the CSV export: same 1,349 rows and the same expense total.
Table pages use pdfplumber extract_tables(); page 1 has a different layout and
is read from text as 3-line blocks. Port this behaviour into api/import.py.
Do not paste this file in as production code. The DATE pattern below is unused.
Usage: python axio_pdf.py export.pdf
"""
import pdfplumber,re,sys
DATE=re.compile(r'^(20\d\d-\d\d-\d\d) (\d\d:\d\d)\s*\n?\s*(AM|PM)?',re.S)
def parse(path):
    out=[]
    with pdfplumber.open(path) as pdf:
        for p in pdf.pages:
            tabs=[r for t in p.extract_tables() for r in t if r and r[0] and r[0][:2]=='20']
            if tabs:
                for r in tabs:
                    m=re.match(r'(20\d\d-\d\d-\d\d) (\d\d:\d\d)\s*(AM|PM)?',r[0].replace('\n',' '))
                    out.append(dict(date=m[1],time=f"{m[2]} {m[3] or ''}".strip(),place=(r[1] or '').replace('\n',' '),
                        amount=round(float(re.sub(r'[\s,]','',r[2])),2),drcr=r[3],account=r[4],expense=r[5],income=r[6],category=r[7] or '',tags=r[8] or '',note=(r[9] or '').replace('\n',' ')))
            else:  # page-1 layout: 3-line blocks
                L=[l.strip() for l in (p.extract_text() or '').split('\n')]
                for i,l in enumerate(L):
                    m=re.match(r'^(20\d\d-\d\d-\d\d) (\d\d:\d\d)\s*(.*)$',l)
                    if not m or i+1>=len(L): continue
                    mid=re.match(r'^(.*?)\s*([\d,]+(?:\.\d+)?) (DR|CR) (.+?) (Yes|No|-) (Yes|No|-)\s*(.*)$',L[i+1])
                    if not mid: continue
                    third=L[i+2] if i+2<len(L) else ''
                    t=re.match(r'^(AM|PM)\s*(.*)$',third)
                    ampm,suffix=(t[1],t[2]) if t else ('','')
                    place=' '.join(x for x in (m[3],mid[1]) if x)+(suffix if suffix and len(suffix)<=3 and not ' ' in suffix else (' '+suffix if suffix else ''))
                    rest=mid[7]; tags=' '.join(re.findall(r'#\S+',rest)); cat=rest.split('#')[0].strip()
                    out.append(dict(date=m[1],time=f"{m[2]} {ampm}".strip(),place=place.strip(),amount=round(float(mid[2].replace(',','')),2),
                        drcr=mid[3],account=mid[4],expense=mid[5],income=mid[6],category=cat,tags=tags,note=''))
    return out
if __name__=='__main__':
    rows=parse(sys.argv[1]); print(len(rows))
