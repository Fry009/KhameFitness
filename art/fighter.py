"""Personaje articulado: public/models/fighter.glb.

Cada nodo se llama como la articulación que lo mueve (ver src/characters/rig.ts) y tiene el origen en ella;
cada material, como lo que colorea. Los huesos van de 0 a +Y.
"""
col = start('fighter')
skin, hair = mat('skin', '#f2b98c'), mat('hair', '#4a2c1c')
shirt, shorts = mat('shirt', '#1f5fd6'), mat('shorts', '#24262d')
gloves, eyes = mat('gloves', '#e5383b', 0.3), mat('eyes', '#2a1c16', 0.25)
white, dark = mat('white', '#fffaf0'), mat('dark', '#3b2320')
shoe, accent, blush = mat('shoe', '#ffffff'), mat('accent', '#ffc531'), mat('blush', '#f0826e')

HC = Vector((0, 0.235, 0))           # centro de la cabeza
HS = Vector((0.222, 0.212, 0.205))   # semiejes


def face(x, y, out=0.0):
    """Punto de la superficie de la cara a esa altura, separado `out`."""
    k = 1 - (x / HS.x) ** 2 - ((y - HC.y) / HS.y) ** 2
    return Vector((x, y, HC.z + HS.z * math.sqrt(max(k, 0)) + out))


# Cabeza: origen en la base del cuello.
s = Shape()
s.lathe([(0, -0.05), (0.066, -0.04), (0.06, 0.03), (0.075, 0.08)], skin)
s.ball(HC, HS, skin, 36, 24)
s.ball(face(0, 0.212, 0.004), (0.034, 0.028, 0.03), skin, 16, 10)
for k in (-1, 1):
    s.ball((k * 0.216, 0.225, -0.005), (0.03, 0.05, 0.036), skin, 14, 10)
    s.ball(face(k * 0.082, 0.262, -0.012), (0.043, 0.058, 0.022), white, 20, 12)
    s.ball(face(k * 0.077, 0.259, 0.002), (0.028, 0.042, 0.014), eyes, 18, 12)
    s.ball(face(k * 0.077 + 0.01, 0.278, 0.013), 0.0095, white, 10, 8)
    s.ball(face(k * 0.135, 0.186, -0.006), (0.03, 0.019, 0.009), blush, 14, 8, rot=Matrix.Rotation(k * 0.7, 3, 'Y'))
head = s.make('head', col)

for name, tilt, y in (('sonrisa', 0.012, 0.345), ('serio', -0.006, 0.334), ('fiero', -0.03, 0.332)):
    s = Shape()
    for k in (-1, 1):
        arc = [(0.045, -tilt * -1), (0.08, 0.008), (0.118, -tilt)] if name != 'fiero' else [(0.035, -0.016), (0.08, 0.0), (0.118, 0.018)]
        s.tube([face(k * x, y + dy, 0.004) for x, dy in arc], [0.009, 0.0125, 0.008], hair, 10)
    if name == 'sonrisa':  # boca abierta con dientes
        top = [face(-0.055 + 0.11 * i / 12, 0.152 - 0.01 * math.sin(math.pi * i / 12), 0.004) for i in range(13)]
        low = [face(-0.055 + 0.11 * i / 12, 0.152 - 0.052 * math.sin(math.pi * i / 12), 0.003) for i in range(13)]
        mid = [a.lerp(b, 0.36) + Vector((0, 0, 0.002)) for a, b in zip(top, low)]
        s.rings([top, low], dark, close=False)
        s.rings([[p + Vector((0, 0, 0.002)) for p in top], mid], white, close=False)
    elif name == 'serio':
        s.tube([face(x, 0.137 + abs(x) * 0.08, 0.002) for x in (-0.036, 0, 0.036)], 0.0075, dark, 10)
    else:
        s.tube([face(x, 0.132 - abs(x) * 0.18, 0.001) for x in (-0.05, -0.025, 0, 0.025, 0.05)], [0.012, 0.018, 0.02, 0.018, 0.012], dark, 10)
        s.tube([face(x, 0.134 - abs(x) * 0.16, 0.013) for x in (-0.036, 0, 0.036)], 0.008, white, 8)
    s.make(f'face_{name}', col, 60, head)

