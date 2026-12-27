"""Turns two open anatomy models into the one compact file the app shows (src/motion/body.bin and body.json).

Usage: python -I build.py <BodyParts3D folder> <ecorche.glb> <output folder>
- BodyParts3D, (c) The Database Center for Life Science, CC BY 4.0: the .obj files and *_element_parts.txt of release 4.0
  (99% reduced meshes), https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- Ecorche (github.com/Charleeh/ecorche, commit 320805e), CC BY-SA 4.0: the muscles BodyParts3D lacks, taken there from
  Z-Anatomy by Gauthier Kervyn (CC BY-SA 4.0), and two sheets it cleaned up. The result is therefore CC BY-SA 4.0.

Only the right side and the midline are kept; the app mirrors the right side.
Axes after conversion, in metres: x forward, y up, z to the person's right (as in the app).
"""
import collections, glob, json, os, re, sys
import numpy as np, trimesh, fast_simplification
from scipy.spatial import cKDTree
import scipy.sparse as sp

SRC, ECO, OUT = sys.argv[1:4]
files = {os.path.basename(p)[:-4]: p for p in glob.glob(SRC + '/**/*.obj', recursive=True)}
names = collections.defaultdict(set)
for t in ('isa', 'partof'):
    for l in open(f'{SRC}/{t}_element_parts.txt').read().splitlines()[1:]:
        _, n, f = l.split('\t'); names[n].add(f)

_raw = open(ECO, 'rb').read(); _n = int.from_bytes(_raw[12:16], 'little'); _g = json.loads(_raw[20:20 + _n]); _b = _raw[28 + _n:]
_nodes = {x['extras']['name']: x for x in _g['nodes'] if 'mesh' in x}
def eco(name):
    """One part of the Ecorche model, still in its own position (integers of 0.1 mm, facing z)."""
    ps, fs, o = [], [], 0
    def read(i):
        a = _g['accessors'][i]; v = _g['bufferViews'][a['bufferView']]; t = np.dtype({5122: '<i2', 5123: '<u2', 5125: '<u4'}[a['componentType']]); c = {'SCALAR': 1, 'VEC3': 3}[a['type']]
        s = v.get('byteOffset', 0) + a.get('byteOffset', 0); return np.ndarray((a['count'], c), t, _b, s, (v.get('byteStride', t.itemsize * c), t.itemsize)).astype(float)
    for p in _g['meshes'][_nodes[name]['mesh']]['primitives']:
        q = read(p['attributes']['POSITION']) * 1e-4; ps.append(q); fs.append(read(p['indices']).reshape(-1, 3).astype(int) + o); o += len(q)
    p = np.concatenate(ps); m = trimesh.Trimesh(np.c_[p[:, 2], p[:, 1], -p[:, 0]], np.concatenate(fs), process=False); m.merge_vertices(merge_norm=True, merge_tex=True); return m

def pale(name, p):
    """How much of a point of an Ecorche part is tendon or tendon sheet, from the colours of that model."""
    q = _g['meshes'][_nodes[name]['mesh']]['primitives'][0]['attributes']; out = []
    for k, t, n in (('POSITION', '<i2', 3), ('COLOR_0', 'u1', 4)):
        a = _g['accessors'][q[k]]; v = _g['bufferViews'][a['bufferView']]; out.append(np.ndarray((a['count'], n), t, _b, v.get('byteOffset', 0) + a.get('byteOffset', 0), (v['byteStride'], np.dtype(t).itemsize)).astype(float))
    at, c = out; near_ = cKDTree(np.c_[at[:, 2], at[:, 1], -at[:, 0]] * 1e-4 + SHIFT).query(p, k=4)[1]; return step(((c[:, 1] / np.maximum(c[:, 0], 1))[near_].mean(1) - 0.35) / 0.4)
