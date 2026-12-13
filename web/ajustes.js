/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * ajustes.js: tema (auto, claro, escuro) e tamanho do texto, lembrados
 * entre visitas. Carregado no <head> sem "defer", para aplicar as escolhas
 * antes de a página aparecer (sem piscar no tema errado).
 */
(() => {
    const TEMAS = ['auto', 'claro', 'escuro'];
    const MIN = 13, MAX = 28, PADRAO = 17;
    const raiz = document.documentElement;

    const ler = (chave, padrao) => {
        try { return localStorage.getItem(chave) ?? padrao; } catch { return padrao; }
    };
    const gravar = (chave, valor) => {
        try { localStorage.setItem(chave, valor); } catch { /* sem armazenamento */ }
    };

    let tema = TEMAS.includes(ler('oby-tema')) ? ler('oby-tema') : 'auto';
    let tamanho = Math.min(MAX, Math.max(MIN, Number(ler('oby-tamanho', PADRAO)) || PADRAO));

    const aplicar = () => {
        raiz.dataset.tema = tema;
        raiz.style.setProperty('--tamanho', `${tamanho}px`);
        const botao = document.getElementById('tema');
        if (botao) botao.textContent = `tema: ${tema}`;
    };
    aplicar();

    document.addEventListener('DOMContentLoaded', () => {
        aplicar();
        document.getElementById('tema').onclick = () => {
            tema = TEMAS[(TEMAS.indexOf(tema) + 1) % TEMAS.length];
            gravar('oby-tema', tema);
            aplicar();
        };
        const mudarTamanho = passo => {
            tamanho = Math.min(MAX, Math.max(MIN, tamanho + passo));
            gravar('oby-tamanho', tamanho);
            aplicar();
        };
        document.getElementById('menor').onclick = () => mudarTamanho(-1);
        document.getElementById('maior').onclick = () => mudarTamanho(+1);
    });
})();
