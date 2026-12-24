"""En Blender: exec(open(r'<proyecto>/art/run.py', encoding='utf8').read(), {'ROOT': r'<proyecto>', 'PARTS': ['fighter']})"""
for part in PARTS:
    env = {'ROOT': ROOT}
    for f in ('kit', part):
        exec(compile(open(f'{ROOT}/art/{f}.py', encoding='utf8').read(), f + '.py', 'exec'), env)
