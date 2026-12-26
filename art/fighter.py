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

# Al recibir: cejas arrugadas y dientes apretados.
s = Shape()
for k in (-1, 1):
    s.tube([face(k * x, 0.33 + dy, 0.006) for x, dy in ((0.03, 0.012), (0.075, -0.006), (0.12, -0.012))], [0.012, 0.014, 0.008], hair, 10)
top = [face(-0.056 + 0.112 * i / 14, 0.15 + 0.012 * math.sin(math.pi * i / 14), 0.004) for i in range(15)]
low = [face(-0.056 + 0.112 * i / 14, 0.15 - 0.03 * math.sin(math.pi * i / 14) ** 0.6, 0.004) for i in range(15)]
s.rings([top, low], white, close=False)
s.tube(top + low[::-1] + top[:1], 0.0055, dark, 8, caps=False)
s.tube([a.lerp(b, 0.5) + Vector((0, 0, 0.001)) for a, b in zip(top, low)], 0.0022, dark, 6)
s.make('face_dolor', col, 60, head)

# Párpados: bajan desde arriba (rig.ts los escala); cerrados tapan el ojo entero.
s = Shape()
for k in (-1, 1):
    s.ball(face(k * 0.081, 0.261, -0.012), (0.047, 0.062, 0.037), skin, 22, 14)
s.make('lids', col, 60, head)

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

# Tronco: de la cintura a los hombros (0.42). La cadera va aparte (pelvis) para que el cuerpo gire por la cintura.
def bump(x, y, cx, cy, rx, ry):
    return math.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2)


def trunk(s, rows, m, form, seg=44, square=0.86):
    """Volumen con ancho, fondo delante y fondo detrás a cada altura; `form` añade el relieve."""
    out = []
    for y, w, front, back in rows:
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            c, k = math.cos(a), math.sin(a)
            x = w * math.copysign(abs(c) ** square, c)
            z = (front if k > 0 else back) * math.copysign(abs(k) ** square, k)
            ring.append((x, y, z + form(x, y, k)))
        out.append(ring)
    return s.rings(out, m)


def chest(x, y, k):
    if k > 0:  # pectorales, surco central y algo de vientre
        return k * (0.017 * (bump(x, y, 0.075, 0.305, 0.062, 0.062) + bump(x, y, -0.075, 0.305, 0.062, 0.062)) - 0.006 * bump(x, y, 0, 0.3, 0.016, 0.08) + 0.007 * bump(x, y, 0, 0.14, 0.07, 0.06))
    # omóplatos y línea de la espalda
    return k * (0.013 * (bump(x, y, 0.085, 0.315, 0.06, 0.07) + bump(x, y, -0.085, 0.315, 0.06, 0.07)) - 0.009 * bump(x, y, 0, 0.25, 0.018, 0.14))


s = Shape()
trunk(s, [(0.035, 0.146, 0.112, 0.108), (0.075, 0.149, 0.116, 0.108), (0.12, 0.15, 0.118, 0.107), (0.17, 0.156, 0.119, 0.111), (0.215, 0.166, 0.121, 0.118),
          (0.255, 0.177, 0.124, 0.125), (0.29, 0.184, 0.126, 0.129), (0.325, 0.185, 0.123, 0.128), (0.355, 0.179, 0.115, 0.121), (0.382, 0.164, 0.102, 0.109),
          (0.405, 0.139, 0.088, 0.096), (0.424, 0.108, 0.077, 0.084), (0.44, 0.079, 0.069, 0.072)], shirt, chest)
s.torus((0, 0.44, 0), 0.07, 0.012, white, s=(1.08, 1, 0.95), seg=32)
s.make('torso', col, 60)

s = Shape()
trunk(s, [(-0.118, 0.03, 0.03, 0.03), (-0.112, 0.085, 0.065, 0.07), (-0.085, 0.142, 0.1, 0.108), (-0.045, 0.166, 0.118, 0.13), (0.0, 0.167, 0.121, 0.131), (0.04, 0.16, 0.119, 0.122), (0.085, 0.153, 0.119, 0.113)],
      shorts, lambda x, y, k: k * 0.012 * (bump(x, y, 0.07, -0.02, 0.055, 0.05) + bump(x, y, -0.07, -0.02, 0.055, 0.05)) if k < 0 else 0)
s.rings([[(0, -0.121, 0)], [(math.cos(TAU * j / 44) * 0.03, -0.118, math.sin(TAU * j / 44) * 0.03) for j in range(44)]], shorts)
# Cinturilla elástica con hebilla y cordón.
band = [(0.05, 0.161, 0.124, 0.123), (0.056, 0.167, 0.129, 0.128), (0.088, 0.164, 0.128, 0.125), (0.094, 0.157, 0.122, 0.119)]
trunk(s, band, accent, lambda x, y, k: 0)
s.ball((0, 0.072, 0.127), (0.04, 0.026, 0.012), white, 20, 10)
s.ball((0, 0.072, 0.133), (0.03, 0.018, 0.011), accent, 20, 10)
for k in (-1, 1):
    s.tube([(k * 0.008, 0.05, 0.128), (k * 0.014, 0.025, 0.132), (k * 0.017, -0.004, 0.131)], [0.0045, 0.0045, 0.006], white, 8)
