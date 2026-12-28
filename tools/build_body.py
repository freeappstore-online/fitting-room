"""Packs the CC0 MakeHuman base mesh, shape targets, joints and weights into one small binary.
Usage: python3 -I build_body.py <makehuman/data> <out.bin>
Units in the output are centimetres. Only the released CC0 data files are read."""
import json, struct, sys, os
import numpy as np
D, OUT = sys.argv[1:3]
T = os.path.join(D, 'targets')
g = None; V = []; VT = []; F = {}
for l in open(os.path.join(D, '3dobjs/base.obj')):
    p = l.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'vt': VT.append([float(x) for x in p[1:3]])
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f': F.setdefault(g, []).append([tuple(int(q) - 1 for q in a.split('/')[:2]) for a in p[1:]])
V = np.array(V) * 10; VT = np.array(VT)
NB = 13380
tights = sorted({a[0] for f in F['helper-tights'] for a in f})
# joints
sk = json.load(open(os.path.join(D, 'rigs/default.mhskel'))); W = json.load(open(os.path.join(D, 'rigs/default_weights.mhw')))['weights']
KEEP = ['root','spine05','spine04','spine03','spine02','spine01','neck01','neck02','neck03','head']
for s in 'LR':
    KEEP += [b + '.' + s for b in ['clavicle','shoulder01','upperarm01','upperarm02','lowerarm01','lowerarm02','wrist',
        'finger1-1','finger1-2','finger2-1','finger2-2','finger3-1','finger3-2','finger4-1','finger4-2','finger5-1','finger5-2',
        'upperleg01','upperleg02','lowerleg01','lowerleg02','foot','toe1-1']]
def up(b):
    if b.startswith('toe'): return 'toe1-1.' + b[-1]
    while b not in KEEP: b = sk['bones'][b]['parent']
    return b
def kparent(b):
    p = sk['bones'][b]['parent']
    return None if p is None else up(p)
ids = list(range(NB)) + tights
rows = []  # joint heads then tails, each the mean of helper vertices
for end in ('head', 'tail'):
    for b in KEEP: rows.append(sk['joints'][sk['bones'][b][end]])
for s in 'lr':
    rows.append(sorted({a[0] for f in F[f'helper-{s}-eye'] for a in f}))
rows.append(sk['joints'][sk['bones']['eye.L']['head']])
def pack(X):
    return np.concatenate([X[ids], np.array([X[r].mean(0) for r in rows])])
def target(name, scale=1.0):
    X = np.zeros_like(V)
    for l in open(os.path.join(T, name + '.target')):
        if l[0] == '#' or not l.strip(): continue
        p = l.split(); X[int(p[0])] = [float(p[1]), float(p[2]), float(p[3])]
    return X * 10 * scale
M = []  # (name, packed)
for G in ('female', 'male'):
    race = sum(target(f'macrodetails/{r}-{G}-young') for r in ('caucasian', 'asian', 'african')) / 3
    for mu in ('min', 'average', 'max'):
        for we in ('min', 'average', 'max'):
            M.append((f'm:{G[0]}:{mu[:3]}:{we[:3]}', race + target(f'macrodetails/universal-{G}-young-{mu}muscle-{we}weight')))
    for h in ('min', 'max'):
        M.append((f'h:{G[0]}:{h}', target(f'macrodetails/height/{G}-young-averagemuscle-averageweight-{h}height')))
for c in ('min', 'max'):
    M.append((f'cup:{c}', target(f'breast/female-young-averagemuscle-averageweight-{c}cup-averagefirmness')))
def pair(key, path):
    M.append((key + '+', target(path + '-incr'))); M.append((key + '-', target(path + '-decr')))
for k, f in dict(bust='bust-circ', underbust='underbust-circ', waist='waist-circ', hips='hips-circ', thigh='thigh-circ', knee='knee-circ', calf='calf-circ',
                 ankle='ankle-circ', neck='neck-circ', upperarm='upperarm-circ', wrist='wrist-circ', shoulder='shoulder-dist',
                 upperarmL='upperarm-length', lowerarmL='lowerarm-length', upperlegL='upperleg-height', lowerlegL='lowerleg-height', torsoL='napetowaist-dist', hipL='waisttohip-dist').items():
    pair(k, 'measure/measure-' + f)
pair('torsoD', 'torso/torso-scale-depth'); pair('torsoW', 'torso/torso-scale-horiz'); pair('vshape', 'torso/torso-vshape')
pair('hipD', 'hip/hip-scale-depth'); pair('hipW', 'hip/hip-scale-horiz'); pair('belly', 'stomach/stomach-pregnant'); pair('butt', 'buttocks/buttocks-volume')
pair('headW', 'head/head-scale-horiz'); pair('headD', 'head/head-scale-depth'); pair('headH', 'head/head-scale-vert')
# render vertices: one per (position, uv)
key = {}; src = []; uv = []; tri = []
for f in F['body']:
    q = []
    for a in f:
        if a not in key: key[a] = len(src); src.append(a[0]); uv.append(VT[a[1]])
        q.append(key[a])
    tri.append([q[0], q[1], q[2]]); 
    if len(q) == 4: tri.append([q[0], q[2], q[3]])
tmap = {v: i for i, v in enumerate(tights)}
ttri = []
for f in F['helper-tights']:
    q = [tmap[a[0]] for a in f]; ttri.append([q[0], q[1], q[2]])
    if len(q) == 4: ttri.append([q[0], q[2], q[3]])
# weights
w = np.zeros((len(V), len(KEEP)))
for b, lst in W.items():
    k = KEEP.index(up(b))
    for i, x in lst: w[i, k] += x
w = w[ids]
o = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, o, 1); ww /= np.maximum(ww.sum(1, keepdims=True), 1e-9)
wq = np.round(ww * 255).astype(int); wq[:, 0] += 255 - wq.sum(1)
base = pack(V)
buf = bytearray(); H = dict(nBody=NB, nTights=len(tights), bones=KEEP, parents=[(-1 if kparent(b) is None else KEEP.index(kparent(b))) for b in KEEP], extra=['eyeL', 'eyeR', 'eyeCentreL'], views={}, morphs=[])
def put(name, a, into=None):
    while len(buf) % 4: buf.append(0)
    (H['views'] if into is None else into)[name] = [len(buf), a.size, a.dtype.name]; buf.extend(a.tobytes())
put('base', base.astype('<f4')); put('src', np.array(src, '<u2')); put('uv', np.round(np.array(uv) * 65535).clip(0, 65535).astype('<u2'))
put('tri', np.array(tri, '<u2')); put('ttri', np.array(ttri, '<u2'))
put('bi', o.astype('u1')); put('bw', wq.astype('u1'))
for n, X in M:
    P = pack(X); mx = np.abs(P).max(); hit = np.where(np.abs(P).max(1) > 0.004)[0]
    e = dict(name=n, scale=float(mx / 32767)); Q = np.round(P / (mx / 32767)).astype('<i2')
    if len(hit) < len(P) * .7: put('i', hit.astype('<u2'), e); put('d', Q[hit], e)
    else: put('d', Q, e)
    H['morphs'].append(e)
h = json.dumps(H, separators=(',', ':')).encode()
while (8 + len(h)) % 4: h += b' '
open(OUT, 'wb').write(b'FRB1' + struct.pack('<I', len(h)) + h + bytes(buf))
print(len(M), 'shapes', len(src), 'render verts', len(tri), 'tris', len(buf), 'bytes', 'height', np.ptp(base[:NB, 1]))
