"""Piezas comunes para modelar en Blender el arte de KhameBox.

Se trabaja en los ejes del juego (X derecha, Y arriba, +Z hacia la cámara) y se convierte al crear el objeto.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

SCENE = 'KhameFitness'
TAU = math.tau


def start(prefix):
    """Escena propia: no toca nada de lo que haya en las demás. `prefix` es la colección que se rehace."""
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    bpy.context.window.scene = sc
    old = bpy.data.collections.get(prefix)
    if old:
        for o in list(old.all_objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(old)
    bpy.data.orphans_purge(do_recursive=True)
    col = bpy.data.collections.new(prefix)
    sc.collection.children.link(col)
    return col


def rgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


def mat(name, color, rough=0.6):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = rgb(color)
    b.inputs['Roughness'].default_value = rough
    m.diffuse_color = rgb(color)
    return m


class Shape:
    """Malla con varios materiales, en ejes del juego."""

    def __init__(self):
        self.v, self.f, self.m, self.mats = [], [], [], []

    def _mat(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def rings(self, rows, m, close=True):
        """Une anillos de puntos consecutivos; un anillo de un solo punto es un polo."""
        k = self._mat(m)
        ids = []
        for r in rows:
            ids.append(range(len(self.v), len(self.v) + len(r)))
            self.v += [Vector(p) for p in r]
        for a, b in zip(ids, ids[1:]):
            n = max(len(a), len(b))
            for i in range(n if close else n - 1):
                j = (i + 1) % n
                if len(a) == 1:
                    f = (a[0], b[i], b[j])
                elif len(b) == 1:
                    f = (a[i], b[0], a[j])
                else:
                    f = (a[i], b[i], b[j], a[j])
                self.f.append(f)
                self.m.append(k)
        return self

    def ball(self, c, s, m, seg=20, rows=12, top=1.0, rot=None):
        """Elipsoide; con `top` < 1 se queda en casquete."""
        s = (s, s, s) if isinstance(s, (int, float)) else s
        rot = rot or Matrix.Identity(3)
        out = []
        for i in range(rows + 1):
            t = math.pi * top * i / rows
            y, r = math.cos(t), math.sin(t)
            ring = [(0, y, 0)] if r < 1e-5 else [(r * math.cos(TAU * j / seg), y, r * math.sin(TAU * j / seg)) for j in range(seg)]
            out.append([Vector(c) + rot @ Vector((p[0] * s[0], p[1] * s[1], p[2] * s[2])) for p in ring])
        return self.rings(out, m)

    def lathe(self, prof, m, c=(0, 0, 0), s=(1, 1, 1), seg=24):
        return self.rings([[(c[0], c[1] + y * s[1], c[2])] if r < 1e-5 else
                           [(c[0] + r * s[0] * math.cos(TAU * j / seg), c[1] + y * s[1], c[2] + r * s[2] * math.sin(TAU * j / seg)) for j in range(seg)]
                           for r, y in prof], m)

    def tube(self, pts, rad, m, seg=10, caps=True, flat=1.0):
        """Tubo con puntas redondas por una línea de puntos."""
        pts = [Vector(p) for p in pts]
        rad = [rad] * len(pts) if isinstance(rad, (int, float)) else list(rad)
        rows, u = [], None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if u is None:
                u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))).normalized()
            u = (u - d * u.dot(d)).normalized()
            w = d.cross(u)
            ring = lambda q, r: [q + (u * math.cos(TAU * j / seg) + w * flat * math.sin(TAU * j / seg)) * r for j in range(seg)]
            if caps and i == 0:
                rows += [[p - d * rad[0]], ring(p - d * rad[0] * 0.7, rad[0] * 0.71)]
            rows.append(ring(p, rad[i]))
            if caps and i == len(pts) - 1:
                rows += [ring(p + d * rad[i] * 0.7, rad[i] * 0.71), [p + d * rad[i]]]
        return self.rings(rows, m)

    def torus(self, c, R, r, m, s=(1, 1, 1), seg=32, sec=10, rot=None):
        rot = rot or Matrix.Identity(3)
        rows = []
        for i in range(seg + 1):
            a = TAU * i / seg
            rows.append([Vector(c) + rot @ Vector(((R + r * math.cos(TAU * j / sec)) * math.cos(a) * s[0], r * math.sin(TAU * j / sec) * s[1],
                                                   (R + r * math.cos(TAU * j / sec)) * math.sin(a) * s[2])) for j in range(sec)])
        return self.rings(rows, m)

    def box(self, c, s, m, r=0.0, yaw=0.0):
        """Caja de centro `c` y lados `s`; `r` redondea las esquinas verticales y bisela arriba."""
        x, y, z = (k / 2 for k in s)
        r = min(r, x * 0.99, z * 0.99, y * 0.99)
        cy, sy = math.cos(yaw), math.sin(yaw)

        def ring(h, inset):
            pts = []
            rr = max(r - inset, 0)
            for q, (kx, kz) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
                for i in range(4 if r else 1):
                    a = (q + (i / 3 if r else 0)) * math.pi / 2
                    pts.append((kx * (x - inset - rr) + rr * math.cos(a), h, kz * (z - inset - rr) + rr * math.sin(a)))
            return [(c[0] + p[0] * cy + p[2] * sy, c[1] + p[1], c[2] - p[0] * sy + p[2] * cy) for p in pts]
        mid = lambda h: [(c[0], c[1] + h, c[2])]
        rows = [mid(-y), ring(-y, 0)]
        rows += [ring(y - r, 0), ring(y - r * 0.3, r * 0.3), ring(y, r)] if r else [ring(y, 0)]
        return self.rings(rows + [mid(y)], m)

    def make(self, name, col, smooth=35, parent=None, paint=None):
        me = bpy.data.meshes.new(name)
        me.from_pydata([(p.x, -p.z, p.y) for p in self.v], [], self.f)
        for m in self.mats:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', self.m)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if paint:  # color por vértice: paint(x, y, z) -> (r, g, b, 1) lineal
            lay = bm.verts.layers.float_color.new('Color')
            for v in bm.verts:
                v[lay] = paint(v.co.x, v.co.z, -v.co.y)
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(smooth):
                e.smooth = False
        bm.to_mesh(me)
        bm.free()
        if paint:
            me.color_attributes.active_color = me.color_attributes['Color']
        o = bpy.data.objects.new(name, me)
        col.objects.link(o)
        o.parent = parent
        return o


def empty(name, col, parent=None):
    o = bpy.data.objects.new(name, None)
    col.objects.link(o)
    o.parent = parent
    return o


def melt(o, voxel=0.012, smooth=6, ratio=0.3):
    """Funde las piezas en un solo volumen suave (pelo, copas, nubes)."""
    for k, (kind, opts) in enumerate((('REMESH', {'mode': 'VOXEL', 'voxel_size': voxel, 'use_smooth_shade': True}),
                                      ('SMOOTH', {'factor': 0.6, 'iterations': smooth}), ('DECIMATE', {'ratio': ratio}))):
        mod = o.modifiers.new(f'm{k}', kind)
        for a, b in opts.items():
            setattr(mod, a, b)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    old, name = o.data, o.data.name
    o.data = me
    bpy.data.meshes.remove(old)
    me.name = name
    me.validate()
    for p in me.polygons:
        p.use_smooth = True
    return o


def export(col, path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in col.all_objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, use_active_scene=True, export_yup=True, export_apply=True,
                              export_texcoords=False, export_vertex_color='NAME', export_vertex_color_name='Color', export_all_vertex_colors=False, export_animations=False, export_cameras=False, export_lights=False)
    tris = sum(len(p.vertices) - 2 for o in col.all_objects if o.type == 'MESH' for p in o.data.polygons)
    print(f'{os.path.basename(path)}: {os.path.getsize(path) // 1024} KB, {tris} triángulos')
