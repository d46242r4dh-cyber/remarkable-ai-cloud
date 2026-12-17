"""Agent 10 design tooling (UX10.2 sections D, E, F). Not production code; standard library only.

Writes the advanced-subject reference SVG pages to prototypes/agent10/advanced-subjects/.
Each page shows a figure that Agent 2's renderer cannot draw yet (a proposed addition), drawn to the
exact geometry in docs/agent10/SMART-PHYSICS-ADVANCED-DESIGN.md and ADVANCED-BIOLOGY-DESIGN.md.

    python3 prototypes/agent10/tools/build-subject-svgs.py
"""
import math
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'advanced-subjects')
FONT = 'Helvetica, Arial, sans-serif'
INK, DARK, MID, LIGHT = '#000000', '#595959', '#999999', '#e6e6e6'


def r(v):
    return f'{v:.2f}'.rstrip('0').rstrip('.')


def text(x, y, s, size=9, anchor='start', fill=INK, extra=''):
    a = f' text-anchor="{anchor}"' if anchor != 'start' else ''
    e = f' {extra}' if extra else ''
    return f'<text x="{r(x)}" y="{r(y)}" font-size="{size}" fill="{fill}"{a}{e}>{s}</text>\n'


def line(x1, y1, x2, y2, w=1.25, stroke=INK, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ''
    return f'<line x1="{r(x1)}" y1="{r(y1)}" x2="{r(x2)}" y2="{r(y2)}" stroke="{stroke}" stroke-width="{w}"{d}/>\n'


def head(x, y, ux, uy, size=6, fill=INK):
    """Filled arrowhead with its tip at (x, y), pointing along unit vector (ux, uy)."""
    bx, by = x - ux * size, y - uy * size
    px, py = -uy * size * 0.45, ux * size * 0.45
    return f'<polygon points="{r(x)},{r(y)} {r(bx + px)},{r(by + py)} {r(bx - px)},{r(by - py)}" fill="{fill}"/>\n'


def arrow(x1, y1, x2, y2, w=1.25, stroke=INK, dash=None, size=6):
    L = math.hypot(x2 - x1, y2 - y1)
    ux, uy = (x2 - x1) / L, (y2 - y1) / L
    return line(x1, y1, x2 - ux * size * 0.8, y2 - uy * size * 0.8, w, stroke, dash) + head(x2, y2, ux, uy, size, stroke)


def dimension(x1, y1, x2, y2, label, side=-1, off=0, size=8.5):
    """Dimension line with arrowheads at both ends and extension ticks; label at the midpoint."""
    L = math.hypot(x2 - x1, y2 - y1)
    ux, uy = (x2 - x1) / L, (y2 - y1) / L
    nx, ny = -uy * side, ux * side
    s = line(x1 + ux * 4, y1 + uy * 4, x2 - ux * 4, y2 - uy * 4, 0.75)
    s += head(x1, y1, -ux, -uy, 5) + head(x2, y2, ux, uy, 5)
    for (px, py) in ((x1, y1), (x2, y2)):
        s += line(px - nx * 4, py - ny * 4, px + nx * 4, py + ny * 4, 0.5)
    mx, my = (x1 + x2) / 2 + nx * (10 + off), (y1 + y2) / 2 + ny * (10 + off) + 3
    s += text(mx, my, label, size, 'middle', extra='font-weight="bold"')
    return s


def page(name, title, kicker, doc_title, meta, cls, body, spec):
    s = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 447.3 596.4" width="447.3" height="596.4">\n'
         f'<!-- Agent 10 static design prototype. Synthetic content only. Not production output, not a functioning control, no device integration. Spec: {spec} -->\n'
         f'<title>{title}</title>\n<rect x="0" y="0" width="447.3" height="596.4" fill="#ffffff"/>\n'
         f'<g font-family="{FONT}">\n')
    s += text(36, 34, kicker, 8, fill=DARK, extra='letter-spacing="0.6"')
    s += text(411.3, 34, 'Page 1 of 1', 8, 'end', fill=DARK)
    s += text(36, 58, kicker, 8.5, fill=DARK, extra='letter-spacing="0.6"')
    s += text(36, 78, doc_title, 15, extra='font-weight="bold"')
    s += text(36, 92, meta, 8.5, fill=DARK)
    s += f'<rect x="36" y="99" width="375.3" height="15" fill="{LIGHT}"/>\n'
    s += text(42, 109.5, cls, 8, extra='font-weight="bold"')
    s += line(36, 121, 411.3, 121, 1)
    s += body
    s += line(36, 562, 411.3, 562, 0.5, MID)
    s += text(36, 576, 'Page 1 of 1 · Interim AI response; your original notes are unchanged.', 8, fill=DARK)
    s += '</g>\n</svg>\n'
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as f:
        f.write(s)


