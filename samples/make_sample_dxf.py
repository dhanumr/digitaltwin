"""Writes samples/sample-terminal.dxf: a small made-up container terminal drawing for trying the CAD import.

Layers: QUAY-APRON (paved area), A-BLDG (buildings, incl. a rounded one and tanks), YARD-BLOCKS,
ROAD-MARKINGS (lines), FENCE (open polyline), plus TEXT and a block reference that the importer skips.
Units: metres ($INSUNITS = 6). Y points north; the quay is along the south edge.
"""
import math, os

out = []
def pair(code, value): out.extend([str(code), str(value)])

def lwpoly(layer, pts, closed=True, bulges=None):
    pair(0, 'LWPOLYLINE'); pair(8, layer); pair(90, len(pts)); pair(70, 1 if closed else 0)
    for i, (x, y) in enumerate(pts):
        pair(10, f'{x:.3f}'); pair(20, f'{y:.3f}')
        if bulges and bulges[i]: pair(42, f'{bulges[i]:.6f}')

def rect(layer, x, y, w, h): lwpoly(layer, [(x, y), (x + w, y), (x + w, y + h), (x, y + h)])

pair(0, 'SECTION'); pair(2, 'HEADER'); pair(9, '$ACADVER'); pair(1, 'AC1015'); pair(9, '$INSUNITS'); pair(70, 6); pair(0, 'ENDSEC')
pair(0, 'SECTION'); pair(2, 'TABLES'); pair(0, 'TABLE'); pair(2, 'LAYER')
for name, color in [('QUAY-APRON', 8), ('A-BLDG', 7), ('YARD-BLOCKS', 2), ('ROAD-MARKINGS', 2), ('FENCE', 3), ('TEXT', 7)]:
    pair(0, 'LAYER'); pair(2, name); pair(70, 0); pair(62, color); pair(6, 'CONTINUOUS')
pair(0, 'ENDTAB'); pair(0, 'ENDSEC')
pair(0, 'SECTION'); pair(2, 'ENTITIES')

rect('QUAY-APRON', 0, 0, 1000, 45)                                     # wharf apron along the south edge
for r in range(4):                                                     # 4 rows x 7 yard blocks
    for c in range(7):
        rect('YARD-BLOCKS', 40 + c * 135, 80 + r * 50, 110, 22)
rect('A-BLDG', 120, 300, 70, 26)                                       # admin building
rect('A-BLDG', 760, 295, 90, 34)                                       # workshop
lwpoly('A-BLDG', [(450, 300), (520, 300), (520, 330), (450, 330)], bulges=[0, 0.4, 0, 0.4])   # building with rounded ends
for i in range(3):                                                     # fuel tanks (circles)
    pair(0, 'CIRCLE'); pair(8, 'A-BLDG'); pair(10, 600 + i * 25); pair(20, 315); pair(40, 9)
# gate house as an old-style POLYLINE with VERTEX entities
pair(0, 'POLYLINE'); pair(8, 'A-BLDG'); pair(66, 1); pair(70, 1)
for x, y in [(300, 335), (340, 335), (340, 350), (300, 350)]:
    pair(0, 'VERTEX'); pair(8, 'A-BLDG'); pair(10, x); pair(20, y)
pair(0, 'SEQEND')
for y in (60, 272):                                                    # main roads
    pair(0, 'LINE'); pair(8, 'ROAD-MARKINGS'); pair(10, 10); pair(20, y); pair(11, 990); pair(21, y)
for c in range(8):
    x = 25 + c * 135
    pair(0, 'LINE'); pair(8, 'ROAD-MARKINGS'); pair(10, x); pair(20, 60); pair(11, x); pair(21, 272)
lwpoly('FENCE', [(0, 45), (0, 360), (1000, 360), (1000, 45)], closed=False)
pair(0, 'ARC'); pair(8, 'ROAD-MARKINGS'); pair(10, 500); pair(20, 290); pair(40, 15); pair(50, 0); pair(51, 180)
pair(0, 'TEXT'); pair(8, 'TEXT'); pair(10, 500); pair(20, 20); pair(40, 5); pair(1, 'SAMPLE TERMINAL')
pair(0, 'INSERT'); pair(8, 'A-BLDG'); pair(2, 'NORTH_ARROW'); pair(10, 980); pair(20, 340)
pair(0, 'ENDSEC'); pair(0, 'EOF')

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sample-terminal.dxf')
with open(path, 'w', newline='\r\n') as f: f.write('\n'.join(out) + '\n')
print('wrote', path)
