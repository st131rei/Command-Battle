# index.html の importmap と precache.json を作り直し、sw.js の版もそろえる(2026-12-18)。
# 版の印(?v=)を上げたら、または src の js や先に置く画像を増減したら実行する
# 使い方: python scripts/make-importmap.py
import json, os, re
from pathlib import Path
html = open('index.html', encoding='utf-8').read()
v = re.search(r'src="src/main\.js\?v=(\w+)"', html).group(1)
files = sorted(os.path.join(d, f).replace('\\', '/') for d, _, fs in os.walk('src') for f in fs if f.endswith('.js'))
imports = {f'./{f}': f'./{f}?v={v}' for f in files}
body = json.dumps({'imports': imports}, ensure_ascii=False, indent=1)
tag = f'<script type="importmap">\n{body}\n  </script>'
if '<script type="importmap">' in html:
    html = re.sub(r'<script type="importmap">[\s\S]*?</script>', lambda _: tag, html)
else:
    html = html.replace('  <script type="module" src="src/main.js', f'  {tag}\n  <script type="module" src="src/main.js', 1)
# CSS の版の印も main.js にそろえる(2026-12-19: そろっていなくて、古い CSS が出ることがあった)
stylesheet = re.compile(r'(<link rel="stylesheet" href=")((?:css/)?[\w./-]+\.css)(?:\?v=[\w.-]+)?(")')
css_urls = [f'{m[2]}?v={v}' for m in stylesheet.finditer(html)]
html = stylesheet.sub(lambda m: f'{m[1]}{m[2]}?v={v}{m[3]}', html)
open('index.html', 'w', encoding='utf-8', newline='\n').write(html)
urls = ['./', 'index.html', 'manifest.webmanifest', *css_urls, *imports.values()]
for folder in ('assets/chars', 'assets/ui', 'assets/icons'):
    urls.extend(p.as_posix() for p in Path(folder).rglob('*') if p.is_file() and p.name != 'credits.txt')
with open('precache.json', 'w', encoding='utf-8', newline='\n') as out:
    out.write(json.dumps(sorted(urls), ensure_ascii=False, indent=2) + '\n')

sw = Path('sw.js').read_text(encoding='utf-8')
sw = re.sub(r"const VERSION = '[^']+';", f"const VERSION = '{v}';", sw, count=1)
with open('sw.js', 'w', encoding='utf-8', newline='\n') as out:
    out.write(sw)
print(len(files), 'modules, v =', v)
