"""Leads the long head of the triceps round the head of the arm bone, also with the arm overhead. Run once after belly.py: python -I triceps.py <folder>
Rewrites which segment each vertex of the muscle follows in body.bin, and adds the segments 'sling1' (from its origin on the
shoulder blade to beside the joint) and 'sling2' (from there to the arm) to body.json; shapes stay as they are."""
import json, sys
import numpy as np
D = sys.argv[1]; b = json.load(open(f'{D}/body.json')); raw = bytearray(open(f'{D}/body.bin', 'rb').read()); n = b['vertices']
if 'sling1' in b['segments']: sys.exit('the triceps already has its own segments')
if 'belly' not in b['segments']: sys.exit('run belly.py first')
o = b['indices'] * 4; q = np.frombuffer(raw, '<u2', n * 3, o).reshape(-1, 3); o += n * 6; o += (4 - o % 4) % 4; o += n * 4
w = np.frombuffer(raw, 'u1', n * 4, o).reshape(-1, 4); k = np.frombuffer(raw, 'u1', n * 4, o + n * 4).reshape(-1, 4)  # both write into raw
lo, hi = np.array(b['lo']), np.array(b['hi']); p = lo + q / 65535 * (hi - lo); S = b['segments'].index
a = next(x for x in b['parts'] if x['id'] == 'triceps, long head'); r = np.arange(a['first'], a['first'] + a['verts']); y = p[r, 1]
middle = lambda h: p[r][np.abs(y - h) < 0.012].mean(0)
top = p[r][y > y.max() - 0.012].mean(0); side = middle(1.248); arm = middle(1.185)  # origin; beside the joint; on the arm
step = lambda v: (lambda t: t * t * (3 - 2 * t))(np.clip(v, 0, 1))
on = [step((h + g - y) / (2 * g)) for h, g in ((top[1] - 0.004, 0.006), (side[1], 0.022), (arm[1], 0.025))]  # share that is past each of the three points
fore = ((k[r] == S('fore0')) * w[r].astype(int)).sum(1) * (y < arm[1] - 0.025)
W = np.c_[1 - on[0], on[0] * (1 - on[1]), on[1] * (1 - on[2]), on[2]]; W = np.round(W * (255 - fore)[:, None]).astype(int); i = W.argmax(1); W[np.arange(len(r)), i] += 255 - fore - W.sum(1)
K = np.tile([S('scapula'), len(b['segments']), len(b['segments']) + 1, S('humerus')], (len(r), 1)); low = fore > 0; assert (W[low, 0] == 0).all(); W[low, 0] = fore[low]; K[low, 0] = S('fore0')
w[r] = W; k[r] = np.where(W > 0, K, 0); assert (w.astype(int).sum(1) == 255).all()
b['joints'].update(triTop=top.round(5).tolist(), triSide=side.round(5).tolist(), triArm=arm.round(5).tolist()); b['segments'] += ['sling1', 'sling2']
open(f'{D}/body.bin', 'wb').write(raw); json.dump(b, open(f'{D}/body.json', 'w')); print('long head from', top.round(3), 'past', side.round(3), 'to', arm.round(3))
