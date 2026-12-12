"""仮のアプリアイコンを作る(標準ライブラリだけ)。使い方: python scripts/make-icons.py"""
import struct, zlib, os

BG = (21, 27, 51)
GOLD = (255, 184, 0)
ORANGE = (224, 90, 0)

def pixel(x, y, n):
    # 中心からの距離で、金のひし形の中にオレンジのひし形
    cx = cy = (n - 1) / 2
    d = (abs(x - cx) + abs(y - cy)) / n
    if d < 0.20: return ORANGE
    if d < 0.36: return GOLD
    return BG

def png(n, path):
    raw = b''.join(b'\x00' + b''.join(bytes(pixel(x, y, n)) for x in range(n)) for y in range(n))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 2, 0, 0, 0)) \
        + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f: f.write(data)

out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'icons')
os.makedirs(out, exist_ok=True)
for n, name in [(192, 'icon-192.png'), (512, 'icon-512.png'), (180, 'apple-touch-icon.png')]:
    png(n, os.path.join(out, name))
print('ok')
