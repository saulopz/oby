/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * oby.js: simulação de deficiências na visão de cores (CVD).
 *
 * Espelho de cli/oby.cpp: mesmos modelos, mesmas constantes, mesmo resultado
 * (conferido por tests/compare.py). Ver o README para as referências.
 *
 * Uso:
 *   import { simulator } from './oby.js';
 *   const sim = simulator({ type: 'protan', model: 'brettel', severity: 1 });
 *   sim(imageData.data);   // RGBA, altera no lugar; o alfa fica intacto
 */

export const TYPES = ['protan', 'deutan', 'tritan'];
export const MODELS = ['auto', 'brettel', 'vienot', 'machado', 'vischeck'];

// ---------------------------------------------------------------- álgebra

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];

const mulMat = (a, b) =>
    a.map((_, n) => {
        const i = Math.floor(n / 3), j = n % 3;
        return a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j];
    });

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]];

// ------------------------------------------------- constantes: DaltonLens
// libDaltonLens (domínio público), Nicolas Burrus.

const BRETTEL_SRGB = {
    protan: {
        m1: [0.14980, 1.19548, -0.34528, 0.10764, 0.84864, 0.04372, 0.00384, -0.00540, 1.00156],
        m2: [0.14570, 1.16172, -0.30742, 0.10816, 0.85291, 0.03892, 0.00386, -0.00524, 1.00139],
        sep: [0.00048, 0.00393, -0.00441]},
    deutan: {
        m1: [0.36477, 0.86381, -0.22858, 0.26294, 0.64245, 0.09462, -0.02006, 0.02728, 0.99278],
        m2: [0.37298, 0.88166, -0.25464, 0.25954, 0.63506, 0.10540, -0.01980, 0.02784, 0.99196],
        sep: [-0.00281, -0.00611, 0.00892]},
    tritan: {
        m1: [1.01277, 0.13548, -0.14826, -0.01243, 0.86812, 0.14431, 0.07589, 0.80500, 0.11911],
        m2: [0.93678, 0.18979, -0.12657, 0.06154, 0.81526, 0.12320, -0.37562, 1.12767, 0.24796],
        sep: [0.03901, -0.02788, -0.01113]}};

const VIENOT_SRGB = {
    protan: [0.11238, 0.88762, 0.00000, 0.11238, 0.88762, 0.00000, 0.00401, -0.00401, 1.00000],
    deutan: [0.29275, 0.70725, 0.00000, 0.29275, 0.70725, 0.00000, -0.02234, 0.02234, 1.00000],
    tritan: [1.00000, 0.14461, -0.14461, 0.00000, 0.85924, 0.14076, 0.00000, 0.85924, 0.14076]};

// ---------------------------------------------------- constantes: Machado
// Machado, Oliveira & Fernandes (2009), severidade 0.0 a 1.0 em passos de 0.1.

