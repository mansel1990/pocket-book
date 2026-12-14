"""Solid Lagoon icons so the Android project has the files Expo expects."""
import struct
import zlib
from pathlib import Path

def chunk(tag: bytes, data: bytes) -> bytes:
    return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

def png(size: int, paint) -> bytes:
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            row.extend(paint(x, y, size))
        rows.append(b'\x00' + bytes(row))
    raw = b''.join(rows)
    ihdr = struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')

def inside_round(x, y, size, radius):
    if radius <= x < size - radius and radius <= y < size - radius:
        return True
    corners = [(radius, radius), (size - radius - 1, radius), (radius, size - radius - 1), (size - radius - 1, size - radius - 1)]
    if radius <= x < size - radius or radius <= y < size - radius:
        return True
    return any((x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2 for cx, cy in corners)

SEA = (30, 143, 116)
INK = (15, 35, 38)
WHITE = (255, 255, 255)

def icon(x, y, size):
    if not inside_round(x, y, size, int(size * 0.22)):
        return SEA
    # Pocket: dark body, white card in the lower half.
    left, right = int(size * 0.28), int(size * 0.72)
    top, bottom = int(size * 0.22), int(size * 0.78)
    if left <= x <= right and top <= y <= bottom:
        if y >= int(size * 0.52):
            return WHITE
        return INK
    return SEA

out = Path(__file__).resolve().parents[1] / 'app' / 'assets'
out.mkdir(parents=True, exist_ok=True)
data = png(1024, icon)
for name in ('icon.png', 'adaptive-icon.png', 'splash-icon.png'):
    (out / name).write_bytes(data)
print('wrote', out)
