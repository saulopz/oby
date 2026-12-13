/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * calibracao.js: teste de escolha forçada (A ou B) que gera o perfil.
 *
 * Etapas:
 *   tipo        (só se a pessoa não souber) protan x deutan x tritan:
 *               qual simulação parece mais com a original?
 *   modelo      brettel x vienot x machado, mesma pergunta
 *   brilho      só imagens com a cor afetada (vermelho, no protan): duas
 *               simulações que diferem no brilho dessa cor; qual parece
 *               mais igual à original? Uma busca vai estreitando o valor.
 *   severidade  uma das imagens é cópia da original, a outra é simulada:
 *               qual é diferente? Uma escada (staircase) encontra a
 *               simulação mais forte que a pessoa não distingue da original.
 */
import { simulator } from './oby.js';
import { carta, grafico } from './geradas.js';

const FOTOS = ['morangos', 'flores_vermelhas', 'cataventos', 'flor_malva', 'lavanda',
               'morango_silvestre', 'crepusculo', 'uvas_verdes', 'maos'];
// Imagens com bastante da cor ligada ao cone afetado (etapa de brilho)
const COM_A_COR = {
    protan: ['morangos', 'flores_vermelhas', 'flor_malva', 'cataventos', 'morango_silvestre', 'carta'],
    deutan: ['flores_vermelhas', 'morango_silvestre', 'uvas_verdes', 'cataventos', 'carta', 'grafico'],
    tritan: ['crepusculo', 'lavanda', 'cataventos', 'carta', 'grafico'],
};
const LARGURA = 480;              // as imagens são reduzidas para caber lado a lado
const PASSOS_SEVERIDADE = 12;

const $ = id => document.getElementById(id);

const embaralhar = lista => {
    const v = [...lista];
    for (let i = v.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [v[i], v[j]] = [v[j], v[i]];
    }
    return v;
};

// ---------------------------------------------------------------- imagens

function reduzir(fonte)
{
    const c = document.createElement('canvas');
    c.width = LARGURA;
    c.height = Math.round(fonte.height * LARGURA / fonte.width);
    const ctx = c.getContext('2d');
    ctx.drawImage(fonte, 0, 0, c.width, c.height);
    return ctx.getImageData(0, 0, c.width, c.height);
}

function carregarFoto(nome)
{
    return new Promise((ok, falha) => {
        const img = new Image();
        img.onload = () => ok({ nome, pixels: reduzir(img) });
        img.onerror = () => falha(new Error(`não consegui abrir imagens/${nome}.jpg`));
        img.src = `imagens/${nome}.jpg`;
    });
}

async function carregarImagens()
{
    const fotos = await Promise.all(FOTOS.map(carregarFoto));
    const geradas = [['carta', carta], ['grafico', grafico]].map(([nome, desenhar]) => {
        const c = document.createElement('canvas');
        desenhar(c);
        return { nome, pixels: reduzir(c) };
    });
    return [...fotos, ...geradas];
}

// Cópia simulada de uma imagem; sem parâmetros, cópia exata.
function simular(pixels, params)
{
    const copia = new ImageData(new Uint8ClampedArray(pixels.data), pixels.width, pixels.height);
    if (params) simulator(params)(copia.data);
    return copia;
}

// ---------------------------------------------------------------- etapas
// Cada etapa: proxima() devolve a próxima tentativa (ou null ao terminar),
// responder(escolha) recebe 'a', 'b' ou 'nenhuma', e desfazer() devolve a
// tentativa pendente e anula a última resposta, que volta a ser a atual.

