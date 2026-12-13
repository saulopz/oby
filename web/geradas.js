/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * geradas.js: imagens de teste desenhadas em código (sem arquivo, sem licença).
 *
 *   carta(canvas)    carta de 24 cores, com os valores sRGB publicados pelo
 *                    fabricante da ColorChecker Classic (X-Rite)
 *   grafico(canvas)  gráfico de linhas coloridas com legenda, o tipo de
 *                    figura que mais atrapalha daltônicos no dia a dia
 */

export const LARGURA = 960;
export const ALTURA = 640;

// ColorChecker Classic: valores sRGB do fabricante, na ordem da carta
// (4 linhas de 6). Fonte: https://en.wikipedia.org/wiki/ColorChecker
const CORES_CARTA = [
    '#735244', '#c29682', '#627a9d', '#576c43', '#8580b1', '#67bdaa',
    '#d67e2c', '#505ba6', '#c15a63', '#5e3c6c', '#9dbc40', '#e0a32e',
    '#383d96', '#469449', '#af363c', '#e7c71f', '#bb5695', '#0885a1',
    '#f3f3f3', '#c8c8c8', '#a0a0a0', '#7a7a7a', '#555555', '#343434'];

function preparar(canvas)
{
    canvas.width = LARGURA;
    canvas.height = ALTURA;
    return canvas.getContext('2d');
}

export function carta(canvas)
{
    const ctx = preparar(canvas);
    const margem = 40, folga = 16;
    const lado = (LARGURA - 2 * margem - 5 * folga) / 6;
    const topo = (ALTURA - 4 * lado - 3 * folga) / 2;

    ctx.fillStyle = '#1c1c1c';
    ctx.fillRect(0, 0, LARGURA, ALTURA);
    CORES_CARTA.forEach((cor, i) => {
        ctx.fillStyle = cor;
        ctx.fillRect(margem + (i % 6) * (lado + folga),
                     topo + Math.floor(i / 6) * (lado + folga), lado, lado);
    });
}

// Cores que daltônicos costumam confundir entre si: vermelho e verde,
// laranja e marrom, azul e roxo.
const SERIES = [
    { nome: 'Série A', cor: '#d62728' },
    { nome: 'Série B', cor: '#2ca02c' },
    { nome: 'Série C', cor: '#ff7f0e' },
    { nome: 'Série D', cor: '#8c564b' },
    { nome: 'Série E', cor: '#1f77b4' },
    { nome: 'Série F', cor: '#9467bd' }];

export function grafico(canvas)
{
    const ctx = preparar(canvas);
    const area = { x: 70, y: 40, w: 680, h: 540 };
    const pontos = 80;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, LARGURA, ALTURA);

    // grade e eixos
    ctx.strokeStyle = '#e0e0e0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
        const y = area.y + (area.h * i) / 5;
        ctx.beginPath(); ctx.moveTo(area.x, y); ctx.lineTo(area.x + area.w, y); ctx.stroke();
    }
    ctx.strokeStyle = '#606060';
    ctx.beginPath();
    ctx.moveTo(area.x, area.y); ctx.lineTo(area.x, area.y + area.h); ctx.lineTo(area.x + area.w, area.y + area.h);
    ctx.stroke();

    // séries: curvas suaves e determinísticas, entrelaçadas
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    SERIES.forEach((s, k) => {
        ctx.strokeStyle = s.cor;
        ctx.beginPath();
        for (let i = 0; i < pontos; i++) {
            const t = i / (pontos - 1);
            const v = 0.5 + 0.3 * Math.sin(2 * Math.PI * (t * (1 + k * 0.15) + k / SERIES.length))
                          + 0.1 * Math.sin(7 * t + k);
            const x = area.x + t * area.w, y = area.y + (1 - v) * area.h;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
    });

    // legenda
    ctx.font = '22px sans-serif';
    ctx.textBaseline = 'middle';
    SERIES.forEach((s, k) => {
        const y = area.y + 30 + k * 44;
        ctx.fillStyle = s.cor;
        ctx.fillRect(area.x + area.w + 30, y - 4, 40, 8);
        ctx.fillStyle = '#303030';
        ctx.fillText(s.nome, area.x + area.w + 80, y);
    });
}