def load(*wanted):
    ms = []
    for n in wanted:
        if n.startswith('eco:'): m = eco(n[4:]); m.apply_translation(SHIFT); ms.append(m); continue
        if n not in names: raise SystemExit(f'no such part: {n}')
        for f in sorted(names[n]):
            m = trimesh.load(files[f], process=True, force='mesh'); m.merge_vertices()
            v = m.vertices / 1000; ms.append(trimesh.Trimesh(np.c_[-v[:, 1], v[:, 2], -v[:, 0]], m.faces, process=False))
    return trimesh.util.concatenate(ms) if len(ms) > 1 else ms[0]

# Both models rest on the same scan, so one shift lines them up; checked on five bones.
SHIFT = (lambda a, b: (a.min(0) + a.max(0) - b.min(0) - b.max(0)) / 2)(load('right humerus').vertices, eco('Right humerus').vertices)
for _a, _e in (('right humerus', 'Right humerus'), ('right femur', 'Right femur'), ('right scapula', 'Right scapula'), ('right hip bone', 'Right hip bone'), ('body of sternum', 'Body of sternum')):
    _d = cKDTree(load(_a).vertices).query(eco(_e).vertices + SHIFT)[0].max(); assert _d < 0.001, f'{_a}: models differ by {_d * 1000:.1f} mm'
ordinals = 'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split()
RIBS = [f'right {o} rib' for o in ordinals] + [f'right {o} costal cartilage' for o in ordinals[:7]]
THORACIC = [f'{o} thoracic vertebra' for o in ordinals]; LUMBAR = [f'{o} lumbar vertebra' for o in ordinals[:5]]
CERVICAL = [f'{o} cervical vertebra' for o in ordinals[2:7]]
fingers = ['index', 'middle', 'ring', 'little']
HANDBONES = [f'right {o} metacarpal bone' for o in ordinals[:5]] + [f'{p} phalanx of right {f} finger' for f in fingers for p in ('proximal', 'middle', 'distal')] + ['proximal phalanx of right thumb', 'distal phalanx of right thumb'] + \
    [n for n in ('right trapezium', 'right trapezoid', 'right scaphoid', 'right lunate', 'right capitate', 'right hamate', 'right triquetral', 'right pisiform') if n in names]
FOOTBONES = ['right calcaneus', 'right talus'] + [f'right {o} metatarsal bone' for o in ordinals[:5]] + [n for n in ('right navicular bone of foot', 'right cuboid bone', 'right medial cuneiform bone', 'right intermediate cuneiform bone', 'right lateral cuneiform bone') if n in names] + \
    [f'{p} phalanx of right {t} toe' for t in ('big', 'second', 'third', 'fourth', 'little') for p in ('proximal', 'distal')]

