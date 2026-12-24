"""Decorado de los seis mundos: public/models/props.glb

`<mundo>_a` va a los lados del camino y `<mundo>_c` es el detalle pequeño junto al borde. Se dibujan por instancias:
pocos triángulos. Los materiales que empiezan por `glow` no reciben sombra: se ven encendidos.
"""
import random

R = random.Random(4)
col = start('props')
white = mat('p_white', '#fffdf6')

# Bosque: copas esponjosas y setas.
lf, lf2, bark = mat('p_leaf', '#46ab3f'), mat('p_leaf2', '#74cc4c'), mat('p_bark', '#a56c3b')
s = Shape()
s.lathe([(0.42, -0.1), (0.26, 0.25), (0.2, 0.9), (0.17, 1.9)], bark, seg=9)
s.ball((0, 3.0, 0), (1.1, 1.0, 1.1), lf, 12, 8)
s.ball((0.3, 3.65, 0.1), (0.7, 0.6, 0.7), lf2, 10, 6)
for i in range(3):
    a = i * TAU / 3
    s.ball((math.cos(a) * 0.72, 2.35 + 0.15 * i, math.sin(a) * 0.72), 0.72, lf if i else lf2, 10, 6)
s.make('bosque_a', col, 180)
s = Shape()
s.lathe([(0.2, -0.05), (0.14, 0.2), (0.13, 0.42)], white, seg=10)
s.lathe([(0.12, 0.36), (0.46, 0.34), (0.5, 0.42), (0.42, 0.62), (0.24, 0.76), (0, 0.8)], mat('p_red', '#ef4b45'), seg=14)
for i in range(6):
    a = i * 2.4
    r = 0.14 + 0.055 * i
    s.ball((math.cos(a) * r, 0.785 - r * r * 1.25, math.sin(a) * r), (0.07, 0.035, 0.07), white, 7, 4)
s.make('bosque_c', col, 60)

# Templo: columnas estriadas con hiedra y bloques tallados.
st, st2, ivy = mat('p_sand', '#f1dcae'), mat('p_sand2', '#d9b97c'), mat('p_ivy', '#43b39b')
s = Shape()
s.box((0, 0.2, 0), (1.35, 0.4, 1.35), st2, 0.1)
s.box((0, 0.5, 0), (1.12, 0.22, 1.12), st, 0.08)
rows = []
for y, r in ((0.6, 0.5), (0.8, 0.44), (2.2, 0.42), (3.6, 0.38), (3.75, 0.44)):
    rows.append([((r - (0.035 if j % 2 else 0)) * math.cos(j * TAU / 20), y, (r - (0.035 if j % 2 else 0)) * math.sin(j * TAU / 20)) for j in range(20)])
s.rings(rows, st)
s.box((0, 3.9, 0), (1.15, 0.26, 1.15), st, 0.09)
s.box((0, 4.18, 0), (1.45, 0.32, 1.45), ivy, 0.12)
s.tube([(0.45 * math.cos(t * 0.75), 1.0 + t * 0.24, 0.45 * math.sin(t * 0.75)) for t in range(11)], 0.055, ivy, 6)
s.make('templo_a', col, 40)
s = Shape()
s.box((0, 0.36, 0), (0.85, 0.74, 0.85), st, 0.12)
s.torus((0, 0.38, 0.43), 0.19, 0.045, mat('p_gold', '#ffc531', 0.3), seg=16, sec=6, rot=Matrix.Rotation(math.pi / 2, 3, 'X'))
s.ball((0.1, 0.78, -0.1), (0.34, 0.14, 0.3), ivy, 9, 5)
s.make('templo_c', col, 40)

# Cueva: racimos de cristal, estalactitas redondeadas y gemas.
cr, cr2, rock = mat('glow_cyan', '#7ef0f5'), mat('p_cyan', '#4cc7dc', 0.2), mat('p_cave', '#6a78c8')


def crystal(s, x, z, h, r, lean, a, m):
    d = Vector((math.cos(a) * lean, 1, math.sin(a) * lean)).normalized()
    u = d.cross(Vector((0, 0, 1))).normalized()
    w = d.cross(u)
    ring = lambda k, q: [Vector((x, 0, z)) + d * k + (u * math.cos(j * TAU / 6) + w * math.sin(j * TAU / 6)) * q for j in range(6)]
    s.rings([ring(-0.1, r * 0.8), ring(h * 0.72, r), [Vector((x, 0, z)) + d * h]], m)


s = Shape()
crystal(s, 0, 0, 2.7, 0.46, 0.0, 0, cr2)
for i in range(4):
    crystal(s, math.cos(i * 1.6) * 0.42, math.sin(i * 1.6) * 0.42, 1.1 + 0.28 * i, 0.25, 0.45, i * 1.6, cr if i % 2 else cr2)
s.lathe([(0, 5.0), (0.16, 5.12), (0.32, 5.7), (0.62, 6.7), (1.25, 7.6), (1.7, 8.4)], rock, (0.4, 0, 0.3), seg=10)
s.ball((-0.2, 0, 0), (1.05, 0.28, 1.0), rock, 10, 6)
s.make('cueva_a', col, 30)
s = Shape()
m = mat('glow_pink', '#e79bff')
crystal(s, 0, 0, 0.95, 0.24, 0.1, 1, m)
crystal(s, 0.24, 0.05, 0.6, 0.15, 0.5, 0, m)
crystal(s, -0.2, 0.12, 0.5, 0.14, 0.5, 2.6, m)
s.make('cueva_c', col, 30)

