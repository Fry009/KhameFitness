"""Bahía Khame: el parque junto al mar donde está el ring. public/models/park.glb

El centro del ring es el origen (lona a Y=0, césped a Y=-1). La cámara mira hacia -Z y un poco a la izquierda:
ahí se abre la bahía. Cada nodo se puede ocultar o animar desde src/engine/park.tsx.
"""
import random

R = random.Random(8)
col = start('park')
grass, sea_m = mat('land', '#ffffff'), mat('sea', '#ffffff', 0.2)
leaf, leaf2, leaf3, bark = mat('leaf', '#4fae3d'), mat('leaf2', '#6cc648'), mat('leaf3', '#2f9150'), mat('bark', '#a8713f')
wall, roof, roof2, glass = mat('wall', '#fffdf6'), mat('roof', '#f07b3a'), mat('roof2', '#3b8fe0'), mat('glass', '#8fd6f2', 0.1)
stone, stone2, red, gold, blue = mat('stone', '#f3ead8'), mat('stone2', '#e3d3b6'), mat('red', '#e5383b'), mat('gold', '#ffc531'), mat('blue', '#1f6fe0')
cloud, hill, hill2, wood = mat('cloud', '#ffffff'), mat('hill', '#79bfa0'), mat('hill2', '#93cbc0'), mat('wood', '#c98d52')
SEA = -2.6