# Bones: id, source names, triangles to keep, midline or right side.
BONES = [
    ('skull', ['skull'], 5000, 'mid'), ('neck bones', CERVICAL, 1500, 'mid'), ('spine', THORACIC + LUMBAR, 6000, 'mid'), ('sacrum', ['sacrum'], 900, 'mid'),
    ('breastbone', ['body of sternum', 'manubrium'], 700, 'mid'), ('ribs', RIBS, 6500, 'right'), ('pelvis', ['right hip bone'], 1500, 'right'),
    ('collarbone', ['right clavicle'], 500, 'right'), ('shoulder blade', ['right scapula'], 1500, 'right'), ('humerus', ['right humerus'], 1200, 'right'),
    ('ulna', ['right ulna'], 700, 'right'), ('radius', ['right radius'], 700, 'right'), ('hand', HANDBONES, 4000, 'right'), ('open hand', HANDBONES, 4000, 'right'), ('femur', ['right femur'], 1200, 'right'),
    ('patella', ['right patella'], 200, 'right'), ('tibia', ['right tibia'], 900, 'right'), ('fibula', ['right fibula'], 500, 'right'), ('foot', FOOTBONES, 3000, 'right'),
]
# Muscles: id, group used by the app's vocabulary (or None), source names, triangles, bones it is attached to or lies on.
T = ['ribs', 'breastbone', 'spine']
A = ['humerus', 'ulna', 'radius', 'hand']
MUSCLES = [
    ('pectoralis major, upper part', 'chest', ['clavicular part of right pectoralis major'], 900, ['collarbone', 'humerus', 'ribs']),
    ('pectoralis major, middle part', 'chest', ['sternocostal part of right pectoralis major'], 1500, ['breastbone', 'ribs', 'humerus']),
    ('pectoralis major, lower part', 'chest', ['abdominal part of right pectoralis major'], 900, ['ribs', 'humerus']),
    ('front deltoid', 'front-delts', ['clavicular part of right deltoid'], 900, ['collarbone', 'humerus']),
    ('side deltoid', 'side-delts', ['acromial part of right deltoid'], 1100, ['shoulder blade', 'humerus']),
    ('rear deltoid', 'rear-delts', ['spinal part of right deltoid'], 1000, ['shoulder blade', 'humerus']),
    ('triceps, long head', 'triceps', ['long head of right triceps brachii'], 1100, ['shoulder blade', 'humerus', 'ulna']),
    ('triceps, lateral head', 'triceps', ['lateral head of right triceps brachii'], 1000, ['humerus', 'ulna']),
    ('triceps, medial head', 'triceps', ['medial head of right triceps brachii'], 800, ['humerus', 'ulna']),
    ('biceps, long head', 'biceps-brachialis', ['long head of right biceps brachii'], 900, ['shoulder blade', 'humerus', 'radius']),
    ('biceps, short head', 'biceps-brachialis', ['short head of right biceps brachii'], 800, ['shoulder blade', 'humerus', 'radius']),
    ('brachialis', 'biceps-brachialis', ['right brachialis'], 700, ['humerus', 'ulna']), ('coracobrachialis', None, ['right coracobrachialis'], 300, ['shoulder blade', 'humerus']),
    ('supraspinatus', 'rotator-cuff', ['right supraspinatus'], 500, ['shoulder blade', 'humerus']), ('infraspinatus', 'rotator-cuff', ['right infraspinatus muscle'], 700, ['shoulder blade', 'humerus']),
    ('teres minor', 'rotator-cuff', ['right teres minor'], 400, ['shoulder blade', 'humerus']), ('subscapularis', 'rotator-cuff', ['right subscapularis'], 600, ['shoulder blade', 'humerus']),
    ('teres major', None, ['right teres major'], 500, ['shoulder blade', 'humerus']),
    ('trapezius, upper part', 'upper-mid-back', ['descending part of right trapezius'], 900, ['neck bones', 'skull', 'collarbone', 'shoulder blade']),
    ('trapezius, middle part', 'upper-mid-back', ['transverse part of right trapezius'], 700, ['spine', 'shoulder blade']),
    ('trapezius, lower part', 'upper-mid-back', ['ascending part of right trapezius'], 700, ['spine', 'shoulder blade']),
    ('rhomboids', 'upper-mid-back', ['right rhomboid major', 'right rhomboid minor'], 600, ['spine', 'shoulder blade']),
    ('levator scapulae', None, ['right levator scapulae'], 300, ['neck bones', 'shoulder blade']), ('pectoralis minor', None, ['right pectoralis minor'], 400, ['ribs', 'shoulder blade']),
    ('serratus anterior', 'serratus', ['eco:Right serratus anterior'], 1400, ['ribs', 'shoulder blade']), ('external oblique', 'obliques', ['eco:Right external oblique'], 1500, 'trunk'),
    ('rectus abdominis', 'front-abs', ['eco:Right rectus abdominis'], 1200, 'trunk'),
    ('latissimus dorsi', 'lats', ['eco:Right latissimus dorsi'], 1800, ['spine', 'ribs', 'pelvis', 'humerus']),
    ('back extensors', None, ['right iliocostalis lumborum', 'right iliocostalis thoracis', 'right longissimus thoracis', 'right spinalis thoracis'], 1800, ['spine', 'ribs', 'pelvis', 'sacrum']),
    ('neck muscles', None, ['right sternocleidomastoid', 'right splenius capitis', 'right splenius cervicis', 'right semispinalis capitis', 'right scalenus anterior', 'right scalenus medius', 'right scalenus posterior'], 1500, ['neck bones', 'skull', 'collarbone', 'breastbone', 'ribs', 'spine']),
    ('forearm, finger and wrist flexors', 'forearms-grip', ['right brachioradialis', 'right flexor carpi radialis', 'humeral head of right flexor carpi ulnaris', 'ulnar head of right flexor carpi ulnaris', 'right flexor digitorum profundus', 'right flexor pollicis longus', 'humeral head of right pronator teres', 'ulnar head of right pronator teres'], 3000, A),
    ('forearm, finger and wrist extensors', 'finger-extensors', ['right extensor digitorum', 'right extensor digiti minimi', 'right extensor carpi radialis longus', 'right extensor carpi radialis brevis', 'right extensor indicis', 'right extensor pollicis longus', 'right extensor pollicis brevis', 'right abductor pollicis longus'], 3000, A),
    ('gluteus maximus', 'glutes', ['right gluteus maximus'], 1000, ['pelvis', 'sacrum', 'femur']), ('gluteus medius', 'glutes', ['right gluteus medius'], 500, ['pelvis', 'femur']),
    ('tensor fasciae latae', None, ['right tensor fasciae latae', 'right iliotibial tract'], 700, ['pelvis', 'femur', 'tibia']),
    ('hip flexors', 'hip-flexors', ['right iliacus', 'right psoas major'], 800, ['spine', 'pelvis', 'femur']),
    ('quadriceps', 'quads', ['right rectus femoris', 'right vastus lateralis', 'right vastus medialis', 'right vastus intermedius'], 2600, ['pelvis', 'femur', 'patella']),
    ('sartorius', None, ['right sartorius'], 400, ['pelvis', 'femur', 'tibia']),
    ('hamstrings', 'hamstrings', ['long head of right biceps femoris', 'short head of right biceps femoris', 'right semitendinosus', 'right semimembranosus'], 1800, ['pelvis', 'femur', 'tibia', 'fibula']),
    ('adductors', 'adductors', ['right adductor longus', 'right adductor brevis', 'right adductor magnus', 'right gracilis'], 1300, ['pelvis', 'femur', 'tibia']),
    ('calf', 'calves', ['lateral head of right gastrocnemius', 'medial head of right gastrocnemius', 'right soleus', 'right calcaneal tendon'], 1500, ['femur', 'tibia', 'fibula', 'foot']),
    ('shin muscles', 'tibialis', ['right tibialis anterior', 'right extensor digitorum longus', 'right extensor hallucis longus'], 1000, ['tibia', 'fibula', 'foot']),
    ('outer calf', None, ['right fibularis longus', 'right fibularis brevis'], 700, ['fibula', 'foot']),
]
bones = {i: load(*src) for i, src, _, _ in BONES}
def closed_hand():
    """The scan has straight fingers; they are bent here at each joint into a loose fist."""
    def bend(ms, at, axis, deg):
        R = trimesh.transformations.rotation_matrix(np.radians(deg), axis, at)
        for m in ms: m.apply_transform(R)
    global GRIP
    out = [load(n) for n in HANDBONES if 'phalanx' not in n]; curled = []
    for o, f in zip(ordinals[1:5], fingers):
        ps = [load(f'{k} phalanx of right {f} finger') for k in ('proximal', 'middle', 'distal')]
        # From the tip inwards, so that each joint is still where the scan has it when it is bent.
        for i, deg in ((2, 45), (1, 85), (0, 68)):
            v = ps[i].vertices; bend(ps[i:], v[v[:, 1] > v[:, 1].max() - 0.008].mean(0), [0, 0, 1], deg)
        out += ps; curled += ps
    GRIP = np.concatenate([m.vertices for m in curled]).mean(0)
    thumb = [load('proximal phalanx of right thumb'), load('distal phalanx of right thumb')]
    return trimesh.util.concatenate(out + thumb)
