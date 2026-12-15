# index.html の importmap を作り直す(2026-12-15)。版の印(?v=)を上げたら、または src に js を足したら実行する
# 使い方: python scripts/make-importmap.py
import json, os, re
html = open('index.html', encoding='utf-8').read()
v = re.search(r'src="src/main\.js\?v=(\w+)"', html).group(1)
files = sorted(os.path.join(d, f).replace('\\', '/') for d, _, fs in os.walk('src') for f in fs if f.endswith('.js'))
body = json.dumps({'imports': {f'./{f}': f'./{f}?v={v}' for f in files}}, ensure_ascii=False, indent=1)
tag = f'<script type="importmap">\n{body}\n  </script>'
if '<script type="importmap">' in html:
    html = re.sub(r'<script type="importmap">[\s\S]*?</script>', lambda _: tag, html)
else:
    html = html.replace('  <script type="module" src="src/main.js', f'  {tag}\n  <script type="module" src="src/main.js', 1)
open('index.html', 'w', encoding='utf-8').write(html)
print(len(files), 'modules, v =', v)
