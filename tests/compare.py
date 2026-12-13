#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""
Confere se o CLI (C++) e o oby.js dão o mesmo resultado.

Gera uma imagem com 32 x 32 x 32 cores, simula com os dois em todas as
combinações de tipo, modelo e alguns valores de severidade e brilho, e
compara pixel a pixel.

Uso (na raiz do projeto, com o CLI já compilado em cli/oby):
    python3 tests/compare.py

Requer: Python 3 com Pillow e numpy, e Node.js.
"""
import itertools, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / 'cli' / 'oby'
SIM = ROOT / 'tests' / 'sim.mjs'

TYPES = ['protan', 'deutan', 'tritan']
MODELS = ['brettel', 'vienot', 'machado', 'vischeck']
SEVERITIES = ['1', '0.75', '0.33']
LUMINANCES = ['1', '0.6', '1.4']
TOLERANCE = 1  # diferença máxima aceita, em tons de 0 a 255

steps = np.linspace(0, 255, 32).round().astype(np.uint8)
grid = np.array(list(itertools.product(steps, repeat=3)), dtype=np.uint8)
rgba = np.concatenate([grid, np.full((len(grid), 1), 255, np.uint8)], axis=1)
rgba = rgba.reshape(128, 256, 4)

failures = 0
with tempfile.TemporaryDirectory() as tmp:
    src = Path(tmp) / 'grade.png'
    Image.fromarray(rgba, 'RGBA').save(src)

    for t, m, s, l in itertools.product(TYPES, MODELS, SEVERITIES, LUMINANCES):
        out = Path(tmp) / 'saida.png'
        subprocess.run([CLI, src, '-t', t, '-m', m, '-s', s, '-l', l, '-o', out],
                       check=True, capture_output=True)
        cpp = np.asarray(Image.open(out).convert('RGBA'), dtype=int)

        js = subprocess.run(['node', SIM, t, m, s, l], input=rgba.tobytes(),
                            check=True, capture_output=True).stdout
        js = np.frombuffer(js, np.uint8).reshape(rgba.shape).astype(int)

        diff = np.abs(cpp - js).max()
        ok = diff <= TOLERANCE
        failures += not ok
        print(f"{'ok ' if ok else 'ERRO'}  {t:7} {m:9} sev {s:5} brilho {l:4}  dif. máx. {diff}")

print('\ntudo igual' if not failures else f'\n{failures} combinação(ões) divergente(s)')
sys.exit(1 if failures else 0)