straight = bones['hand']; bones['hand'] = closed_hand()
V = {k: m.vertices for k, m in bones.items()}

def ball(p):  # centre of the sphere through points on a joint head
    A_ = np.c_[2 * p, np.ones(len(p))]; return np.linalg.lstsq(A_, (p ** 2).sum(1), rcond=None)[0][:3]
def low(p, h): return p[p[:, 1] < p[:, 1].min() + h]
def high(p, h): return p[p[:, 1] > p[:, 1].max() - h]
h = high(V['humerus'], 0.045); shoulder = ball(h[h[:, 2] < np.median(h[:, 2])])
f = high(V['femur'], 0.045); hip = ball(f[f[:, 2] < f[:, 2].min() + 0.03])
el = low(V['humerus'], 0.02); elbow = (el.min(0) + el.max(0)) / 2
wrist = (low(V['radius'], 0.012).mean(0) + low(V['ulna'], 0.012).mean(0)) / 2
kn = low(V['femur'], 0.03); knee = (kn.min(0) + kn.max(0)) / 2
ankle = load('right talus').vertices.mean(0)
mc = load('right third metacarpal bone').vertices; hand = low(mc, 0.012).mean(0)
mt = load('right second metatarsal bone').vertices; toe = mt[mt[:, 0] > mt[:, 0].max() - 0.012].mean(0)
pelvis = np.array([hip[0], hip[1], 0.])
neck = np.array([shoulder[0], shoulder[1] + shoulder[2] * np.tan(np.radians(12)), 0.])
waist = pelvis + (neck - pelvis) * 0.22 / 0.51
sk = V['skull']; head = np.array([(sk[:, 0].min() + sk[:, 0].max()) / 2, sk[:, 1].max() - 0.115, 0.])
cl = V['collarbone']; sc = cl[cl[:, 2] < cl[:, 2].min() + 0.012].mean(0); ac = cl[cl[:, 2] > cl[:, 2].max() - 0.012].mean(0)
# The inner edge of the shoulder blade, and the rib cage there as an ellipse: middle (x), half depth, half width.
bl = V['shoulder blade']; edge = bl[bl[:, 2] < bl[:, 2].min() + 0.008].mean(0); rb = V['ribs'][np.abs(V['ribs'][:, 1] - edge[1]) < 0.02]
cage = np.array([(rb[:, 0].min() + rb[:, 0].max()) / 2, np.ptp(rb[:, 0]) / 2, rb[:, 2].max()])
# Where a bar runs through the closed hand: the middle of the four curled fingers.
grip = GRIP
J = dict(grip=grip, edge=edge, cage=cage, pelvis=pelvis, waist=waist, neck=neck, head=head, shoulder=shoulder, elbow=elbow, wrist=wrist, hand=hand, hip=hip, knee=knee, ankle=ankle, toe=toe, sc=sc, ac=ac)
for a, b in (('shoulder', 'elbow'), ('elbow', 'wrist'), ('wrist', 'hand'), ('hip', 'knee'), ('knee', 'ankle'), ('pelvis', 'neck')): print(f'{a}-{b}: {np.linalg.norm(J[a] - J[b]):.3f} m')
print({k: np.round(v, 3).tolist() for k, v in J.items()})