# Pelo: volúmenes fundidos en una sola masa suave, no bolas sueltas.
back = Matrix.Rotation(-0.42, 3, 'X')


def cap(grow, top=0.5):
    return Shape().ball(HC + Vector((0, 0.008, -0.012)), HS + Vector((grow, grow, grow)), hair, 32, 14, top, back)


def solid_cap(s, grow):
    """Casquete con grosor, para poder fundirlo con mechones."""
    for i in range(46):
        a = i * 2.39996
        y = 1 - i / 45 * 0.92
        r = math.sqrt(1 - y * y)
        p = back @ Vector((math.cos(a) * r * HS.x, y * HS.y, math.sin(a) * r * HS.z))
        s.ball(HC + p * 0.88 + Vector((0, 0.008, -0.014)), 0.058 + grow, hair, 10, 7)
    return s


s = solid_cap(Shape(), 0.0)
for i in range(6):  # flequillo peinado hacia un lado
    x = -0.13 + i * 0.05
    y = 0.418 - x * x * 3.4
    s.tube([(x - 0.03, y - 0.004, -0.04), (x, y, 0.075), (x + 0.045, y - 0.045, 0.165 - abs(x) * 0.25)], [0.045, 0.043, 0.016], hair)
melt(s.make('hair_corto', col, parent=head))

s = cap(0.008, 0.46)
for i in range(8):
    a = -0.8 + i * 0.33
    d = Vector((0, math.cos(a), -math.sin(a)))
    s.tube([HC + d * 0.18, HC + d * 0.25, HC + d * (0.31 if 0 < i < 6 else 0.28) + Vector((0, 0.01, -0.02))], [0.04, 0.034, 0.013], hair)
s.make('hair_cresta', col, parent=head)

s = solid_cap(Shape(), 0.008)
for i in range(11):  # melena hasta los hombros
    a = math.pi * (0.94 + 1.12 * i / 10)
    x, z = math.cos(a), math.sin(a)
    s.tube([(x * 0.19, 0.34, z * 0.17), (x * 0.235, 0.2, z * 0.215), (x * 0.23, 0.05, z * 0.21 - 0.01), (x * 0.245, -0.01, z * 0.225)], [0.05, 0.052, 0.045, 0.02], hair)
for k in (-1, 1):
    s.tube([(k * 0.02, 0.435, 0.07), (k * 0.1, 0.4, 0.14), (k * 0.185, 0.29, 0.1)], [0.045, 0.036, 0.02], hair)
melt(s.make('hair_melena', col, parent=head))

s = solid_cap(Shape(), 0.0)
for i in range(7):
    x = -0.12 + i * 0.04
    s.tube([(x * 1.15, 0.37 - abs(x) * 0.3, 0.155 - abs(x) * 0.3), (x * 0.8, 0.44, 0.05), (0, 0.45, -0.07)], [0.018, 0.034, 0.05], hair)
o = melt(s.make('hair_moño', col, parent=head))
s = Shape()
s.ball((0, 0.5, -0.09), (0.082, 0.075, 0.08), hair, 20, 14)
s.torus((0, 0.442, -0.08), 0.048, 0.016, accent, rot=Matrix.Rotation(-0.15, 3, 'X'))
s.make('hair_moño_lazo', col, parent=head)

s = Shape()
for i in range(44):  # rizos
    y = 1 - i / 43 * 1.15
    a, r = i * 2.39996, math.sqrt(max(0, 1 - y * y))
    p = back @ Vector((math.cos(a) * r, y, math.sin(a) * r))
    if p.z > 0.6 and p.y < 0.7:
        continue
    s.ball(HC + Vector((p.x * 0.215, p.y * 0.215, p.z * 0.2 - 0.012)), 0.062, hair, 10, 7)
melt(s.make('hair_rizado', col, parent=head), 0.012, 2, 0.35)