def label_block(y, lines_, size=9, fill=INK, x=36, lead=12):
    return ''.join(text(x, y + i * lead, t, size, fill=fill) for i, t in enumerate(lines_))


def source(y, s):
    return text(36, y, s, 8, fill=DARK, extra='font-style="italic"')


# ── E01 incline ──────────────────────────────────────────────────────────────────────────────
def e01():
    ang = math.radians(30)
    ox, oy, base = 70.0, 410.0, 300.0                 # bottom-left corner of the slope
    tx, ty = ox + base, oy - base * math.tan(ang)    # top of slope, right angle below it
    b = ''
    b += text(36, 140, 'YOUR QUESTION (AS READ)', 8, extra='font-weight="bold" letter-spacing="0.4"')
    b += text(48, 154, '5.0 kg block at rest on a 30 degree slope. Draw the forces.', 9.5, extra="font-family=\"Courier, 'Courier New', monospace\"")
    b += text(36, 176, 'Free-body diagram', 11, extra='font-weight="bold"')
    b += source(188, 'Verified by the calculation engine · includes rounded or approximate values')
    # ground, hatch, slope
    b += line(50, oy, 400, oy, 1.25)
    for hx in range(56, 400, 12):
        b += line(hx, oy, hx - 6, oy + 7, 0.5, MID)
    b += f'<polygon points="{r(ox)},{r(oy)} {r(tx)},{r(oy)} {r(tx)},{r(ty)}" fill="{LIGHT}" stroke="{INK}" stroke-width="1.25"/>\n'
    b += f'<polyline points="{r(tx - 9)},{r(oy)} {r(tx - 9)},{r(oy - 9)} {r(tx)},{r(oy - 9)}" fill="none" stroke="{INK}" stroke-width="0.5"/>\n'
    ar = 40
    b += f'<path d="M {r(ox + ar)} {r(oy)} A {ar} {ar} 0 0 0 {r(ox + ar * math.cos(ang))} {r(oy - ar * math.sin(ang))}" fill="none" stroke="{INK}" stroke-width="0.75"/>\n'
    b += text(ox + ar + 6, oy - 6, '30°', 9)
    # block resting on the slope
    d = 150.0
    px, py = ox + d * math.cos(ang), oy - d * math.sin(ang)
    nx, ny = -math.sin(ang), -math.cos(ang)            # outward normal (SVG coordinates)
    cx, cy = px + nx * 14, py + ny * 14
    b += f'<g transform="translate({r(cx)} {r(cy)}) rotate(-30)"><rect x="-22" y="-14" width="44" height="28" fill="#ffffff" stroke="{INK}" stroke-width="1"/></g>\n'
    b += f'<circle cx="{r(cx)}" cy="{r(cy)}" r="1.6" fill="{INK}"/>\n'
    k = 1.5                                           # points per newton
    W, N, f = 49.1, 42.5, 24.5
    def vec(deg, mag):
        a = math.radians(deg)
        return cx + math.cos(a) * mag * k, cy - math.sin(a) * mag * k
    wx, wy = vec(270, W); b += arrow(cx, cy, wx, wy)
    b += text(wx + 5, wy - 1, 'W = 49.1 N', 9, extra='font-weight="bold"')
    nx2, ny2 = vec(120, N); b += arrow(cx, cy, nx2, ny2)
    b += f'<text x="{r(nx2 - 8)}" y="{r(ny2 - 4)}" font-size="9" text-anchor="end" font-weight="bold">F<tspan font-size="8" dy="2.5">N</tspan><tspan dy="-2.5"> = 42.5 N</tspan></text>\n'
    fx, fy = vec(30, f); b += arrow(cx, cy, fx, fy)
    b += text(fx - 4, fy - 9, 'f = 24.5 N', 9, extra='font-weight="bold"')
    # components of the weight (dashed grey, thinner, labelled as components)
    p1x, p1y = vec(210, W * math.sin(ang)); b += arrow(cx, cy, p1x, p1y, 0.75, DARK, '5 3', 5)
    b += text(p1x - 4, p1y + 12, 'W sin 30° = 24.5 N', 8.5, 'end', fill=DARK)
    p2x, p2y = vec(300, W * math.cos(ang)); b += arrow(cx, cy, p2x, p2y, 0.75, DARK, '5 3', 5)
    b += text(p2x + 6, p2y + 6, 'W cos 30° = 42.5 N', 8.5, fill=DARK)
    b += text(36, 440, 'Solid arrows: forces, length proportional to size (1.5 pt per newton).', 8.5, fill=DARK)
    b += text(36, 452, 'Dashed grey arrows: parts of the weight along and into the slope (not extra forces).', 8.5, fill=DARK)
    b += f'<rect x="36" y="464" width="375.3" height="86" fill="none" stroke="{INK}" stroke-width="1.25"/>\n'
    b += text(46, 479, 'FINAL ANSWER', 8, extra='font-weight="bold" letter-spacing="0.4"')
    b += label_block(494, ['Weight 49.1 N straight down; normal force 42.5 N at right angles to', 'the slope; friction 24.5 N up the slope. Friction balances the part of', 'the weight along the slope, so the block stays at rest.'], 9.5, x=46, lead=13)
    b += text(46, 540, 'Assumptions: g = 9.81 m/s²; the block is at rest.', 8.5, fill=DARK, extra='font-style="italic"')
    page('E01-incline.svg', 'Prototype E01 · Block on an inclined plane (P-INCLINE)', 'SMART PHYSICS · DIAGRAM',
         'Forces on a block on a slope', 'Response to page 10 · 15 Dec 2026, 16:10',
         'CLASS: Proposed renderer addition P-INCLINE — design target, not current output', b,
         'docs/agent10/SMART-PHYSICS-ADVANCED-DESIGN.md §2.2')