# ---- what each vertex follows ----
# 'arm1' and 'arm2' turn a third and two thirds of the way from the shoulder blade to the humerus.
SEG = ['pelvis', 'thorax', 'head', 'clavicle', 'scapula', 'arm1', 'arm2', 'humerus', 'fore0', 'fore1', 'fore2', 'fore3', 'hand', 'thigh', 'shin', 'foot']
S = {n: i for i, n in enumerate(SEG)}
step = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))
def trunk(p):
    """Pelvis to thorax to head, by height."""
    w = np.zeros((len(p), len(SEG))); t = step((p[:, 1] - (waist[1] - 0.08)) / 0.16); u = step((p[:, 1] - (neck[1] + 0.015)) / 0.09)
    w[:, S['pelvis']] = 1 - t; w[:, S['thorax']] = t * (1 - u); w[:, S['head']] = t * u; return w
def fore(p):
    """The forearm turns gradually from the elbow to the wrist."""
    w = np.zeros((len(p), len(SEG))); d = wrist - elbow; s = np.clip(((p - elbow) @ d) / (d @ d), 0, 1) * 3; i = np.minimum(s.astype(int), 2); r = np.arange(len(p))
    w[r, S['fore0'] + i] = 1 - (s - i); w[r, S['fore0'] + i + 1] = s - i; return w