const MACHADO = {
    protan: [IDENTITY,
        [0.856167, 0.182038, -0.038205, 0.029342, 0.955115, 0.015544, -0.002880, -0.001563, 1.004443],
        [0.734766, 0.334872, -0.069637, 0.051840, 0.919198, 0.028963, -0.004928, -0.004209, 1.009137],
        [0.630323, 0.465641, -0.095964, 0.069181, 0.890046, 0.040773, -0.006308, -0.007724, 1.014032],
        [0.539009, 0.579343, -0.118352, 0.082546, 0.866121, 0.051332, -0.007136, -0.011959, 1.019095],
        [0.458064, 0.679578, -0.137642, 0.092785, 0.846313, 0.060902, -0.007494, -0.016807, 1.024301],
        [0.385450, 0.769005, -0.154455, 0.100526, 0.829802, 0.069673, -0.007442, -0.022190, 1.029632],
        [0.319627, 0.849633, -0.169261, 0.106241, 0.815969, 0.077790, -0.007025, -0.028051, 1.035076],
        [0.259411, 0.923008, -0.182420, 0.110296, 0.804340, 0.085364, -0.006276, -0.034346, 1.040622],
        [0.203876, 0.990338, -0.194214, 0.112975, 0.794542, 0.092483, -0.005222, -0.041043, 1.046265],
        [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998]],
    deutan: [IDENTITY,
        [0.866435, 0.177704, -0.044139, 0.049567, 0.939063, 0.011370, -0.003453, 0.007233, 0.996220],
        [0.760729, 0.319078, -0.079807, 0.090568, 0.889315, 0.020117, -0.006027, 0.013325, 0.992702],
        [0.675425, 0.433850, -0.109275, 0.125303, 0.847755, 0.026942, -0.007950, 0.018572, 0.989378],
        [0.605511, 0.528560, -0.134071, 0.155318, 0.812366, 0.032316, -0.009376, 0.023176, 0.986200],
        [0.547494, 0.607765, -0.155259, 0.181692, 0.781742, 0.036566, -0.010410, 0.027275, 0.983136],
        [0.498864, 0.674741, -0.173604, 0.205199, 0.754872, 0.039929, -0.011131, 0.030969, 0.980162],
        [0.457771, 0.731899, -0.189670, 0.226409, 0.731012, 0.042579, -0.011595, 0.034333, 0.977261],
        [0.422823, 0.781057, -0.203881, 0.245752, 0.709602, 0.044646, -0.011843, 0.037423, 0.974421],
        [0.392952, 0.823610, -0.216562, 0.263559, 0.690210, 0.046232, -0.011910, 0.040281, 0.971630],
        [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881]],
    tritan: [IDENTITY,
        [0.926670, 0.092514, -0.019184, 0.021191, 0.964503, 0.014306, 0.008437, 0.054813, 0.936750],
        [0.895720, 0.133330, -0.029050, 0.029997, 0.945400, 0.024603, 0.013027, 0.104707, 0.882266],
        [0.905871, 0.127791, -0.033662, 0.026856, 0.941251, 0.031893, 0.013410, 0.148296, 0.838294],
        [0.948035, 0.089490, -0.037526, 0.014364, 0.946792, 0.038844, 0.010853, 0.193991, 0.795156],
        [1.017277, 0.027029, -0.044306, -0.006113, 0.958479, 0.047634, 0.006379, 0.248708, 0.744913],
        [1.104996, -0.046633, -0.058363, -0.032137, 0.971635, 0.060503, 0.001336, 0.317922, 0.680742],
        [1.193214, -0.109812, -0.083402, -0.058496, 0.979410, 0.079086, -0.002346, 0.403492, 0.598854],
        [1.257728, -0.139648, -0.118081, -0.078003, 0.975409, 0.102594, -0.003316, 0.501214, 0.502102],
        [1.278864, -0.125333, -0.153531, -0.084748, 0.957674, 0.127074, -0.000989, 0.601151, 0.399838],
        [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900]]};

// --------------------------------------------------- constantes: Vischeck

const VISCHECK_RGB2LMS = [
    0.05059983, 0.08585369, 0.00952420,
    0.01893033, 0.08925308, 0.01370054,
    0.00292202, 0.00975732, 0.07145979];
const VISCHECK_LMS2RGB = [
    30.830854, -29.832659, 1.610474,
    -6.481468, 17.715578, -2.532642,
    -0.375690, -1.199062, 14.273846];
const ANCHOR = {
    475: [0.08008, 0.1579, 0.5897],
    485: [0.1284, 0.2237, 0.3636],
    575: [0.9856, 0.7325, 0.001079],
    660: [0.0914, 0.007009, 0.0]};

// Monta as duas matrizes e o plano de separação a partir das constantes.
function vischeck(type)
{
    const T = VISCHECK_RGB2LMS;
    const e = [0, 1, 2].map(i => T[3 * i] + T[3 * i + 1] + T[3 * i + 2]); // branco
    const k = TYPES.indexOf(type); // cone ausente: 0 = L, 1 = M, 2 = S

    // Projeção no plano de normal n: o cone k é recalculado para n . lms = 0
    const project = q => {
        const n = cross(e, q);
        const p = [...IDENTITY];
        for (let j = 0; j < 3; j++)
            p[3 * k + j] = j === k ? 0 : -n[j] / n[k];
        return mulMat(VISCHECK_LMS2RGB, mulMat(p, T));
    };

    // Lado do plano de separação (branco + eixo do cone ausente)
    const sep = {
        protan: [0, e[2] / e[1], -1],
        deutan: [e[2] / e[0], 0, -1],
        tritan: [e[1] / e[0], -1, 0]}[type];
    const sepRgb = [0, 1, 2].map(j => sep[0] * T[j] + sep[1] * T[3 + j] + sep[2] * T[6 + j]);

    const tritan = type === 'tritan';
    return {
        m1: project(tritan ? ANCHOR[660] : ANCHOR[575]),
        m2: project(tritan ? ANCHOR[485] : ANCHOR[475]),
        sep: sepRgb};
}

