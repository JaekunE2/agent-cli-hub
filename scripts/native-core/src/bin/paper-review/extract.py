import sys, os
try:
    import pymupdf as fitz
except ImportError:
    import fitz
d = fitz.open(sys.argv[1]); w = sys.argv[2]; n = int(sys.argv[3])
open(os.path.join(w, 'paper.txt'), 'w', encoding='utf-8').write('\n'.join(f'\n=== page {i+1} ===\n' + p.get_text() for i, p in enumerate(d)))
for i, p in enumerate(d):
    if i >= n: break
    p.get_pixmap(dpi=110).save(os.path.join(w, f'p{i+1:02d}.png'))
print(len(d))