// Torneio entre opções: vence a que mais parece com a original.
function torneio({ opcoes, repeticoes, params, pergunta, terceira })
{
    const pares = [];
    for (let i = 0; i < opcoes.length; i++)
        for (let j = i + 1; j < opcoes.length; j++)
            for (let r = 0; r < repeticoes; r++)
                pares.push(r % 2 ? [opcoes[j], opcoes[i]] : [opcoes[i], opcoes[j]]);

    const votos = Object.fromEntries(opcoes.map(o => [o, 0]));
    const fila = embaralhar(pares), respondidas = [];
    let atual = null;

    const votar = ([a, b], escolha, peso) => {
        if (escolha === 'a') votos[a] += peso;
        else if (escolha === 'b') votos[b] += peso;
        else { votos[a] += peso / 2; votos[b] += peso / 2; }
    };

    return {
        pergunta, terceira, total: fila.length,
        proxima() {
            atual = fila.shift() ?? null;
            return atual && { a: params(atual[0]), b: params(atual[1]), rotulo: atual };
        },
        responder(escolha) {
            votar(atual, escolha, 1);
            respondidas.push([atual, escolha]);
        },
        desfazer() {
            if (atual) fila.unshift(atual);
            const [par, escolha] = respondidas.pop();
            votar(par, escolha, -1);
            atual = par;
        },
        // Em caso de empate, vale a ordem de 'opcoes' (a primeira é a preferida)
        vencedor: () => opcoes.reduce((m, o) => votos[o] > votos[m] ? o : m),
        votos,
    };
}

// Busca: estreita um intervalo comparando dois valores a cada rodada
// (a um terço e a dois terços); a parte do lado perdedor é descartada.
// O resultado é o meio do intervalo que sobrou.
function busca({ lo, hi, passos, params, pergunta, terceira })
{
    let feitas = 0, atual = null;
    const anteriores = [];

    return {
        pergunta, terceira, total: passos,
        proxima() {
            if (feitas++ >= passos) return null;
            const baixo = lo + (hi - lo) / 3, alto = lo + 2 * (hi - lo) / 3;
            atual = Math.random() < 0.5 ? [baixo, alto] : [alto, baixo];
            const r = v => Math.round(v * 1000) / 1000;
            return { a: params(atual[0]), b: params(atual[1]), rotulo: atual.map(r) };
        },
        responder(escolha) {
            anteriores.push({ lo, hi, atual });
            const [baixo, alto] = [Math.min(...atual), Math.max(...atual)];
            const escolhido = { a: atual[0], b: atual[1] }[escolha];
            // "não vejo diferença" não traz informação: o intervalo fica como está
            if (escolhido === baixo) hi = alto;
            else if (escolhido === alto) lo = baixo;
        },
        desfazer() {
            feitas--;
            ({ lo, hi, atual } = anteriores.pop());
        },
        resultado: () => Math.round(100 * (lo + hi) / 2) / 100,
    };
}

// Escada: acertou qual é a diferente, a severidade desce; senão, sobe.
// O passo cai pela metade a cada inversão de direção.
function escada({ type, model, luminance })
{
    let s = 0.5, passo = 0.25, direcao = 0, feitas = 0, atual = null;
    const historico = [], anteriores = [];

    return {
        pergunta: 'Qual das duas é <b>diferente</b> da original?',
        terceira: 'não vejo diferença',
        total: PASSOS_SEVERIDADE,
        proxima() {
            if (feitas++ >= PASSOS_SEVERIDADE) return null;
            const simuladaEmA = Math.random() < 0.5;
            const sim = { type, model, severity: s, luminance };
            atual = simuladaEmA ? 'a' : 'b';
            return simuladaEmA ? { a: sim, b: null, rotulo: [s, 'original'] }
                               : { a: null, b: sim, rotulo: ['original', s] };
        },
        responder(escolha) {
            anteriores.push({ s, passo, direcao, atual });
            const viu = escolha === atual;
            historico.push({ severidade: s, viu });
            const nova = viu ? -1 : 1;
            if (direcao && nova !== direcao) passo /= 2;
            direcao = nova;
            s = Math.min(1, Math.max(0, s + nova * passo));
        },
        desfazer() {
            feitas--;
            ({ s, passo, direcao, atual } = anteriores.pop());
            historico.pop();
        },
        // Média das últimas severidades, onde a escada já se estabilizou
        resultado() {
            const fim = historico.slice(-4).map(h => h.severidade);
            return Math.round(100 * fim.reduce((a, b) => a + b, 0) / fim.length) / 100;
        },
    };
}

// ---------------------------------------------------------------- interface

let imagens = [], registro = [];

function mostrar(secao)
{
    for (const s of ['inicio', 'transicao', 'teste', 'resultado'])
        $(s).hidden = s !== secao;
}

// Explica a etapa que vai começar e espera a pessoa clicar em continuar.
function explicar(titulo, texto)
{
    mostrar('transicao');
    $('trans-titulo').textContent = titulo;
    $('trans-texto').innerHTML = texto;
    $('continuar').focus();
    return new Promise(ok => $('continuar').onclick = () => { mostrar('teste'); ok(); });
}