// ---------------------------------------------------- curvas de transferência

const srgbDecode = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const srgbEncode = v => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;

// ------------------------------------------------------------- simulador

// Modelo mais adequado para o tipo e a severidade (recomendação DaltonLens)
export function resolve(model, type, severity)
{
    if (model !== 'auto') return model;
    if (type === 'tritan') return 'brettel';
    return severity < 1 ? 'machado' : 'vienot';
}

// Devolve uma função que aplica a simulação num buffer RGBA, no lugar.
// Luminância relativa (Rec. 709 / sRGB) de R, G e B em RGB linear
const LUMA = [0.2126, 0.7152, 0.0722];

// luminance: brilho percebido do canal ligado ao cone afetado (vermelho para
// protan, verde para deutan, azul para tritan). 1 = o modelo puro; menor que 1
// escurece esses tons. Cinzas nunca mudam.
export function simulator({ type, model = 'auto', severity = 1, luminance = 1 })
{
    if (!TYPES.includes(type)) throw new Error(`tipo inválido: ${type}`);
    if (!MODELS.includes(model)) throw new Error(`modelo inválido: ${model}`);
    if (!(severity >= 0 && severity <= 1)) throw new Error('severidade deve estar entre 0 e 1');
    if (!(luminance >= 0.2 && luminance <= 2)) throw new Error('brilho deve estar entre 0.2 e 2');
    const canal = TYPES.indexOf(type);
    const brilho = 1 + severity * (luminance - 1); // severidade 0 = original
    model = resolve(model, type, severity);

    let b;
    switch (model) {
    case 'brettel':  b = BRETTEL_SRGB[type]; break;
    case 'vischeck': b = vischeck(type); break;
    case 'vienot':   b = { m1: VIENOT_SRGB[type], m2: VIENOT_SRGB[type], sep: [0, 0, 0] }; break;
    case 'machado': {
        const s = severity * 10, lo = Math.min(Math.floor(s), 9);
        const m = lerp(MACHADO[type][lo], MACHADO[type][lo + 1], s - lo);
        b = { m1: m, m2: m, sep: [0, 0, 0] };
        severity = 1; // a severidade já está nas matrizes
        break;
    }
    }
    // Severidade parcial: interpola com a identidade (imagem original)
    const m1 = lerp(IDENTITY, b.m1, severity);
    const m2 = lerp(IDENTITY, b.m2, severity);
    const sep = b.sep;

    const srgb = model !== 'vischeck';
    const decode = srgb ? srgbDecode : v => v * v;          // vischeck: gama 2.0
    const encode = srgb ? srgbEncode : Math.sqrt;
    const toLinear = Float64Array.from({ length: 256 }, (_, i) => decode(i / 255));

    const w = LUMA[canal] * (brilho - 1);

    return function apply(px) {
        for (let i = 0; i < px.length; i += 4) {
            const r = toLinear[px[i]], g = toLinear[px[i + 1]], bl = toLinear[px[i + 2]];
            const m = sep[0] * r + sep[1] * g + sep[2] * bl >= 0 ? m1 : m2;

            // Correção de brilho: luminância percebida do original (peso do
            // canal afetado ajustado, branco continua branco) / luminância padrão
            let fator = 1;
            if (brilho !== 1) {
                const padrao = LUMA[0] * r + LUMA[1] * g + LUMA[2] * bl;
                if (padrao > 0) fator = (padrao + w * [r, g, bl][canal]) / (1 + w) / padrao;
            }
            for (let c = 0; c < 3; c++) {
                const v = Math.min(Math.max(fator * (m[3 * c] * r + m[3 * c + 1] * g + m[3 * c + 2] * bl), 0), 1);
                px[i + c] = Math.round(encode(v) * 255);
            }
        }
        return px;
    };
}
