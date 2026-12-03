"""Owned PDB diagnostics for the December 2 post-fix audit.
These intentionally reproduce known behavior; they are not CI regression guards.
No user source, shell commands, external requests or application profile is used.
"""
import io, json, pathlib, pdb, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
source = (root / 'src-tauri/src/debug.rs').read_text(encoding='utf-8')
assert 'pdb.Pdb(stdin=sys.__stdin__, stdout=sys.stderr)' in source
assert '.strip_prefix(\"> \")?' in source
commands = io.StringIO('n\nn\nq\n')
tape = io.StringIO()
old_stderr = sys.stderr
try:
    sys.stderr = tape
    debugger = pdb.Pdb(stdin=commands, stdout=tape, nosigint=True, readrc=False)
    debugger.reset()
    debugger.set_step()
    owned = "import sys\nsys.stderr.write('partial-log')\nmarker = 1\n"
    scope = {'__name__': '__main__'}
    debugger.run(compile(owned, '<audit-owned-stderr-probe>', 'exec'), scope, scope)
finally:
    sys.stderr = old_stderr
line = next(line for line in tape.getvalue().splitlines() if 'partial-log> ' in line)
normalized = line
while normalized.startswith('(Pdb) '):
    normalized = normalized[len('(Pdb) '):]
assert not normalized.strip().startswith('> ')
print(json.dumps({'probe': 'pdb-partial-stderr-hides-location', 'reproduced': True, 'wireLine': line, 'productionLocationPrefixAccepted': False}))
body = source[source.index('fn pdb_locals_command()'):source.index('fn parse_pdb_locals_reply(')]
expression = json.loads(re.search(r'const EXPR: &str = ("(?:\\.|[^"\\])*");', body).group(1))
assert expression.startswith("__import__('json').dumps(")
# Evaluate only the reviewed fixed expression with an owned, deterministic frame.
frame = {f'local_{i:03}': 'x' * 1998 for i in range(140)}
payload = eval(expression, {'__builtins__': __builtins__}, frame)
prefix = '__DELCC_LOCALS_JSON_v1__:'
wire_bytes = len((prefix + payload).encode('utf-8'))
cap_expr = re.search(r'const LINE_CAP: usize = ([^;]+);', source).group(1)
assert re.fullmatch(r'[0-9_*\s]+', cap_expr)
cap = eval(cap_expr, {'__builtins__': {}}, {})
assert wire_bytes > cap
print(json.dumps({'probe': 'pdb-source-limits-exceed-wire-fence', 'reproduced': True, 'rows': 140, 'valueLimitCharacters': 2000, 'wireBytes': wire_bytes, 'lineCap': cap, 'classification': 'documented-refusal-or-graceful-truncation-policy-decision'}))
