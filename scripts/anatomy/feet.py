"""Gives the toes a hinge at the ball of the foot, keeps the Achilles tendon straight and the kneecap on the thigh bone. Run once after build.py: python -I feet.py <folder>
Rewrites which segment each vertex follows in body.bin, and adds the segments 'toes', 'cord' and 'kneecap' to body.json; shapes stay as they are."""
import json, sys
import numpy as np
D = sys.argv[1]; b = json.load(open(f'{D}/body.json')); raw = bytearray(open(f'{D}/body.bin', 'rb').read()); n = b['vertices']
if 'toes' in b['segments']: sys.exit('the toes already have a hinge')
FOOT, TOES = b['segments'].index('foot'), len(b['segments']); o = b['indices'] * 4
q = np.frombuffer(raw, '<u2', n * 3, o).reshape(-1, 3); o += n * 6; o += (4 - o % 4) % 4; o += n * 4
w = np.frombuffer(raw, 'u1', n * 4, o).reshape(-1, 4); k = np.frombuffer(raw, 'u1', n * 4, o + n * 4).reshape(-1, 4)  # both write into raw
lo, hi, ball, ankle = (np.array(v) for v in (b['lo'], b['hi'], b['joints']['toe'], b['joints']['ankle'])); p = lo + q / 65535 * (hi - lo)
ahead = (ball - ankle) * [1, 0, 1]; ahead /= np.linalg.norm(ahead); t = np.clip(((p - ball) @ ahead + 0.008) / 0.016, 0, 1); t = t * t * (3 - 2 * t); moved = 0
for i in np.flatnonzero(((w > 0) & (k == FOOT)).any(1) & (t > 0)):
    s = np.flatnonzero((k[i] == FOOT) & (w[i] > 0))[0]; part = int(round(int(w[i, s]) * t[i])); free = np.flatnonzero(w[i] == 0); moved += 1
    if part == w[i, s] or not len(free): k[i, s] = TOES if t[i] > 0.5 else FOOT
    else: w[i, s] -= part; w[i, free[0]] = part; k[i, free[0]] = TOES
# The Achilles tendon: a straight cord from the shin, about 11 cm above the ankle, to the heel bone.
CORD = TOES + 1; q_ = next(a for a in b['parts'] if a['id'] == 'calf'); r = np.arange(q_['first'], q_['first'] + q_['verts']); c = p[r]
top = c[np.abs(c[:, 1] - ankle[1] - 0.11) < 0.008].mean(0); heel = c[c[:, 1] < c[:, 1].min() + 0.02].mean(0); low = r[c[:, 1] < top[1] + 0.02]
u = np.clip((top[1] + 0.02 - p[low, 1]) / 0.04, 0, 1); u = np.round(u * u * (3 - 2 * u) * 255).astype(int)
w[low] = np.c_[255 - u, u, 0 * u, 0 * u]; k[low] = [b['segments'].index('shin'), CORD, 0, 0]; b['joints'].update(cordTop=top.round(5).tolist(), heel=heel.round(5).tolist())
print('cord from', top.round(3), 'to', heel.round(3), len(low), 'vertices')
# The kneecap and the quadriceps tendon round it turn less than the shin; the tendon below runs on to the shin.
SHIN, CAP = b['segments'].index('shin'), CORD + 1; part = {a['id']: np.arange(a['first'], a['first'] + a['verts']) for a in b['parts']}; k[part['patella']] = [CAP, 0, 0, 0]; low = p[part['patella'], 1].min()
for i in part['quadriceps']:
    for s in np.flatnonzero((k[i] == SHIN) & (w[i] > 0)):
        up = float(np.clip((p[i, 1] - low + 0.03) / 0.03, 0, 1)); free = np.flatnonzero(w[i] == 0); a = int(round(int(w[i, s]) * up))
        if a == w[i, s] or not len(free): k[i, s] = CAP if up > 0.5 else SHIN
        elif a: w[i, s] -= a; w[i, free[0]] = a; k[i, free[0]] = CAP
assert (w.astype(int).sum(1) == 255).all() and moved
b['segments'] += ['toes', 'cord', 'kneecap']; open(f'{D}/body.bin', 'wb').write(raw); json.dump(b, open(f'{D}/body.json', 'w')); print(f'{moved} vertices now follow the toes')