s = Shape()  # gorra con visera, botón y costuras
s.ball(HC + Vector((0, 0.03, -0.006)), HS + Vector((0.016, 0.014, 0.018)), hair, 36, 14, 0.5, Matrix.Rotation(-0.1, 3, 'X'))
s.ball((0, 0.482, -0.03), (0.018, 0.01, 0.018), accent, 12, 8)
rows = []
for h in (0.0, 0.013):
    rows.append([(math.cos(a) * 0.175, 0.292 + h - 0.028 * abs(math.cos(a)) ** 2, 0.14 + math.sin(a) * 0.185) for a in [math.pi * i / 18 for i in range(19)]])
s.rings([rows[0], rows[1]], hair, close=True)
for r in rows:
    s.rings([[(0, r[9][1] + 0.004, 0.13)], r], hair, close=False)
s.tube([HC + Vector((math.cos(a) * 0.239, 0.06 + 0.022 * -math.sin(a), math.sin(a) * 0.222 - 0.004)) for a in [TAU * i / 28 for i in range(29)]], 0.009, accent, 8, caps=False)
s.make('hair_gorra', col, 50, head)

s = Shape()
for k in (-1, 1):
    s.tube([face(k * 0.082 + math.cos(a) * 0.056, 0.26 + math.sin(a) * 0.054, 0) * 1 + Vector((0, 0, 0.026)) for a in [TAU * i / 24 for i in range(25)]], 0.0075, dark, 8, caps=False)
    s.tube([face(k * 0.137, 0.268, 0.026), (k * 0.2, 0.272, 0.1), (k * 0.232, 0.262, -0.01)], 0.007, dark, 8)
s.tube([face(-0.028, 0.268, 0.024), face(0, 0.274, 0.026), face(0.028, 0.268, 0.024)], 0.007, dark, 8)
s.make('extra_gafas', col, parent=head)
s = Shape()
for k in (-1, 1):
    s.tube([face(0, 0.176, 0.012), face(k * 0.04, 0.174, 0.016), face(k * 0.078, 0.158, 0.012), face(k * 0.098, 0.172, 0.008)], [0.017, 0.022, 0.015, 0.006], hair, 12)
s.make('extra_bigote', col, parent=head)
s = Shape()
for i in range(15):
    a = -1.45 + i * 2.9 / 14
    s.tube([(math.sin(a) * 0.212, 0.19, math.cos(a) * 0.175), (math.sin(a) * 0.19, 0.105 - math.cos(a) * 0.02, math.cos(a) * 0.178), (math.sin(a) * 0.12, 0.055 - math.cos(a) * 0.03, math.cos(a) * 0.135)], [0.012 if abs(a) < 0.55 else 0.03, 0.036, 0.034], hair)
melt(s.make('extra_barba', col, parent=head), 0.01, 4, 0.35)
s = Shape()
s.torus((0, 0.338, -0.004), 0.2, 0.017, accent, s=(1.03, 1.7, 0.97), rot=Matrix.Rotation(-0.1, 3, 'X'))
s.make('extra_cinta', col, parent=head)

# Tronco: de cadera (0) a hombros (0.42), con cuello, cinturón y hebilla.
s = Shape()
B = (1.08, 1, 0.8)
s.lathe([(0.15, 0.04), (0.151, 0.1), (0.153, 0.17), (0.164, 0.25), (0.172, 0.32), (0.166, 0.375), (0.138, 0.415), (0.095, 0.438), (0.07, 0.443)], shirt, s=B, seg=32)
s.torus((0, 0.44, 0), 0.07, 0.013, white, s=(1.08, 1, 0.92), seg=28)
s.lathe([(0, -0.115), (0.07, -0.11), (0.13, -0.075), (0.157, -0.02), (0.16, 0.05), (0.155, 0.075)], shorts, s=B, seg=32)
s.torus((0, 0.07, 0), 0.153, 0.017, accent, s=(1.08, 1.5, 0.82), seg=36)
s.ball((0, 0.07, 0.137), (0.042, 0.032, 0.014), accent, 20, 10)
s.make('torso', col, 60)