def one(name): return lambda p: np.eye(len(SEG))[np.full(len(p), S[name])]
FOLLOW = {'skull': one('head'), 'neck bones': trunk, 'spine': trunk, 'sacrum': one('pelvis'), 'breastbone': one('thorax'), 'ribs': one('thorax'), 'pelvis': one('pelvis'), 'collarbone': one('clavicle'), 'shoulder blade': one('scapula'),
          'humerus': one('humerus'), 'ulna': fore, 'radius': fore, 'hand': one('hand'), 'open hand': one('hand'), 'femur': one('thigh'), 'patella': one('shin'), 'tibia': one('shin'), 'fibula': one('shin'), 'foot': one('foot')}
near = {k: cKDTree(trimesh.sample.sample_surface(straight if k == 'hand' else m, 6000, seed=1)[0]) for k, m in bones.items()}

def whole(m):
    """Drops loose crumbs: separate pieces with less than 3% of the triangles."""
    c = trimesh.graph.connected_component_labels(m.face_adjacency, node_count=len(m.faces)); n = np.bincount(c); keep = n[c] >= 0.03 * len(c)
    m = m.copy(); m.update_faces(keep); m.remove_unreferenced_vertices(); return m
def to_knuckles(m):
    """Cuts finger tendons at the knuckles, because the scanned ones are straight and the fingers here are bent."""
    d = hand - wrist; past = ((m.vertices - wrist) @ d) / (d @ d) > 1.0
    m = m.copy(); m.update_faces(~past[m.faces].any(1)); m.remove_unreferenced_vertices(); return m
def open_front(m):
    """Cuts away the tendon sheet of the oblique in front of the rectus, which would hide it."""
    r = load('eco:Right rectus abdominis').vertices; c = m.triangles_center
    over = (cKDTree(r[:, 1:]).query(c[:, 1:])[0] < 0.004) & (c[:, 0] > r[:, 0].min() - 0.02)
    m = m.copy(); m.update_faces(~over); m.remove_unreferenced_vertices(); return whole(m)
def before_ribs(m):
    """The rectus ends on the front of the rib cartilages; the source has its upper end about 5 mm inside them."""
    c = trimesh.util.concatenate([load(f'right {o} costal cartilage') for o in ordinals[4:7]] + [load(f'right {o} rib') for o in ordinals[4:9]]).vertices
    v = m.vertices.copy(); d, k = cKDTree(c[:, 1:]).query(v[:, 1:], k=16); front = np.where(d < 0.007, c[k, 0], -9).max(1)
    push = np.clip(front + np.where(m.vertex_normals[:, 0] > 0, 0.005, 0.001) - v[:, 0], 0, 0.02)
    v[:, 0] += smooth(m, push[:, None], 25)[:, 0]; return trimesh.Trimesh(v, m.faces, process=False)
def slim(m, count):
    if len(m.faces) <= count: return m
    v, f_ = fast_simplification.simplify(np.asarray(m.vertices, np.float32), np.asarray(m.faces, np.int32), target_count=count, agg=4)
    return trimesh.Trimesh(v, f_, process=False)
def smooth(m, w, rounds):
    n = len(m.vertices); e = m.edges_unique; g = sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)); g = g + g.T; g = sp.diags(1 / np.maximum(1, np.asarray(g.sum(1)).ravel())) @ g
    for _ in range(rounds): w = 0.5 * w + 0.5 * (g @ w)
    return w
