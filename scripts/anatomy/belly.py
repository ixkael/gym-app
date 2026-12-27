"""Keeps the rectus abdominis straight between the pubic bone and the edge of the ribs when the trunk curls. Run once after feet.py: python -I belly.py <folder>
Rewrites which segment each vertex of the muscle follows in body.bin, and adds the segment 'belly' to body.json; shapes stay as they are."""
import json, sys
import numpy as np
D = sys.argv[1]; b = json.load(open(f'{D}/body.json')); raw = bytearray(open(f'{D}/body.bin', 'rb').read()); n = b['vertices']
if 'belly' in b['segments']: sys.exit('the rectus already has its own segment')
if 'kneecap' not in b['segments']: sys.exit('run feet.py first')
o = b['indices'] * 4; q = np.frombuffer(raw, '<u2', n * 3, o).reshape(-1, 3); o += n * 6; o += (4 - o % 4) % 4; o += n * 4
w = np.frombuffer(raw, 'u1', n * 4, o).reshape(-1, 4); k = np.frombuffer(raw, 'u1', n * 4, o + n * 4).reshape(-1, 4)  # both write into raw
lo, hi = np.array(b['lo']), np.array(b['hi']); p = lo + q / 65535 * (hi - lo)
a = next(x for x in b['parts'] if x['id'] == 'rectus abdominis'); r = np.arange(a['first'], a['first'] + a['verts']); y = p[r, 1]
EDGE = 1.10  # the edge of the ribs in front; above it the muscle lies on the rib cartilages
pubis = p[r][y < y.min() + 0.015].mean(0); edge = p[r][np.abs(y - EDGE) < 0.012].mean(0)
step = lambda v: (lambda t: t * t * (3 - 2 * t))(np.clip(v, 0, 1)); up = step((y - pubis[1]) / 0.03); top = step((y - EDGE + 0.03) / 0.06)
W = np.round(np.c_[(1 - up), up * (1 - top), top] * 255).astype(int); W[:, 1] = 255 - W[:, 0] - W[:, 2]
w[r] = np.c_[W, 0 * y.astype(int)]; k[r] = [b['segments'].index('pelvis'), len(b['segments']), b['segments'].index('thorax'), 0]
assert (w.astype(int).sum(1) == 255).all()
b['joints'].update(pubis=pubis.round(5).tolist(), ribEdge=edge.round(5).tolist()); b['segments'].append('belly')
open(f'{D}/body.bin', 'wb').write(raw); json.dump(b, open(f'{D}/body.json', 'w')); print('rectus from', pubis.round(3), 'to', edge.round(3))