function desenhar(canvas, pixels)
{
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    canvas.getContext('2d').putImageData(pixels, 0, 0);
}

// Roda uma etapa até o fim; devolve a etapa para leitura do resultado.
function rodar(etapa, titulo, nomes = null)
{
    const lista = nomes ? imagens.filter(i => nomes.includes(i.nome)) : imagens;
    let fila = [];
    return new Promise(fim => {
        let tentativa = null, imagem = null;
        const mostradas = []; // tentativas já respondidas nesta etapa, para voltar

        // Mostra a tentativa atual ou, se a etapa acabou, o aviso de fim
        const exibir = () => {
            const acabou = !tentativa;
            $('rodada').hidden = $('terceira').hidden = acabou;
            $('fim-etapa').hidden = !acabou;
            $('voltar').disabled = !mostradas.length;
            if (acabou) {
                $('etapa').textContent = `${titulo}: concluída`;
                $('progresso').textContent = '█'.repeat(etapa.total);
                $('pergunta').textContent = 'Etapa concluída.';
                return $('proxima-etapa').focus();
            }
            const feitas = mostradas.length;
            $('etapa').textContent = `${titulo}: ${feitas + 1} de ${etapa.total}`;
            $('progresso').textContent = '█'.repeat(feitas) + '░'.repeat(etapa.total - feitas);
            $('pergunta').innerHTML = etapa.pergunta;
            $('terceira').textContent = etapa.terceira;
            desenhar($('original'), imagem.pixels);
            desenhar($('a'), simular(imagem.pixels, tentativa.a));
            desenhar($('b'), simular(imagem.pixels, tentativa.b));
        };

        const avancar = () => {
            tentativa = etapa.proxima();
            if (tentativa) {
                if (!fila.length) fila = embaralhar(lista);
                imagem = fila.shift();
            }
            exibir();
        };

        const responder = escolha => {
            if (!tentativa) return;
            registro.push({ etapa: titulo, imagem: imagem.nome,
                            a: tentativa.rotulo[0], b: tentativa.rotulo[1], escolha });
            mostradas.push({ tentativa, imagem });
            etapa.responder(escolha);
            avancar();
        };

        const voltar = () => {
            if (!mostradas.length) return;
            if (tentativa) fila.unshift(imagem); // a imagem pendente volta para a fila
            etapa.desfazer();
            registro.pop();
            ({ tentativa, imagem } = mostradas.pop());
            exibir();
        };

        $('escolher-a').onclick = () => responder('a');
        $('escolher-b').onclick = () => responder('b');
        $('terceira').onclick = () => responder('nenhuma');
        $('voltar').onclick = voltar;
        $('proxima-etapa').onclick = () => {
            document.onkeydown = null;
            fim(etapa);
        };
        document.onkeydown = e => {
            if (e.key === 'Backspace') { e.preventDefault(); return voltar(); }
            const tecla = { ArrowLeft: 'a', a: 'a', ArrowRight: 'b', b: 'b', ArrowDown: 'nenhuma', ' ': 'nenhuma' }[e.key];
            if (tecla) { e.preventDefault(); responder(tecla); }
        };
        avancar();
    });
}