# ── E02 pulley (future capability) ──────────────────────────────────────────────────────────
def e02():
    b = ''
    b += f'<rect x="36" y="130" width="375.3" height="44" fill="none" stroke="{INK}" stroke-width="1" stroke-dasharray="3 2"/>\n'
    b += text(46, 146, 'NOT SUPPORTED YET', 8, extra='font-weight="bold" letter-spacing="0.4"')
    b += text(46, 162, 'Pulley systems are not solved today. This page shows the planned layout only.', 9.5)
    cx, cy, rad = 224.0, 214.0, 22.0
    b += line(150, 186, 298, 186, 2)
    for hx in range(154, 298, 10):
        b += line(hx, 186, hx + 6, 180, 0.5, MID)
    b += line(cx, 186, cx, cy, 1.25)
    b += f'<circle cx="{r(cx)}" cy="{r(cy)}" r="{r(rad)}" fill="{LIGHT}" stroke="{INK}" stroke-width="1.25"/>\n'
    b += f'<circle cx="{r(cx)}" cy="{r(cy)}" r="2" fill="{INK}"/>\n'
    ax, bx = cx - rad, cx + rad
    b += line(ax, cy, ax, 340, 1)
    b += line(bx, cy, bx, 300, 1)
    b += f'<rect x="{r(ax - 25)}" y="340" width="50" height="50" fill="#ffffff" stroke="{INK}" stroke-width="1.25"/>\n'
    b += text(ax, 369, 'A · 3.0 kg', 8.5, 'middle')
    b += f'<rect x="{r(bx - 20)}" y="300" width="40" height="40" fill="#ffffff" stroke="{INK}" stroke-width="1.25"/>\n'
    b += text(bx, 324, 'B · 2.0 kg', 8.5, 'middle')
    # tension (up) and weight (down) on each mass, drawn from the block edges
    b += arrow(ax - 14, 340, ax - 14, 296); b += text(ax - 18, 300, 'T', 9.5, 'end', extra='font-weight="bold"')
    b += arrow(ax, 390, ax, 450); b += text(ax + 6, 452, 'W = 29.4 N', 9, extra='font-weight="bold"')
    b += arrow(bx + 14, 300, bx + 14, 262); b += text(bx + 18, 266, 'T', 9.5, extra='font-weight="bold"')
    b += arrow(bx, 340, bx, 380); b += text(bx + 6, 384, 'W = 19.6 N', 9, extra='font-weight="bold"')
    # acceleration: hollow grey arrows set apart from forces
    b += arrow(ax - 52, 350, ax - 52, 392, 2.5, MID, None, 8); b += text(ax - 58, 376, 'a', 10, 'end', fill=DARK, extra='font-style="italic"')
    b += arrow(bx + 52, 340, bx + 52, 298, 2.5, MID, None, 8); b += text(bx + 58, 322, 'a', 10, fill=DARK, extra='font-style="italic"')
    b += text(36, 480, 'Black arrows: forces. Thick grey arrows: direction of acceleration (not forces).', 8.5, fill=DARK)
    b += text(36, 492, 'The rope and pulley are assumed light and frictionless; tension is the same on both sides.', 8.5, fill=DARK)
    b += text(36, 516, 'What I can do today: one object with forces along a line or on a slope,', 9.5)
    b += text(36, 529, 'projectiles, circuits, momentum and energy.', 9.5)
    b += source(548, 'Calculation engine: no result (nothing was invented)')
    page('E02-pulley.svg', 'Prototype E02 · Two masses over a pulley (future capability)', 'SMART PHYSICS · NOT SUPPORTED YET',
         'A pulley system', 'Response to page 10 · 15 Dec 2026, 16:15',
         'CLASS: Future capability — layout only; the engine does not solve pulleys', b,
         'docs/agent10/SMART-PHYSICS-ADVANCED-DESIGN.md §2.3')


