import pathlib

root = pathlib.Path('.')
pages = {
    'xd.html': 'devcenterx-theme.css',
    'new/index.html': '../devcenterx-theme.css',
    'cartera/index.html': '../devcenterx-theme.css',
    'toolx/index.html': '../devcenterx-theme.css',
    'devices/index.html': '../devcenterx-theme.css',
    'monitor/index.html': '../devcenterx-theme.css',
}
for rel, href in pages.items():
    p = root / rel
    raw = p.read_bytes().decode('utf-8-sig')
    if 'devcenterx-theme.css' in raw:
        continue
    nl = '\r\n' if '\r\n' in raw else '\n'
    tag = (
        f'  <meta name="theme-color" content="#0a0f16" media="(prefers-color-scheme: dark)">{nl}'
        f'  <meta name="theme-color" content="#eef1f4" media="(prefers-color-scheme: light)">{nl}'
        f'  <link rel="stylesheet" href="{href}">{nl}'
    )
    if '</head>' in raw:
        raw = raw.replace('</head>', tag + '</head>', 1)
    else:
        raw = raw.replace('<body>', '<body>' + nl + tag, 1)
    p.write_bytes(raw.encode('utf-8'))
    print('linked', rel)

p = root / 'index.html'
raw = p.read_bytes().decode('utf-8')
raw = raw.replace('background:#070a14; color:#94a3b8', 'background:#0a0f16; color:#9aa6b6')
raw = raw.replace('style="color:#ff8c1a;"', 'style="color:#ff6257;"')
p.write_bytes(raw.encode('utf-8'))
print('patched index.html palette')