async function calibrar(tipoInformado)
{
    registro = [];

    let type = tipoInformado, nota = '';
    if (!type) {
        await explicar('Etapa: tipo',
            'A e B são simulações de tipos diferentes de daltonismo. ' +
            'Escolha a que parece <b>mais igual</b> à original. ' +
            'Se nenhuma parecer igual, use o botão "nenhuma parece igual".');
        const t = await rodar(torneio({
            opcoes: ['protan', 'deutan', 'tritan'], repeticoes: 2,
            params: tipo => ({ type: tipo, model: 'brettel' }),
            pergunta: 'Qual das duas parece <b>mais igual</b> à original?',
            terceira: 'nenhuma parece igual',
        }), 'Tipo');
        type = t.vencedor();
        const nenhuma = registro.filter(r => r.escolha === 'nenhuma').length;
        if (nenhuma > t.total / 2)
            nota = 'Na maioria das vezes, nenhuma simulação pareceu igual à original. ' +
                   'Isso sugere que você não tem uma dicromacia; a severidade abaixo deve indicar o quanto.';
    }

    let model = 'brettel';
    if (type !== 'tritan') { // vienot e machado são imprecisos para tritan
        await explicar('Etapa: modelo',
            'A e B são simulações feitas com modelos matemáticos diferentes. ' +
            'Escolha a que parece <b>mais igual</b> à original.');
        const m = await rodar(torneio({
            opcoes: ['brettel', 'vienot', 'machado'], repeticoes: 3,
            params: modelo => ({ type, model: modelo }),
            pergunta: 'Qual das duas parece <b>mais igual</b> à original?',
            terceira: 'não vejo diferença',
        }), 'Modelo');
        model = m.vencedor();
    }

    await explicar('Etapa: severidade',
        '<b>Atenção: a pergunta muda.</b> Agora uma das duas é cópia exata da original, ' +
        'e a outra foi alterada. Escolha a que é <b>diferente</b>. ' +
        'Se não vir diferença nenhuma, use "não vejo diferença": não chute.');
    await explicar('Etapa: brilho',
        'Agora só aparecem imagens com a cor que o seu tipo de daltonismo afeta. ' +
        'A e B diferem apenas no <b>brilho</b> dessa cor. ' +
        'Escolha a que parece <b>mais igual</b> à original.');
    const l = await rodar(busca({
        lo: 0.2, hi: 1.2, passos: 7,
        params: v => ({ type, model, luminance: v }),
        pergunta: 'Qual das duas parece <b>mais igual</b> à original?',
        terceira: 'não vejo diferença',
    }), 'Brilho', COM_A_COR[type]);
    const luminance = l.resultado();

    const s = await rodar(escada({ type, model, luminance }), 'Severidade');

    terminar({
        oby: 1,
        type, model, severity: s.resultado(), luminance,
        calibration: {
            date: new Date().toISOString(),
            typeInformed: Boolean(tipoInformado),
            trials: registro.length,
            choices: registro,
        },
    }, nota);
}

// ---------------------------------------------------------------- resultado

const NOMES = { protan: 'protan (cone L, "vermelho")', deutan: 'deutan (cone M, "verde")',
                tritan: 'tritan (cone S, "azul")' };

function terminar(perfil, nota)
{
    mostrar('resultado');
    $('res-tipo').textContent = NOMES[perfil.type] + (nota ? ', indício fraco' : '');
    $('res-modelo').textContent = perfil.model;
    $('res-severidade').textContent = perfil.severity.toFixed(2);
    $('res-brilho').textContent = perfil.luminance.toFixed(2);
    $('res-nota').textContent = nota;
    $('res-nota').hidden = !nota;
    $('res-json').textContent = JSON.stringify({ ...perfil, calibration: { ...perfil.calibration, choices: '…' } }, null, 2);

    // Guarda para o conversor (converter.html) abrir já com este perfil
    try { localStorage.setItem('oby-perfil', JSON.stringify(perfil)); } catch { /* sem armazenamento */ }

    $('baixar').onclick = () => {
        const blob = new Blob([JSON.stringify(perfil, null, 2) + '\n'], { type: 'application/json' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `oby-perfil-${perfil.type}.json`;
        link.click();
        URL.revokeObjectURL(link.href);
    };

    // Demonstração: a original e o seu perfil, lado a lado, em todas as imagens
    const params = { type: perfil.type, model: perfil.model,
                     severity: perfil.severity, luminance: perfil.luminance };
    const galeria = $('galeria');
    galeria.replaceChildren();
    for (const { pixels } of imagens) {
        for (const p of [null, params]) {
            const c = document.createElement('canvas');
            desenhar(c, simular(pixels, p));
            galeria.append(c);
        }
    }
}

// ---------------------------------------------------------------- início

$('comecar').onclick = async () => {
    const tipo = document.querySelector('input[name=tipo]:checked').value || null;
    $('comecar').disabled = true;
    $('comecar').textContent = 'carregando imagens…';
    try {
        if (!imagens.length) imagens = await carregarImagens();
        await calibrar(tipo);
    } catch (erro) {
        $('erro').textContent = erro.message;
        $('erro').hidden = false;
    } finally {
        $('comecar').disabled = false;
        $('comecar').textContent = 'começar';
    }
};

$('refazer').onclick = () => mostrar('inicio');