# Volcán: rocas redondeadas y volcancitos con la boca encendida.
rk, rk2, lava, lava2 = mat('p_rock', '#8d5a5e'), mat('p_rock2', '#a96b62'), mat('glow_lava', '#ff7a2a'), mat('glow_lava2', '#ffd166')
s = Shape()
s.lathe([(1.75, -0.1), (1.35, 0.6), (0.85, 1.7), (0.52, 2.7), (0.46, 2.95), (0.36, 2.98), (0.3, 2.8)], rk, seg=14)
s.lathe([(0.34, 2.86), (0, 2.9)], lava2, seg=14)
for a, ln in ((0.4, 1.7), (2.4, 2.2), (4.4, 1.4)):
    pts, y = [], 2.98
    for i in range(6):
        y = 2.98 - ln * i / 5
        r = 0.47 + max(0, 2.75 - y) * 0.43
        pts.append((math.cos(a + 0.12 * math.sin(i * 2)) * r, y, math.sin(a + 0.12 * math.sin(i * 2)) * r))
    s.tube(pts, [0.13, 0.13, 0.12, 0.11, 0.12, 0.15], lava, 7)
for x, z, r in ((1.35, 0.5, 0.62), (-1.2, 0.8, 0.75), (-0.4, 1.4, 0.45)):
    s.ball((x, r * 0.45, z), (r, r * 0.85, r), rk2, 9, 6)
s.make('volcan_a', col, 50)
s = Shape()
s.lathe([(0.86, 0.075), (0, 0.08)], lava, seg=16)
s.lathe([(0.5, 0.09), (0, 0.095)], lava2, (0.1, 0, 0.08), seg=12)
s.torus((0, 0.05, 0), 0.92, 0.1, rk2, s=(1, 1, 1), seg=16, sec=6)
s.make('volcan_c', col, 50)

# Ciudad: bloques claros con ventanas, toldo y azotea ajardinada.
wl, wn, tr, gr = mat('p_cream', '#fff1dc'), mat('p_window', '#6fc3ee', 0.15), mat('p_terra', '#f0855a'), mat('p_green', '#62bd4c')
s = Shape()
s.box((0, 2.1, 0), (2.4, 4.4, 2.4), wl, 0.2)
s.box((0, 4.35, 0), (2.65, 0.26, 2.65), tr, 0.1)
for q in range(4):
    c, n = math.cos(q * TAU / 4), math.sin(q * TAU / 4)
    for y in (1.75, 2.75, 3.65):
        for u in (-0.62, 0, 0.62):
            s.box((c * 1.2 + n * u, y, n * 1.2 - c * u), (0.44, 0.58, 0.08), wn, 0.03, TAU / 4 - q * TAU / 4)
    s.box((c * 1.32, 1.05, n * 1.32), (2.0, 0.16, 0.5), tr, 0.06, TAU / 4 - q * TAU / 4)
s.ball((0.45, 4.6, 0.3), (0.6, 0.45, 0.6), gr, 9, 5)
s.ball((-0.5, 4.55, -0.3), (0.45, 0.35, 0.45), gr, 8, 5)
s.make('ciudad_a', col, 40)
s = Shape()
s.lathe([(0, 0), (0.28, 0), (0.38, 0.42), (0.33, 0.46), (0, 0.42)], tr, seg=12)
s.ball((0, 0.72, 0), (0.42, 0.4, 0.42), gr, 10, 6)
for i in range(5):
    s.ball((math.cos(i * 1.3) * 0.33, 0.8 + 0.06 * (i % 3), math.sin(i * 1.3) * 0.33), 0.075, white, 6, 4)
s.make('ciudad_c', col, 50)

# Estación: torres blancas, anillos encendidos y farolas flotantes.
hull, tq, pk = mat('p_hull', '#f2f8ff', 0.25), mat('glow_aqua', '#4df3d2'), mat('glow_rose', '#ff7aa2')
s = Shape()
s.lathe([(0.95, -0.1), (0.8, 0.3), (0.5, 0.7), (0.46, 2.6), (0.62, 3.3), (0.72, 3.9), (0.6, 4.4), (0.3, 4.75), (0, 4.85)], hull, seg=16)
for y, r in ((0.95, 0.5), (1.6, 0.49), (2.25, 0.48)):
    s.lathe([(r, y), (r + 0.03, y + 0.04), (r, y + 0.08)], tq, seg=16)
s.lathe([(0.7, 3.62), (0.745, 3.72), (0.745, 3.98), (0.7, 4.1)], mat('p_visor', '#2d7fc4', 0.1), seg=16)
s.torus((0, 3.1, 0), 1.0, 0.055, tq, seg=22, sec=6)
s.tube([(0, 4.8, 0), (0, 5.35, 0)], 0.035, hull, 6)
s.ball((0, 5.45, 0), 0.12, pk, 8, 6)
s.make('futuro_a', col, 50)
s = Shape()
s.ball((0, 1.05, 0), 0.24, tq, 12, 8)
s.torus((0, 1.05, 0), 0.37, 0.035, hull, seg=18, sec=6, rot=Matrix.Rotation(0.5, 3, 'X'))
s.lathe([(0.34, 0), (0.26, 0.12), (0, 0.16)], hull, seg=12)
s.make('futuro_c', col, 50)
export(col, ROOT + '/public/models/props.glb')