def limb(ln, r0, r1, bulge=1.0):
    p = [(0, -r0 * 0.95), (r0 * 0.5, -r0 * 0.8), (r0 * 0.87, -r0 * 0.45), (r0, 0)]
    for i in range(1, 5):
        t = i / 5
        p.append(((r0 + (r1 - r0) * t) * (1 + (bulge - 1) * math.sin(math.pi * t)), ln * t))
    return p + [(r1, ln), (r1 * 0.87, ln + r1 * 0.45), (r1 * 0.5, ln + r1 * 0.8), (0, ln + r1 * 0.95)]


s = Shape()
s.lathe(limb(0.2, 0.058, 0.05), skin, seg=18)
s.lathe([(0, -0.078), (0.05, -0.06), (0.073, -0.02), (0.079, 0.03), (0.077, 0.098), (0.071, 0.105), (0.055, 0.1)], shirt, seg=20)
s.make('upperArm', col, 60)
s = Shape()
s.lathe(limb(0.19, 0.05, 0.044, 1.08), skin, seg=18)
s.make('foreArm', col, 60)
s = Shape()  # la pernera acaba más abajo que el pantalón anterior: la piel ya no la atraviesa
s.lathe(limb(0.28, 0.07, 0.056), skin, seg=18)
s.lathe([(0, -0.085), (0.06, -0.07), (0.092, -0.02), (0.1, 0.05), (0.106, 0.19), (0.104, 0.2), (0.09, 0.2), (0.075, 0.18)], shorts, seg=22)
s.torus((0, 0.186, 0), 0.1045, 0.006, white, seg=24, sec=8)
s.make('thigh', col, 60)
s = Shape()
s.lathe(limb(0.28, 0.056, 0.046, 1.1), skin, seg=18)
s.lathe([(0.058, 0.15), (0.064, 0.155), (0.065, 0.175), (0.06, 0.185), (0.058, 0.28)], white, seg=20)
s.torus((0, 0.167, 0), 0.062, 0.007, accent, seg=24, sec=8)
s.make('shin', col, 60)

# Guante: muñeca en el origen, puño hacia +Y, nudillos redondos y pulgar fundido.
s = Shape()
s.ball((0, 0.125, 0.0), (0.108, 0.108, 0.1), gloves, 24, 16)
s.ball((0, 0.17, 0.02), (0.102, 0.078, 0.092), gloves, 24, 16)
s.ball((0, 0.06, 0), (0.078, 0.06, 0.074), gloves, 20, 12)
s.tube([(0.055, 0.07, 0.035), (0.1, 0.1, 0.045), (0.098, 0.155, 0.055)], [0.038, 0.044, 0.036], gloves, 14)
g = melt(s.make('glove', col), 0.009, 8, 0.22)
s = Shape()
s.lathe([(0, -0.03), (0.05, -0.032), (0.056, -0.045), (0.068, -0.045), (0.074, -0.035), (0.074, 0.028), (0.068, 0.04), (0.05, 0.04)], white, seg=24)
s.torus((0, -0.004, 0), 0.0745, 0.007, accent, s=(1, 1.4, 1), seg=28, sec=8)
s.make('glove_cuff', col, 50, g)

# Zapatilla: tobillo en el origen, punta hacia +Z.
s = Shape()
s.ball((0, -0.022, 0.075), (0.071, 0.05, 0.085), shoe, 20, 12)
s.ball((0, -0.012, -0.005), (0.063, 0.062, 0.068), shoe, 20, 12)
s.ball((0, 0.012, 0.03), (0.05, 0.045, 0.07), shoe, 18, 10)
o = melt(s.make('shoe', col), 0.009, 6, 0.3)
s = Shape()
s.lathe([(0, -0.02), (0.9, -0.02), (1, -0.008), (1, 0.008), (0.9, 0.018), (0, 0.018)], accent, (0, -0.066, 0.045), (0.076, 1, 0.12), 28)
s.make('shoe_sole', col, 50, o)

# El origen de cada pieza ya es su articulación; en Blender se separan solo para mirarlas.
export(col, ROOT + '/public/models/fighter.glb')