# ── E03 energy bars (P-BAR-CHART) ───────────────────────────────────────────────────────────
def e03():
    b = '<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' \
        f'<line x1="0" y1="0" x2="0" y2="6" stroke="{INK}" stroke-width="1"/></pattern></defs>\n'
    b += text(36, 140, 'Energy stores of a 2.0 kg ball dropped from 5.0 m', 11, extra='font-weight="bold"')
    b += source(152, 'Verified by the calculation engine · includes rounded or approximate values')
    x0, x1, y0, y1 = 86.0, 400.0, 400.0, 180.0       # axes box; y0 is the zero line
    k = (y0 - y1) / 100.0
    b += line(x0, y0, x1, y0, 1); b += line(x0, y0, x0, y1 - 6, 1)
    for v in range(0, 101, 25):
        y = y0 - v * k
        b += line(x0 - 4, y, x0, y, 0.75)
        b += text(x0 - 7, y + 3, str(v), 8.5, 'end')
        if v:
            b += line(x0, y, x1, y, 0.5, LIGHT)
    b += f'<text x="48" y="290" font-size="9" text-anchor="middle" transform="rotate(-90 48 290)">energy (J)</text>\n'
    tot = y0 - 98 * k
    b += line(x0, tot, x1, tot, 0.75, DARK, '6 2')
    groups = [('Top', 98, 0), ('Middle', 49, 49), ('Bottom', 0, 98)]
    for i, (name, g, kin) in enumerate(groups):
        gx = x0 + 40 + i * 100
        for j, (v, fill) in enumerate(((g, MID), (kin, 'url(#hatch)'))):
            bx = gx + j * 34
            h = v * k
            if h > 0:
                b += f'<rect x="{r(bx)}" y="{r(y0 - h)}" width="30" height="{r(h)}" fill="{fill}" stroke="{INK}" stroke-width="1"/>\n'
            b += text(bx + 15, y0 - h - 5 if h > 0 else y0 - 5, f'{v} J', 8.5, 'middle', extra='font-weight="bold"')
        b += text(gx + 32, y0 + 15, name, 9.5, 'middle')
    # key with words, not only texture
    b += f'<rect x="96" y="432" width="14" height="10" fill="{MID}" stroke="{INK}" stroke-width="1"/>\n'
    b += text(116, 441, 'Gravitational potential energy (solid grey)', 9)
    b += f'<rect x="96" y="450" width="14" height="10" fill="url(#hatch)" stroke="{INK}" stroke-width="1"/>\n'
    b += text(116, 459, 'Kinetic energy (diagonal lines)', 9)
    b += line(96, 473, 110, 473, 0.75, DARK, '6 2')
    b += text(116, 476, 'Total energy, 98 J (stays the same)', 9)
    b += text(36, 500, 'Energy moves from the gravitational store to the kinetic store as the ball', 9.5)
    b += text(36, 513, 'falls. The total stays 98 J because air resistance is ignored.', 9.5)
    b += text(36, 534, 'Fallback today: the same values as a table (fixture p06-energy).', 8.5, fill=DARK, extra='font-style="italic"')
    page('E03-energy-bars.svg', 'Prototype E03 · Energy bar chart (P-BAR-CHART)', 'SMART PHYSICS · SOLUTION',
         'Energy of a falling ball', 'Response to page 12 · 15 Dec 2026, 16:35',
         'CLASS: Proposed renderer addition P-BAR-CHART — design target, not current output', b,
         'docs/agent10/SMART-PHYSICS-ADVANCED-DESIGN.md §2.7')


