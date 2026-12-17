"""Agent 10 design tooling (UX10.3). Not production code; standard library only.

A tiny flow-layout helper for static reMarkable 2 page prototypes (447.3 x 596.4 pt, 36 pt margins).
Text widths are the same estimates the validator uses (0.47 em regular, 0.53 em bold, 0.6 em Courier),
so wrapped lines stay inside the content width by that estimate. These are design pictures, not renderer output.
"""
import os
from xml.sax.saxutils import escape

W, H, M = 447.3, 596.4, 36
CW = W - 2 * M
INK, DARK, MID, LIGHT = '#000000', '#595959', '#999999', '#e6e6e6'
SANS = 'Helvetica, Arial, sans-serif'
MONO = "Courier, 'Courier New', monospace"
HAND = 'cursive'
DISCLAIMER = ('Agent 10 static design prototype. Synthetic content only. Not production output, '
              'not a functioning control, no device integration.')


def r(v):
    return f'{v:.2f}'.rstrip('0').rstrip('.')


def est(s, size, bold=False, mono=False):
    k = 0.6 if mono else 0.53 if bold else 0.47
    return len(s) * size * k


def wrap(s, size, width, bold=False, mono=False):
    out, cur = [], ''
    for word in s.split(' '):
        cand = (cur + ' ' + word).strip()
        if cur and est(cand, size, bold, mono) > width:
            out.append(cur)
            cur = word
        else:
            cur = cand
    if cur:
        out.append(cur)
    return out


