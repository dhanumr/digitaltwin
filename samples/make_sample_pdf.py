"""Writes samples/sample-terminal.pdf: the same made-up terminal as sample-terminal.dxf, exported the way
AutoCAD plots to PDF: vector paths, one PDF layer (optional content group) per CAD layer, at 1:2500 on A3.

A 100 m scale bar is drawn on layer SCALE-BAR so the scale can be calibrated in the app (click its two ends, 100 m).
"""
import math, os

PT_PER_M = 72 / 25.4 * 1000 / 2500          # 1:2500 -> points per metre
OX, OY = 30, 160                             # drawing origin on the sheet (points)

layers = ['QUAY-APRON', 'YARD-BLOCKS', 'A-BLDG', 'ROAD-MARKINGS', 'FENCE', 'BORDER', 'SCALE-BAR']
paths = {l: [] for l in layers}
def P(x, y): return (OX + x * PT_PER_M, OY + y * PT_PER_M)
def poly(layer, pts, closed=True, fill=False): paths[layer].append((pts, closed, fill))
def rect(layer, x, y, w, h, fill=False): poly(layer, [P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h)], True, fill)

rect('QUAY-APRON', 0, 0, 1000, 45, fill=True)
for r in range(4):
    for c in range(7): rect('YARD-BLOCKS', 40 + c * 135, 80 + r * 50, 110, 22)
rect('A-BLDG', 120, 300, 70, 26); rect('A-BLDG', 760, 295, 90, 34); rect('A-BLDG', 300, 335, 40, 15)
for i in range(3):                                    # tanks as circles (approximated by 24-gons, like a plot)
    cx, cy = 600 + i * 25, 315
    poly('A-BLDG', [P(cx + 9 * math.cos(a * math.pi / 12), cy + 9 * math.sin(a * math.pi / 12)) for a in range(24)])
for y in (60, 272): poly('ROAD-MARKINGS', [P(10, y), P(990, y)], closed=False)
for c in range(8): x = 25 + c * 135; poly('ROAD-MARKINGS', [P(x, 60), P(x, 272)], closed=False)
poly('FENCE', [P(0, 45), P(0, 360), P(1000, 360), P(1000, 45)], closed=False)
poly('BORDER', [(15, 15), (1176, 15), (1176, 827), (15, 827)])
poly('SCALE-BAR', [P(0, -60), P(100, -60)], closed=False)

content = []
for i, l in enumerate(layers):
    content.append(f'/OC /oc{i} BDC')
    content.append('0.2 0.2 0.2 RG 0.6 w' if l != 'SCALE-BAR' else '0 0 0 RG 1.5 w')
    for pts, closed, fill in paths[l]:
        content.append(f'{pts[0][0]:.2f} {pts[0][1]:.2f} m')
        content += [f'{x:.2f} {y:.2f} l' for x, y in pts[1:]]
        content.append(('h ' if closed else '') + ('B' if fill else 'S'))
    content.append('EMC')
content.append('BT /F1 14 Tf 40 800 Td (SAMPLE TERMINAL - SITE PLAN 1:2500) Tj ET')
content.append('BT /F1 9 Tf 30 85 Td (0) Tj 140 0 Td (100 m) Tj ET')
stream = '\n'.join(content)

objs = []
ocg_ids = list(range(6, 6 + len(layers)))
objs.append('<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [' + ' '.join(f'{n} 0 R' for n in ocg_ids) + '] /D << /Order [' + ' '.join(f'{n} 0 R' for n in ocg_ids) + '] >> >> >>')
objs.append('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
props = ' '.join(f'/oc{i} {n} 0 R' for i, n in enumerate(ocg_ids))
objs.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1191 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> /Properties << {props} >> >> >>')
objs.append(f'<< /Length {len(stream)} >>\nstream\n{stream}\nendstream')
objs.append('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
for l in layers: objs.append(f'<< /Type /OCG /Name ({l}) >>')

pdf = '%PDF-1.5\n'; offs = []
for i, o in enumerate(objs):
    offs.append(len(pdf)); pdf += f'{i + 1} 0 obj\n{o}\nendobj\n'
x = len(pdf)
pdf += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n' + ''.join(f'{o:010d} 00000 n \n' for o in offs)
pdf += f'trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sample-terminal.pdf')
open(path, 'wb').write(pdf.encode('latin-1'))
print('wrote', path)
