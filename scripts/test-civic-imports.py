"""Offline archive and normalized DLS regression checks, no network or database writes."""
import csv,json,runpy,sys,tempfile,subprocess
from pathlib import Path
from reportlab.pdfgen.canvas import Canvas

with tempfile.TemporaryDirectory() as tmp:
    for scan in [False,True]:
        path=Path(tmp)/'example.pdf'
        pdf=Canvas(str(path))
        if scan: pdf.rect(30,50,60,40,fill=1)
        else: pdf.drawString(60,700,'Example agenda: library roof')
        pdf.showPage()
        pdf.save()
        data=json.loads(subprocess.check_output([sys.executable,'scripts/ingest-meetings/pdf.py',str(path)]))
        assert data['page_count']==1 and data['needs_ocr']==scan
        if not scan: assert 'library roof' in data['text_extracted'][0]

    extract=runpy.run_path('scripts/import-ma-dls-databank.py')['extract']
    path=Path(tmp)/'fixture.csv'
    with path.open('w',newline='') as out:
        writer=csv.writer(out)
        writer.writerow(['town','fiscal_year','residential','single_family_bill','debt','bond_rating'])
        for town in json.loads(Path('data/municipality-pages.json').read_text()):
            writer.writerow([town['name'],2024,'10.20','',0,''])
    rows=extract(path)
    assert len(rows)==702 and sum(r['pilot'] for r in rows)==82
    assert rows[81]['pilot'] and not rows[82]['pilot']
    assert all(r['value']=='0' for r in rows if r['metric']=='debt')
    with path.open('a') as out: out.write('Cambridge,2024,10.20,,0,\n')
    try: extract(path)
    except ValueError: pass
    else: raise AssertionError('Accepted a duplicate')
print('Passed PDF extraction, no-text flag and 351-town fiscal fixture validation')
