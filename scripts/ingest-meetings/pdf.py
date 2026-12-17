import sys, json
from pypdf import PdfReader
reader=PdfReader(sys.argv[1])
pages=[(page.extract_text() or "").strip() for page in reader.pages]
print(json.dumps(dict(page_count=len(pages),text_extracted=pages,needs_ocr=not any(pages))))