def round_shoulder(p, w):
    """Near the shoulder joint a muscle wraps round the ball instead of cutting the corner."""
    c, a, h = (w[:, S[k]].copy() for k in ('clavicle', 'scapula', 'humerus')); s = c + a + h; t = np.where(s > 0, h / np.maximum(s, 1e-9), 0) * 3
    close = 1 - step((np.linalg.norm(p - shoulder, axis=1) - 0.07) / 0.06); w = w.copy(); i = np.minimum(t.astype(int), 2); r = np.arange(len(p)); u = t - i
    for k in ('clavicle', 'scapula', 'humerus'): w[:, S[k]] *= 1 - close
    # The first link of the chain is whatever holds the muscle: collarbone, shoulder blade or both.
    first = np.where(i == 0, 1 - u, 0) * close * s; hold = np.maximum(c + a, 1e-9); w[:, S['clavicle']] += first * c / hold; w[:, S['scapula']] += first * np.where(c + a > 0, a / hold, 1)
    chain = np.array([S['arm1'], S['arm2'], S['humerus']]); k = i > 0; np.add.at(w, (r[k], chain[i[k] - 1]), (close * s * (1 - u))[k]); np.add.at(w, (r, chain[i]), close * s * u); return w
def muscle_weights(m, on):
    p = m.vertices
    if on == 'trunk': return trunk(p)
    d = np.stack([near[b].query(p)[0] for b in on], 1); c = (1 / (d + 0.004)) ** 2.5; c /= c.sum(1, keepdims=True)
    c = smooth(m, c, 12)
    return round_shoulder(p, sum(c[:, [i]] * FOLLOW[b](near[b].data[near[b].query(p)[1]] if b in ('ulna', 'radius') else p) for i, b in enumerate(on)))
def tendon(ms):
    """Where a muscle narrows to less than about a fifth of its thickest part, near its ends. An estimate from the shape."""
    out = []
    for m in ms:
        p = m.vertices; q = p - p.mean(0); ax = np.linalg.svd(q, full_matrices=False)[2][0]; s = q @ ax; s = (s - s.min()) / np.ptp(s); area = []
        for a in np.linspace(0.01, 0.99, 40):
            k = p[np.abs(s - a) < 0.025]; k = k - k.mean(0) if len(k) > 3 else np.zeros((4, 3)); sd = np.linalg.svd(k, compute_uv=False)[:2] / np.sqrt(len(k)); area.append(sd[0] * sd[1])
        a = np.interp(s, np.linspace(0.01, 0.99, 40), np.array(area) / max(area)); out.append(step((0.26 - a) / 0.12) * (np.abs(s - 0.5) > 0.12))
    return np.concatenate(out)

# ---- do the added muscles end on their bones? ----
def gap(m, bone, where): return np.min(near[bone].query(m.vertices[where(m.vertices)])[0]) * 1000
_l = load('eco:Right latissimus dorsi'); _r = load('eco:Right rectus abdominis')
for n, g in (('latissimus to humerus', gap(_l, 'humerus', lambda v: v[:, 1] > shoulder[1] - 0.12)), ('latissimus to spine', gap(_l, 'spine', lambda v: v[:, 2] < 0.03)), ('latissimus to pelvis', gap(_l, 'pelvis', lambda v: v[:, 1] < waist[1])),
             ('rectus to ribs', gap(_r, 'ribs', lambda v: v[:, 1] > v[:, 1].max() - 0.05)), ('rectus to pubis', gap(_r, 'pelvis', lambda v: v[:, 1] < v[:, 1].min() + 0.03))):
    print(f'{n}: {g:.1f} mm'); assert g < 10, n

# ---- fibres of the deltoid ----
# Each point lies on a fibre from the shoulder girdle to the humerus. When the arm moves, the fibre stays a straight line
# between its two ends and the point keeps its distance from it. Without this the muscle sags off the joint.
DELTOID = {'front deltoid': 'collarbone', 'side deltoid': 'shoulder blade', 'rear deltoid': 'shoulder blade'}
_ends = [load(f'{k} part of right deltoid').vertices for k in ('clavicular', 'acromial', 'spinal')]; low_end = np.concatenate([low(p, 0.012) for p in _ends]).mean(0)
def fibres(m, bone):
    """Share of the way to the humerus, the fibre from end to end, and the point's offset from it."""
    p = m.vertices; top = p[near[bone].query(p)[0] < 0.009]; u = p - low_end; t = top - low_end; un = u / np.maximum(np.linalg.norm(u, axis=1, keepdims=True), 1e-6); tn = t / np.linalg.norm(t, axis=1, keepdims=True)
    a = np.exp((un @ tn.T - 1) * 400); a /= np.maximum(a.sum(1, keepdims=True), 1e-300); origin = smooth(m, a @ top, 6); f = low_end - origin; s = np.clip(((p - origin) * f).sum(1) / (f * f).sum(1), 0, 1)
    return s, f, p - origin - s[:, None] * f