class Page:
    def __init__(self, title, kicker, doc_title, meta, spec, page_no=1, pages=1, footer=None):
        self.parts, self.y = [], 0.0
        self.title, self.spec = title, spec
        self.page_no, self.pages = page_no, pages
        self.footer = footer or 'AI-generated · your notebook is unchanged'
        if kicker is None:          # bare page: the caller draws its own header (annotated copies)
            return
        self.text(M, 34, kicker, 8, fill=DARK, extra='letter-spacing="0.6"')
        self.text(W - M, 34, f'Page {page_no} of {pages}', 8, anchor='end', fill=DARK)
        self.text(M, 60, kicker, 8.5, fill=DARK, extra='letter-spacing="0.6"')
        self.y = 60
        for ln in wrap(doc_title, 15, CW, bold=True):
            self.y += 19
            self.text(M, self.y, ln, 15, bold=True)
        self.y += 15
        self.text(M, self.y, meta, 8.5, fill=DARK)
        self.y += 9
        self.line(M, self.y, W - M, self.y, 1)
        self.y += 6

    # primitives ------------------------------------------------------------
    def text(self, x, y, s, size=10.5, anchor='start', fill=INK, bold=False, italic=False, family=None, extra=''):
        a = f' text-anchor="{anchor}"' if anchor != 'start' else ''
        b = ' font-weight="bold"' if bold else ''
        i = ' font-style="italic"' if italic else ''
        f = f' font-family="{family}"' if family else ''
        fl = f' fill="{fill}"' if fill != INK else ''
        e = f' {extra}' if extra else ''
        self.parts.append(f'<text x="{r(x)}" y="{r(y)}" font-size="{size}"{fl}{a}{b}{i}{f}{e}>{escape(s)}</text>')

    def line(self, x1, y1, x2, y2, w=0.5, stroke=INK, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ''
        self.parts.append(f'<line x1="{r(x1)}" y1="{r(y1)}" x2="{r(x2)}" y2="{r(y2)}" stroke="{stroke}" stroke-width="{w}"{d}/>')

    def rect(self, x, y, w, h, stroke=INK, sw=1, dash=None, fill='none'):
        d = f' stroke-dasharray="{dash}"' if dash else ''
        s = f' stroke="{stroke}" stroke-width="{sw}"' if stroke != 'none' else ''
        self.parts.append(f'<rect x="{r(x)}" y="{r(y)}" width="{r(w)}" height="{r(h)}" fill="{fill}"{s}{d}/>')

    def raw(self, s):
        self.parts.append(s)

    # flow blocks ----------------------------------------------------------
    def gap(self, h=8):
        self.y += h

    def label(self, s, size=8, fill=INK):
        if any(ch in s for ch in '=<>²³√±'):
            raise SystemExit(f'label() upper-cases its text; put maths in para(): {s!r}')
        self.y += 14
        self.text(M, self.y, s.upper(), size, fill=fill, bold=True, extra='letter-spacing="0.4"')
        self.y += 3

    def heading(self, s, size=12):
        self.y += size + 8
        self.text(M, self.y, s, size, bold=True)
        self.y += 2

    def para(self, s, size=10.5, x=M, width=None, fill=INK, bold=False, italic=False, lead=None, family=None):
        width = width or (W - M - x)
        lead = lead or size * 1.38
        for ln in wrap(s, size, width, bold, family == MONO):
            self.y += lead
            self.text(x, self.y, ln, size, fill=fill, bold=bold, italic=italic, family=family)
        self.y += 2

    def bullets(self, items, size=10, x=M + 10):
        for it in items:
            lines = wrap(it, size, W - M - x - 10)
            for k, ln in enumerate(lines):
                self.y += size * 1.4
                if k == 0:
                    self.text(x - 9, self.y, '•', size)
                self.text(x, self.y, ln, size)
        self.y += 3

    def rule(self, stroke=MID, w=0.5):
        self.y += 8
        self.line(M, self.y, W - M, self.y, w, stroke)

    def rows(self, rows, cols, size=9, head=None, bold_first=True):
        """Simple table: cols = list of x offsets (relative to M); cells wrap within their column."""
        edges = cols + [CW]
        if head:
            self.y += size + 6
            for c, h in enumerate(head):
                self.text(M + cols[c], self.y, h.upper(), 8, bold=True, extra='letter-spacing="0.3"')
            self.y += 4
            self.line(M, self.y, W - M, self.y, 1)
        for row in rows:
            cells = [wrap(cell, size, edges[c + 1] - edges[c] - 8, bold_first and c == 0) for c, cell in enumerate(row)]
            n = max(len(c) for c in cells)
            top = self.y
            for c, cell in enumerate(cells):
                for k, ln in enumerate(cell):
                    self.text(M + cols[c], top + (k + 1) * size * 1.35 + 2, ln, size, bold=bold_first and c == 0)
            self.y = top + n * size * 1.35 + 7
            self.line(M, self.y, W - M, self.y, 0.5, MID)

    def box(self, draw, dash=None, sw=1, pad=10, tag=None, stroke=INK):
        """Frame the blocks drawn by draw(page) with a box sized to them."""
        top = self.y + 6
        self.y = top + (4 if tag else 0)
        if tag:
            self.y += 10
            self.text(M + pad, self.y, tag.upper(), 8, bold=True, extra='letter-spacing="0.4"')
        draw(self)
        self.y += pad - 2
        self.rect(M, top, CW, self.y - top, stroke=stroke, sw=sw, dash=dash)
        self.y += 2

    def example(self, lines, caption='Example — printed, not a command', x=M + 20):
        """A printed picture of handwriting: grey, cursive, dash [6 2] frame, labelled (ACTIVATION-SECURITY-UX §5)."""
        top = self.y + 8
        y = top + 4
        for ln in lines:
            y += 16
            self.text(x + 10, y, ln, 12, fill=DARK, family=HAND)
        h = y - top + 10
        wbox = max(est(l, 12) for l in lines) + 30
        self.rect(x, top, wbox, h, stroke=DARK, sw=1, dash='6 2')
        self.text(x + wbox + 10, top + 14, caption, 8.5, fill=DARK, italic=True)
        self.y = top + h + 4

    def finish(self, path):
        foot_y = H - 22
        self.line(M, foot_y - 14, W - M, foot_y - 14, 0.5, MID)
        self.text(M, foot_y, f'{self.footer} · Page {self.page_no} of {self.pages}', 8, fill=DARK)
        if self.y > foot_y - 18:
            raise SystemExit(f'{os.path.basename(path)}: content overflows into the footer (y={self.y:.1f})')
        body = '\n'.join(self.parts)
        s = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 447.3 596.4" width="447.3" height="596.4">\n'
             f'<!-- {DISCLAIMER} Spec: {self.spec} -->\n'
             f'<title>{escape(self.title)}</title>\n<rect x="0" y="0" width="447.3" height="596.4" fill="#ffffff"/>\n'
             f'<g font-family="{SANS}">\n{body}\n</g>\n</svg>\n')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(s)
