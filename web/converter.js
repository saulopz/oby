/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * converter.js: aplica um perfil (ou parâmetros escolhidos à mão) a uma
 * imagem da pessoa. Tudo acontece no navegador.
 */
import { simulator } from './oby.js';

const $ = id => document.getElementById(id);
let original = null, nomeArquivo = 'imagem';

const params = () => ({
    type: $('tipo').value,
    model: $('modelo').value,
    severity: Number($('severidade').value),
    luminance: Number($('brilho').value),
});

function atualizar()
{
    $('sev-valor').textContent = Number($('severidade').value).toFixed(2);
    $('lum-valor').textContent = Number($('brilho').value).toFixed(2);
    if (!original) return;
    const p = params();
    const copia = new ImageData(new Uint8ClampedArray(original.data), original.width, original.height);
    simulator(p)(copia.data);
    const c = $('simulada');
    c.width = copia.width;
    c.height = copia.height;
    c.getContext('2d').putImageData(copia, 0, 0);
    $('legenda').textContent = `${p.type}, ${p.model}, severidade ${p.severity.toFixed(2)}, brilho ${p.luminance.toFixed(2)}`;
}

function aplicarPerfil(perfil)
{
    if (!['protan', 'deutan', 'tritan'].includes(perfil.type))
        throw new Error('este arquivo não parece um perfil do oby');
    $('tipo').value = perfil.type;
    $('modelo').value = perfil.model ?? 'brettel';
    $('severidade').value = perfil.severity ?? 1;
    $('brilho').value = perfil.luminance ?? 1;  // perfis antigos não têm brilho
    const data = perfil.calibration?.date ? new Date(perfil.calibration.date).toLocaleString('pt-BR') : null;
    $('perfil-info').textContent = data ? `Perfil calibrado em ${data}.` : 'Perfil carregado.';
    atualizar();
}

function carregarImagem(arquivo)
{
    if (!arquivo || !arquivo.type.startsWith('image/')) return;
    nomeArquivo = arquivo.name.replace(/\.[^.]+$/, '');
    const img = new Image();
    img.onload = () => {
        const c = $('original');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        original = ctx.getImageData(0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        $('saida').hidden = false;
        atualizar();
    };
    img.src = URL.createObjectURL(arquivo);
}

$('perfil').onchange = async e => {
    try {
        aplicarPerfil(JSON.parse(await e.target.files[0].text()));
    } catch (erro) {
        $('perfil-info').textContent = `Não consegui ler o perfil: ${erro.message}`;
    }
};

for (const id of ['tipo', 'modelo', 'severidade', 'brilho'])
    $(id).oninput = atualizar;

$('imagem').onchange = e => carregarImagem(e.target.files[0]);

const soltar = $('soltar');
soltar.ondragover = e => { e.preventDefault(); soltar.classList.add('sobre'); };
soltar.ondragleave = () => soltar.classList.remove('sobre');
soltar.ondrop = e => {
    e.preventDefault();
    soltar.classList.remove('sobre');
    carregarImagem(e.dataTransfer.files[0]);
};

$('baixar').onclick = () => {
    const p = params();
    $('simulada').toBlob(blob => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${nomeArquivo}_${p.type}_${p.model}.png`;
        link.click();
        URL.revokeObjectURL(link.href);
    }, 'image/png');
};

// Perfil da última calibração feita neste navegador, se houver
try {
    const salvo = localStorage.getItem('oby-perfil');
    if (salvo) aplicarPerfil(JSON.parse(salvo));
} catch { /* armazenamento indisponível ou perfil antigo: segue com os controles */ }