parts, P, N, W, I, X, F, FIB = [], [], [], [], [], [], [], []; base = start = 0
def put(m, w, x, fib=None, **info):
    global base, start
    w = np.maximum(w, 0); k = np.argsort(-w, 1)[:, :4]; v = np.take_along_axis(w, k, 1); v = v / v.sum(1, keepdims=True); b = np.floor(v * 255).astype(int); b[:, 0] += 255 - b.sum(1)
    FIB.append(fib if fib is not None else np.zeros((len(m.vertices), 6)))
    P.append(m.vertices); N.append(m.vertex_normals); W.append(b); I.append(k); X.append(x); F.append(m.faces + base)
    parts.append(dict(info, start=int(start), count=int(m.faces.size), first=int(base), verts=len(m.vertices))); base += len(m.vertices); start += m.faces.size
for i, src, n, where in BONES:
    m = slim(bones[i], n); put(m, FOLLOW[i](m.vertices), np.zeros(len(m.vertices)), id=i, kind='bone', side=where)
missing = []
for i, group, src, n, on in MUSCLES:
    have = [s for s in src if s.startswith('eco:') or s in names and all(f in files for f in names[s])]; missing += [s for s in src if s not in have]
    raw = [whole(load(s)) for s in have]
    if on is A: raw = [to_knuckles(m) for m in raw]
    if i == 'external oblique': raw = [open_front(m) for m in raw]
    if i == 'rectus abdominis': raw = [before_ribs(m) for m in raw]
    total = sum(len(m.faces) for m in raw); ms = [slim(m, max(120, int(n * len(m.faces) / total))) for m in raw]
    ends = np.concatenate([pale(s[4:], m.vertices) for s, m in zip(have, ms)]) if have[0].startswith('eco:') else tendon(ms); w = np.concatenate([muscle_weights(m, on) for m in ms]); fib = None
    if i in DELTOID:
        s, f, d = fibres(ms[0], DELTOID[i]); fib = np.c_[f, d]; w = np.zeros_like(w); w[:, S['humerus']] = s; w[:, S['clavicle' if i == 'front deltoid' else 'scapula']] = 1 - s
    put(trimesh.util.concatenate(ms), w, ends, fib, id=i, **({'fibres': True} if fib is not None else {}), group=group, kind='muscle', side='right')
print('missing:', missing); print('vertices', base, 'triangles', start // 3)
P, N, W, I, X, F, FIB = map(np.concatenate, (P, N, W, I, X, F, FIB)); has = np.concatenate([np.full(q['verts'], 'fibres' in q) for q in parts]); lo, hi = P.min(0), P.max(0)
os.makedirs(OUT, exist_ok=True)
with open(f'{OUT}/body.bin', 'wb') as o:
    o.write(F.astype('<u4').tobytes()); o.write(np.round((P - lo) / (hi - lo) * 65535).astype('<u2').tobytes()); o.write(b'\0' * (-(len(P) * 6) % 4))
    o.write(np.c_[np.round(np.clip(N, -1, 1) * 127), np.round(X * 127)].astype('i1').tobytes()); o.write(W.astype('u1').tobytes()); o.write(I.astype('u1').tobytes()); o.write(np.round(FIB[has] * 1e5).astype('<i2').tobytes())
json.dump(dict(vertices=len(P), indices=int(F.size), lo=lo.tolist(), hi=hi.tolist(), segments=SEG, joints={k: np.round(v, 5).tolist() for k, v in J.items()}, parts=parts), open(f'{OUT}/body.json', 'w'))
print('MB', os.path.getsize(f'{OUT}/body.bin') / 1e6)
