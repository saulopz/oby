// SPDX-License-Identifier: GPL-3.0-or-later
// Aplica oby.js a um buffer RGBA bruto: lê da entrada padrão, escreve na saída.
// Uso: node sim.mjs <tipo> <modelo> <severidade> <brilho> < entrada.rgba > saida.rgba
import { simulator } from '../web/oby.js';
import { readFileSync } from 'node:fs';

const [type, model, severity, luminance = '1'] = process.argv.slice(2);
const px = new Uint8Array(readFileSync(0));
simulator({ type, model, severity: Number(severity), luminance: Number(luminance) })(px);
process.stdout.write(px);
