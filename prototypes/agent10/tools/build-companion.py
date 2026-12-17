"""Agent 10 design tooling (UX10.3 sections D, E, F, L, M, N). Not production code; standard library only.

Writes the static PC companion prototype pages to prototypes/agent10/companion/ with one shared shell:
the same left navigation of 12 areas on every page, the current area marked by bold text and a bar,
a narrow (< 720 px) top-list layout from companion.css, and every control labelled "illustration".

    python3 prototypes/agent10/tools/build-companion.py

No scripts, links, forms or inputs: controls are styled text. Synthetic data only.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import companion_pages  # noqa: E402  (page bodies, split out to keep this file short)

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'companion')
DISCLAIMER = ('Agent 10 static design prototype. Synthetic content only. Not production output, not a functioning control, '
              'no device integration.')

AREAS = [
    ('Overview', 'overview.html', ''),
    ('Device', 'device.html', 'connection, tablet'),
    ('Notebooks', 'notebooks.html', 'what the AI may read'),
    ('Review', 'review.html', 'recognition review'),
    ('Activity', 'activity.html', 'requests, pending responses'),
    ('Delivery', 'delivery.html', 'sent, check needed'),
    ('Security', 'security.html', 'locks, exam lock, backup'),
    ('Study', 'study.html', 'dashboard, cards, exams, planner'),
    ('Materials', 'materials.html', 'saved study materials'),
    ('Privacy', 'privacy.html', 'memory, deletion'),
    ('Resources', 'resources.html', 'memory, local model'),
    ('Help & diagnostics', 'help.html', 'setup, diagnostics, accessibility'),
]


def ctl(label, kind=''):
    cls = f'ctl {kind}'.strip()
    return f'<span class="{cls}">{label} <small>· illustration</small></span>'


def shell(area, title, spec, body, status='Locked', status_line='since 09:10 · by you on this PC', subnav=None):
    nav = []
    for name, href, sub in AREAS:
        cur = ' class="current"' if name == area else ''
        aria = ' aria-current="page"' if name == area else ''
        s = f'<span class="sub">{sub}</span>' if sub else ''
        nav.append(f'<li{cur}{aria}>{name}{s}</li>')
    sn = ''
    if subnav:
        sn = '<div class="subnav">' + ''.join(
            f'<span class="here">{n}</span>' if here else f'<span>{n}</span>' for n, here in subnav) + '</div>'
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<!-- {DISCLAIMER} Spec: {spec} -->
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PC companion · {title} (static illustration, UX10.3)</title>
<link rel="stylesheet" href="companion.css">
</head>
<body>
<div class="banner">Static design prototype (Agent 10, UX10.3). Synthetic data. Nothing on this page works or connects to anything; controls are pictures.</div>
<div class="shell">
<nav class="areas" aria-label="Areas">
<div class="product">AI Bridge</div>
<div class="status" role="status"><b>{'&#9679;' if status.startswith('Ready') else '&#9632;'} {status}</b><br><span class="muted">{status_line}</span></div>
<ul>
{chr(10).join(nav)}
</ul>
</nav>
<main>
{sn}
{body}
<footer>PC companion prototype · each page is a separate file · {title}</footer>
</main>
</div>
</body>
</html>
'''


def main(only):
    os.makedirs(OUT, exist_ok=True)
    for fn in companion_pages.PAGES:
        p = fn(ctl)
        if only and p['file'] not in only:
            continue
        html = shell(p['area'], p['title'], p['spec'], p['body'], p.get('status', 'Locked'),
                     p.get('status_line', 'since 09:10 · by you on this PC'), p.get('subnav'))
        with open(os.path.join(OUT, p['file']), 'w', encoding='utf-8') as f:
            f.write(html)
        print('wrote', p['file'])


if __name__ == '__main__':
    main(sys.argv[1:])