# ── E04 wave with dimension lines (P-DIMENSION-LINE) ───────────────────────────────────────
def e04():
    b = text(36, 140, 'Wave diagram', 11, extra='font-weight="bold"')
    b += source(152, 'Verified by the calculation engine')
    x0, x1, yc = 70.0, 400.0, 300.0
    kx, ky = (x1 - x0) / 80.0, 15.0                   # points per cm
    b += line(x0, yc, x1 + 4, yc, 0.75); b += head(x1 + 8, yc, 1, 0, 5)
    b += line(x0, yc + 60, x0, yc - 80, 0.75)
    b += text((x0 + x1) / 2, yc + 90, 'position (cm)', 8.5, 'middle')
    b += f'<text x="50" y="{r(yc)}" font-size="8.5" text-anchor="middle" transform="rotate(-90 50 {r(yc)})">displacement (cm)</text>\n'
    for v in range(0, 81, 20):
        b += line(x0 + v * kx, yc, x0 + v * kx, yc + 4, 0.75)
        b += text(x0 + v * kx, yc + 76, str(v), 8.5, 'middle')
    pts = ' '.join(f'{r(x0 + i * 0.5 * kx)},{r(yc - 3 * math.sin(2 * math.pi * i * 0.5 / 40) * ky)}' for i in range(161))
    b += f'<polyline points="{pts}" fill="none" stroke="{INK}" stroke-width="1.5"/>\n'
    c1, c2 = x0 + 10 * kx, x0 + 50 * kx
    top = yc - 3 * ky
    b += line(c1, top - 2, c1, top - 30, 0.5, DARK); b += line(c2, top - 2, c2, top - 30, 0.5, DARK)
    b += dimension(c1, top - 24, c2, top - 24, 'wavelength λ = 40 cm', side=1, off=2)
    tr = x0 + 30 * kx
    b += dimension(tr, yc, tr, yc + 3 * ky, '', side=1)
    b += text(tr, yc + 3 * ky + 14, 'amplitude A = 3 cm', 8.5, 'middle', extra='font-weight="bold"')
    b += text(36, 410, 'Dimension lines have arrowheads at both ends and stop at thin extension lines.', 8.5, fill=DARK)
    b += text(36, 422, 'The amplitude is measured from the rest position (centre line), not trough to crest.', 8.5, fill=DARK)
    b += f'<rect x="36" y="440" width="375.3" height="56" fill="none" stroke="{INK}" stroke-width="1.25"/>\n'
    b += text(46, 455, 'FINAL ANSWER', 8, extra='font-weight="bold" letter-spacing="0.4"')
    b += text(46, 472, 'v = f λ = 5 Hz × 0.40 m = 2.0 m/s', 11)
    b += text(46, 487, 'Amplitude 3 cm; wavelength 40 cm.', 9, fill=DARK)
    b += text(36, 520, 'Fallback today: labelled marks on the graph (fixture p09-waves).', 8.5, fill=DARK, extra='font-style="italic"')
    page('E04-wave-dimensions.svg', 'Prototype E04 · Wave with dimension lines (P-DIMENSION-LINE)', 'SMART PHYSICS · EXPLANATION',
         'Wavelength, amplitude and wave speed', 'Response to page 14 · 15 Dec 2026, 16:50',
         'CLASS: Proposed renderer addition P-DIMENSION-LINE — design target, not current output', b,
         'docs/agent10/SMART-PHYSICS-ADVANCED-DESIGN.md §2.10')