s.make('pelvis', col, 60)


def limb(ln, r0, r1):
    """Hueso forrado, con las dos puntas redondas para que la articulación cierre al doblar."""
    p = [(0, -r0 * 0.95), (r0 * 0.5, -r0 * 0.8), (r0 * 0.87, -r0 * 0.45), (r0, 0)]
    p += [(r0 + (r1 - r0) * i / 11, ln * i / 11) for i in range(1, 11)]
    return p + [(r1, ln), (r1 * 0.87, ln + r1 * 0.45), (r1 * 0.5, ln + r1 * 0.8), (0, ln + r1 * 0.95)]


def muscle(s, prof, m, *forms, seg=24):
    """Torno con músculos: cada uno es (altura, largo, ángulo, apertura, grosor). Ángulo 0 = +Z, hacia donde dobla el brazo."""
    rows = []
    for r, y in prof:
        if r < 1e-5:
            rows.append([(0, y, 0)])
            continue
        ring = []
        for j in range(seg):
            a = TAU * j / seg
            q = r
            for cy, ly, ca, la, g in forms:
                d = (a - ca + math.pi) % TAU - math.pi
                q += g * math.exp(-((y - cy) / ly) ** 2 - (d / la) ** 2)
            ring.append((math.sin(a) * q, y, math.cos(a) * q))
        rows.append(ring)
    return s.rings(rows, m)


# Mangas y perneras son un poco más anchas que el músculo: la piel no las atraviesa.
s = Shape()
muscle(s, limb(0.2, 0.056, 0.047), skin, (0.105, 0.045, 0, 0.95, 0.012), (0.095, 0.05, math.pi, 1.0, 0.008))  # bíceps y tríceps
s.lathe([(0, -0.08), (0.05, -0.064), (0.075, -0.024), (0.082, 0.02), (0.08, 0.06), (0.076, 0.094), (0.078, 0.099), (0.076, 0.105), (0.055, 0.1)], shirt, seg=24)
s.torus((0, 0.097, 0), 0.0765, 0.005, white, seg=28, sec=8)
s.make('upperArm', col, 60)
s = Shape()
muscle(s, limb(0.19, 0.049, 0.039), skin, (0.055, 0.045, 0, 1.3, 0.011), (0.06, 0.05, math.pi, 1.2, 0.007))
s.make('foreArm', col, 60)
s = Shape()
muscle(s, limb(0.28, 0.074, 0.055), skin, (0.18, 0.075, 0, 1.0, 0.009), (0.17, 0.08, math.pi, 0.9, 0.008))
s.lathe([(0, -0.088), (0.06, -0.072), (0.092, -0.024), (0.101, 0.04), (0.108, 0.13), (0.114, 0.195), (0.112, 0.204), (0.098, 0.204), (0.08, 0.18)], shorts, seg=26)
s.torus((0, 0.19, 0), 0.1125, 0.006, white, seg=28, sec=8)
s.make('thigh', col, 60)
s = Shape()
muscle(s, limb(0.28, 0.054, 0.041), skin, (0.09, 0.055, math.pi, 0.95, 0.02), (0.0, 0.032, 0, 0.7, 0.009))  # gemelo y rótula
s.lathe([(0.048, 0.168), (0.057, 0.172), (0.06, 0.18), (0.058, 0.192), (0.052, 0.2), (0.053, 0.28)], white, seg=24)
for i, y in enumerate((0.178, 0.194)):
    s.torus((0, y, 0), 0.0585 - i * 0.003, 0.0045, accent, seg=28, sec=8)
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
s.box((0, -0.004, -0.074), (0.062, 0.05, 0.014), accent, 0.006)  # cierre de la correa
s.make('glove_cuff', col, 50, g)


def skin_of(o, d, out, c=(0, 0.115, 0)):
    """Punto de la superficie de `o` en la dirección `d` desde `c`, separado `out`."""
    d = Vector(d).normalized()
    p = Vector(c) + d * 0.4
    ok, hit, n, _ = o.ray_cast((p.x, -p.z, p.y), (-d.x, d.z, -d.y))
    assert ok, d
    hit += n * out
    return Vector((hit.x, hit.z, -hit.y))


bpy.context.view_layer.update()
s = Shape()  # ribetes: herradura en el dorso, costura de los nudillos y parche redondo
s.tube([skin_of(g, (math.cos(a) * 0.62, math.sin(a) * 0.95 + 0.05, -0.55), 0.0005) for a in [-0.75 + i * (math.pi + 1.5) / 30 for i in range(31)]], 0.0042, white, 8)
s.tube([skin_of(g, (math.sin(a), 0.95, 0.62 - 0.25 * math.cos(a)), 0) for a in [-0.8 + i * 1.6 / 16 for i in range(17)]], 0.003, white, 6)
hub = skin_of(g, (0, 0.02, -1), 0)
s.ball(hub, (0.034, 0.034, 0.007), white, 24, 8)
s.ball(hub + Vector((0, 0, -0.004)), (0.024, 0.024, 0.007), accent, 24, 8)
s.make('glove_trim', col, 60, g)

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