def step(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bay(x, z):
    """0 en tierra, 1 mar adentro."""
    d, a = math.hypot(x, z), math.degrees(math.atan2(x, -z))
    a += 4 * math.sin(d * 0.11)
    return step(30, 48, d) * step(-62, -46, a) * (1 - step(2, 16, a)) if z < 0 else 0


def ground(x, z):
    d = math.hypot(x, z)
    roll = 1.5 + 1.2 * math.sin(x * 0.085 + 1) + 1.1 * math.cos(z * 0.1) + 0.8 * math.sin((x - z) * 0.06)
    far = step(38, 100, d) * (7 + 5 * math.sin(x * 0.05) + 3 * math.sin(z * 0.043 + 2))
    h = -1.02 + step(15, 34, d) * max(0, roll) + far
    b = bay(x, z)
    return h * (1 - b) + -5.5 * b


# Terreno: rejilla con franjas de césped cortado, arena en la orilla.
N, S = 92, 2.6
rows = [[((i - N / 2) * S, 0, 22 - j * S) for i in range(N + 1)] for j in range(56)]
s = Shape().rings([[(x, ground(x, z), z) for x, _, z in r] for r in rows], grass, close=False)
ga, gb, sand, wet = rgb('#7ed04b'), rgb('#6cc443'), rgb('#ffe9ad'), rgb('#e9cf8d')
mix = lambda a, b, t: tuple(p + (q - p) * t for p, q in zip(a, b))


def paint(x, y, z):
    g = mix(ga, gb, 0.5 + 0.5 * math.sin(x * math.pi / S))
    g = mix(g, rgb('#4fae4a'), step(1, 9, y) * 0.75)
    b = bay(x, z)
    return mix(mix(g, sand, step(0.12, 0.3, b)), wet, step(0.55, 0.8, b))


s.make('land', col, 180, paint=paint)

rows = [[((i - 24) * 11, SEA, -24 - j * 9) for i in range(49)] for j in range(30)]
near, deep, haze = rgb('#6fe0dd'), rgb('#2f9fe6'), rgb('#9fdcf7')
Shape().rings(rows, sea_m, close=False).make('sea', col, 180, paint=lambda x, y, z: mix(mix(near, deep, step(42, 85, math.hypot(x, z))), haze, step(120, 260, math.hypot(x, z))))

# Montes suaves al otro lado de la bahía.
s = Shape()
for x, z, r, h, m in ((-95, -190, 48, 30, hill2), (-45, -205, 40, 20, hill2), (-150, -165, 45, 36, hill2), (10, -200, 46, 26, hill2), (70, -170, 50, 34, hill), (125, -140, 48, 30, hill), (-120, -110, 26, 15, hill), (-140, -60, 40, 26, hill), (150, -70, 45, 28, hill)):
    s.lathe([(1, -0.1), (0.86, 0.12), (0.66, 0.4), (0.44, 0.7), (0.24, 0.91), (0.1, 0.985), (0, 1)], m, (x, SEA - 1, z), (r, h, r * 0.7), 22)
s.make('hills', col, 180)

taken = []


def free(x, z, r):
    if any(math.hypot(x - a, z - b) < r + c for a, b, c in taken):
        return False
    taken.append((x, z, r))
    return True


def tree(s, x, z, k, near):
    y = ground(x, z) - 0.1
    m = R.choice((leaf, leaf2, leaf, leaf3))
    s.lathe([(0.3, 0), (0.17, 0.35), (0.14, 1.5), (0.1, 2)], bark, (x, y, z), (k, k, k), 8)
    a = R.random() * 6
    if near:
        s.ball((x, y + 2.75 * k, z), (1.15 * k, 1.05 * k, 1.15 * k), m, 16, 10)
        for i in range(3):
            q = a + i * TAU / 3
            s.ball((x + math.cos(q) * 0.72 * k, y + (2.25 + 0.16 * i) * k, z + math.sin(q) * 0.72 * k), 0.8 * k, m, 13, 8)
    else:
        s.ball((x, y + 2.6 * k, z), (1.25 * k, 1.35 * k, 1.25 * k), m, 9, 6)


# Edificios del paseo.
taken += [(-34, -27, 7), (17, -31, 8), (28, -22, 6), (9, -42, 4)]
s = Shape()


def house(x, z, w, h, d, m, yaw=0.0):
    y = ground(x, z) - 0.6
    s.box((x, y + h / 2, z), (w, h, d), wall, 0.35, yaw)
    s.box((x, y + h + 0.16, z), (w + 0.9, 0.5, d + 0.9), m, 0.24, yaw)
    s.box((x, y + h + 0.62, z), (w * 0.62, 0.6, d * 0.62), m, 0.28, yaw)
    n = max(2, int(w / 1.7))
    for i in range(n):
        u = (i - (n - 1) / 2) * w / n
        f = lambda out: (x + u * math.cos(yaw) + (d / 2 + out) * math.sin(yaw), z - u * math.sin(yaw) + (d / 2 + out) * math.cos(yaw))
        door = i == n // 2
        s.box((f(0)[0], y + (1.5 if door else h * 0.6), f(0)[1]), (w / n * 0.62, 1.9 if door else h * 0.36, 0.14), glass if not door else m, 0.06, yaw)


house(17, -31, 11, 4.2, 6, roof, -0.45)
house(28, -22, 7, 3.4, 5, roof2, -0.8)
house(-34, -27, 7, 3.4, 5, roof, 0.8)
house(37, -34, 6, 5.4, 5, roof2, -0.7)
# Faro en el cabo.
x, z = 9, -42
y = ground(x, z) - 0.8
taken.append((x, z, 3))
s.lathe([(2.6, 0), (2.5, 0.9), (0, 1)], stone2, (x, y, z))
for i in range(5):
    r0, r1 = 1.35 - i * 0.11, 1.35 - (i + 1) * 0.11
    s.lathe([(r0, 1 + i * 1.7), (r1, 2.7 + i * 1.7)], red if i % 2 else wall, (x, y, z), seg=20)
s.lathe([(0, 9.5), (1.25, 9.5), (1.25, 9.75), (0, 9.75)], wall, (x, y, z), seg=20)
s.lathe([(0.62, 9.75), (0.62, 10.9)], gold, (x, y, z), seg=16)
s.lathe([(0.95, 10.85), (0.6, 11.4), (0.12, 11.75), (0, 11.8)], red, (x, y, z), seg=18)
# Embarcadero y sombrillas en la playa.
for i in range(9):
    s.box((-22 - i * 0.55, SEA + 0.75, -31 - i * 1.25), (2, 0.14, 1.05), wood, 0.03, 0.41)
s.make('town', col, 40)
s = Shape()
for i in range(60):
    a, d = math.radians(R.uniform(-52, 8)), R.uniform(30, 41)
    x, z = math.sin(a) * d, -math.cos(a) * d
    if not 0.25 < bay(x, z) < 0.5 or not free(x, z, 1.6):
        continue
    y, m = ground(x, z), R.choice((red, gold, blue, roof))
    s.tube([(x, y, z), (x + 0.12, y + 1.9, z)], 0.04, wall, 6)
    for j in range(8):
        w = [(x + 0.12 + math.cos(j * TAU / 8 + k * TAU / 16) * 1.15, y + 1.62, z + math.sin(j * TAU / 8 + k * TAU / 16) * 1.15) for k in range(3)]
        s.rings([[(x + 0.12, y + 2.05, z)], w], m if j % 2 else wall, close=False)
    s.box((x + 1.0, y + 0.06, z + 0.5), (0.7, 0.05, 1.5), m, 0.02, R.random())
s.make('beach', col, 40)

# Arbolado: denso a los lados, abierto hacia la bahía.
s = Shape()
n = 0
for i in range(900):
    a, d = R.uniform(-math.pi * 0.62, math.pi * 0.62), 15 + 60 * R.random() ** 1.3
    x, z = math.sin(a) * d, -math.cos(a) * d
    if bay(x, z) > 0.08 or (-12 < x < 3.5 and z < 0 and d < 36) or n >= 84:
        continue
    k = R.uniform(0.85, 1.5) * (1 + d / 90)
    if free(x, z, 1.5 * k):
        tree(s, x, z, k, d < 27)
        n += 1
for i in range(46):  # setos y flores alrededor de la plaza
    a = math.radians(-118 + i * 236 / 45)
    if abs(math.degrees(a) + 12) < 9:
        continue
    x, z = math.sin(a) * 13.2, -math.cos(a) * 13.2
    s.ball((x, -0.85, z), (0.95, 0.55 + 0.12 * (i % 3), 0.7), leaf2 if i % 2 else leaf, 10, 6)
    for j in range(3):
        q = j * 2.1 + i
        s.ball((x + math.cos(q) * 0.5, -0.45 + 0.08 * j, z + 0.35 + math.sin(q) * 0.2), 0.11, (red, gold, cloud)[(i + j) % 3], 6, 4)
s.make('trees', col, 180)

# Plaza y camino a la playa.
s = Shape()
for r0, r1, y, m in ((0, 11.6, -0.99, stone), (11.6, 12.2, -0.93, stone2), (8.2, 8.7, -0.975, stone2)):
    ring = lambda r: [(math.cos(TAU * i / 64) * r, y, math.sin(TAU * i / 64) * r) for i in range(64)]
    s.rings([[(0, y, 0)] if r0 == 0 else ring(r0), ring(r1)], m)
path = []
for i in range(22):
    t = i / 21
    x, z = -2.6 - 9 * t + 2.2 * math.sin(t * 6), -11.5 - 22 * t
    path.append([(x - 1.5, ground(x - 1.5, z) + 0.09, z), (x, ground(x, z) + 0.12, z), (x + 1.5, ground(x + 1.5, z) + 0.09, z)])
s.rings(path, stone, close=False)
s.make('plaza', col, 60)

# Grada baja con asientos de colores: deja ver el paisaje por encima del público.
s = Shape()
for k in range(3):
    s.box((0, -1 + (0.1 + 0.55 * k) / 2, -5.2 - 0.95 * k), (23.6, 0.1 + 0.55 * k, 0.98), wall, 0.05)
    for i in range(26):
        x = (i - 12.5) * 0.85 + (k % 2) * 0.4
        s.box((x, -0.62 + 0.55 * k, -5.52 - 0.95 * k), (0.62, 0.62, 0.09), (blue, red, gold)[(i // 6) % 3], 0.04)
s.tube([(-11.8, 1.1, -7.75), (11.8, 1.1, -7.75)], 0.05, wall, 8)
for i in range(14):
    x = -11.8 + i * 23.6 / 13
    s.tube([(x, 0, -7.75), (x, 1.1, -7.75)], 0.035, wall, 6)
for i, x in enumerate((-12.6, -7.6, 7.6, 12.6)):  # mástiles y banderines
    s.tube([(x, -1, -8.6), (x, 5.6, -8.6)], 0.07, wall, 8)
    s.ball((x, 5.72, -8.6), 0.14, gold, 10, 6)
    m = (red, blue, gold, red)[i]
    for sgn in (0, 0.02):
        s.rings([[(x + 0.06 + 1.7 * u / 6, 5.4 - h, -8.6 + sgn + 0.13 * math.sin(u * 1.2)) for u in range(7)] for h in (0, 0.55, 1.1)], m, close=False)
for a, b in ((-12.6, -7.6), (7.6, 12.6)):
    pts = [(a + (b - a) * t / 16, 3.9 - 0.9 * math.sin(math.pi * t / 16), -8.6) for t in range(17)]
    s.tube(pts, 0.018, wall, 5)
    for i in range(1, 16):
        p = pts[i]
        s.rings([[(p[0] - 0.14, p[1], p[2]), (p[0] + 0.14, p[1], p[2])], [(p[0], p[1] - 0.34, p[2])]], (red, gold, blue)[i % 3], close=False)
s.make('stands', col, 40)

s = Shape()
for x, y, z, k in ((-70, 34, -150, 1.5), (-28, 44, -170, 1.9), (22, 33, -150, 1.3), (62, 42, -160, 1.8), (-110, 46, -120, 1.7), (105, 36, -110, 1.4), (-6, 27, -185, 1.0), (-88, 24, -180, 1.0)):
    for dx, dy, r in ((-6.6, 0, 2.6), (-3.2, 1.1, 3.9), (0.8, 2, 4.8), (4.8, 0.9, 3.7), (8, 0, 2.4)):
        s.ball((x + dx * k, y + dy * k, z), (r * k * 1.1, r * k * 0.85, r * k * 0.8), cloud, 13, 7)
s.make('clouds', col, 180)

# Globos: cada uno con su origen, para que floten.
for name, ms in (('balloon_a', (red, wall, gold)), ('balloon_b', (blue, wall, roof))):
    s = Shape()
    prof = [(0.35, -3.2), (0.95, -2.3), (1.95, -0.9), (2.35, 0.4), (2.05, 1.6), (1.2, 2.45), (0, 2.75)]
    for j in range(12):
        rows = [[(r * math.cos((j + q / 2) * TAU / 12), y, r * math.sin((j + q / 2) * TAU / 12)) for q in range(3)] if r else [(0, y, 0)] for r, y in prof]
        s.rings(rows, ms[j % 3], close=False)
    s.box((0, -4.5, 0), (0.85, 0.7, 0.85), wood, 0.1)
    for a in range(4):
        q = a * TAU / 4 + TAU / 8
        s.tube([(math.cos(q) * 0.5, -4.2, math.sin(q) * 0.5), (math.cos(q) * 0.38, -3.2, math.sin(q) * 0.38)], 0.025, wood, 5)
    s.make(name, col, 60)
for name, m in (('boat_a', red), ('boat_b', blue)):
    s = Shape()
    rows = []
    for i in range(9):
        t = i / 8
        w = 0.75 * math.sin(math.pi * min(1, 0.12 + t * 0.88)) ** 0.6 if i else 0.4
        x = -1.9 + 3.9 * t
        rows.append([(x, 0.55, -w), (x, 0.0, -w * 0.7), (x, -0.25, 0), (x, 0.0, w * 0.7), (x, 0.55, w), (x, 0.42, 0)])
    s.rings(rows, wall)
    s.tube([(0.1, 0.4, 0), (0.1, 4.6, 0)], 0.05, wood, 6)
    for z in (0, 0.03):
        s.rings([[(0.0, 4.4, z)], [(0.0, 0.9, z), (-1.0, 0.85, z + 0.18), (-1.9, 0.9, z)]], m, close=False)
        s.rings([[(0.2, 4.1, z)], [(0.2, 0.9, z), (1.0, 0.8, z + 0.14), (1.75, 0.9, z)]], wall, close=False)
    s.make(name, col, 60)
export(col, ROOT + '/public/models/park.glb')