# ── F01 animal cell (P-STRUCTURE) ──────────────────────────────────────────────────────────
def f01():
    b = text(36, 140, 'Reference (curated): an animal cell', 11, extra='font-weight="bold"')
    b += source(152, 'Curated reference (not AI-generated, not your course material, not verified)')
    cx, cy, rx, ry = 224.0, 290.0, 96.0, 104.0
    b += f'<ellipse cx="{r(cx)}" cy="{r(cy)}" rx="{r(rx)}" ry="{r(ry)}" fill="#ffffff" stroke="{INK}" stroke-width="1.5"/>\n'
    nxc, nyc = 206.0, 286.0
    b += f'<circle cx="{r(nxc)}" cy="{r(nyc)}" r="34" fill="{LIGHT}" stroke="{INK}" stroke-width="1.25"/>\n'
    b += f'<circle cx="{r(nxc + 8)}" cy="{r(nyc + 6)}" r="10" fill="{MID}" stroke="none"/>\n'
    # rough ER: curved parallel membranes with ribosome dots
    for i, off in enumerate((44, 52, 60)):
        b += f'<path d="M {r(nxc - 20)} {r(nyc + off)} Q {r(nxc + 10)} {r(nyc + off + 10)} {r(nxc + 40)} {r(nyc + off - 4)}" fill="none" stroke="{INK}" stroke-width="0.75"/>\n'
        for t in (0.15, 0.4, 0.65, 0.9):
            x = (1 - t) ** 2 * (nxc - 20) + 2 * (1 - t) * t * (nxc + 10) + t * t * (nxc + 40)
            y = (1 - t) ** 2 * (nyc + off) + 2 * (1 - t) * t * (nyc + off + 10) + t * t * (nyc + off - 4) - 2
            b += f'<circle cx="{r(x)}" cy="{r(y)}" r="1.3" fill="{INK}"/>\n'
    # mitochondria
    def mito(x, y, rot):
        s = f'<g transform="translate({r(x)} {r(y)}) rotate({rot})"><rect x="-20" y="-9" width="40" height="18" rx="9" fill="#ffffff" stroke="{INK}" stroke-width="1"/>'
        s += f'<polyline points="-14,4 -10,-5 -6,4 -2,-5 2,4 6,-5 10,4 14,-5" fill="none" stroke="{INK}" stroke-width="0.6"/></g>\n'
        return s
    b += mito(270, 228, -20) + mito(262, 352, 15)
    # Golgi: stacked arcs
    for i in range(4):
        b += f'<path d="M {r(266 + i * 4)} {r(276)} Q {r(286 + i * 4)} {r(292)} {r(266 + i * 4)} {r(308)}" fill="none" stroke="{INK}" stroke-width="1.2"/>\n'
    # free ribosomes
    for (x, y) in ((160, 220), (168, 232), (178, 214), (150, 340), (162, 352), (240, 214)):
        b += f'<circle cx="{x}" cy="{y}" r="1.3" fill="{INK}"/>\n'
    def lead(x1, y1, x2, y2, lines_, anchor):
        s = line(x1, y1, x2, y2, 0.5) + f'<circle cx="{r(x1)}" cy="{r(y1)}" r="1.4" fill="{INK}"/>\n'
        tx = x2 - 3 if anchor == 'end' else x2 + 3
        for i, t in enumerate(lines_):
            s += text(tx, y2 + 3 + i * 10.5, t, 9, anchor, extra='font-weight="bold"')
        return s
    b += lead(nxc - 22, nyc - 12, 118, 214, ['Nucleus'], 'end')
    b += lead(nxc + 8, nyc + 6, 118, 262, ['Nucleolus'], 'end')
    b += lead(cx - rx + 1, cy + 30, 118, 330, ['Cell', 'membrane'], 'end')
    b += lead(176, 360, 118, 398, ['Cytoplasm'], 'end')
    b += lead(150, 340, 118, 372, ['Ribosome'], 'end')
    b += lead(282, 223, 330, 200, ['Mitochon-', 'drion'], 'start')
    b += lead(278, 292, 330, 276, ['Golgi', 'apparatus'], 'start')
    b += lead(nxc + 30, nyc + 56, 330, 330, ['Rough', 'endoplasmic', 'reticulum'], 'start')
    b += text(36, 414, 'Not to scale. Shading: nucleus light grey, nucleolus mid grey; every part is also named.', 8.5, fill=DARK)
    b += text(36, 438, 'Described in words', 9, extra='font-weight="bold"')
    b += label_block(452, ['An oval cell membrane encloses the cytoplasm. Left of centre is the round nucleus with', 'a darker nucleolus. Below it are curved layers of rough endoplasmic reticulum dotted', 'with ribosomes. On the right are two bean-shaped mitochondria with folded inner', 'membranes and a stack of curved Golgi membranes. Free ribosomes are small dots.'], 9, lead=12)
    b += text(36, 512, 'Fallback today: an organelle and function table (fixture b01-cell-structures).', 8.5, fill=DARK, extra='font-style="italic"')
    b += text(36, 526, 'Curated content is labelled as curated; no teacher review or syllabus match is claimed.', 8.5, fill=DARK, extra='font-style="italic"')
    page('F01-animal-cell.svg', 'Prototype F01 · Labelled animal cell (P-STRUCTURE)', 'SMART BIOLOGY · EXPLANATION',
         'Organelles of an animal cell', 'Response to page 15 · 15 Dec 2026, 17:00',
         'CLASS: Proposed renderer addition P-STRUCTURE — design target, not current output', b,
         'docs/agent10/ADVANCED-BIOLOGY-DESIGN.md §3')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for fn in (e01, e02, e03, e04, f01):
        fn()
    print('wrote 5 advanced-subject pages')
