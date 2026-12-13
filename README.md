# oby

Simulador de deficiências na visão de cores (CVD, do inglês *color vision deficiency*). Transforma uma imagem colorida numa aproximação de como ela é vista por pessoas com **protanopia**, **deuteranopia**, **tritanopia** ou com as formas mais leves dessas condições (tricromacia anômala).

A ideia é simples: permitir que pessoas com visão de cores típica vejam, mais ou menos, o que um daltônico vê.

O programa oferece quatro modelos científicos diferentes, para que os resultados possam ser comparados.

## Por que "oby"?

No tupi antigo, *oby* é uma única palavra para o que, em português, separamos em **azul, verde e roxo**. Existe também *obyeté*, "o oby verdadeiro", usada para distinguir dentro desse grupo.

O nome lembra que a divisão das cores não é universal. Cada língua recorta o espectro do seu jeito, e cada olho também: um protanope junta vermelhos e verdes que outras pessoas separam, e confunde azuis com roxos. Simular a visão de outra pessoa é, no fundo, tentar enxergar com o recorte dela.

Fonte: NAVARRO, E. A. *Dicionário de tupi antigo: a língua indígena clássica do Brasil*. São Paulo: Global, 2013.

## Estrutura do projeto

```
oby/
├── cli/    programa de linha de comando em C++ (este README descreve o uso)
├── web/    calibração visual no navegador (em desenvolvimento)
│   ├── oby.js      os mesmos modelos do CLI, em JavaScript
│   └── imagens/    fotos de teste em domínio público
└── tests/  confere se o CLI e o oby.js dão o mesmo resultado
```

## Calibração no navegador

A pasta `web/` tem um teste que ajusta a simulação aos olhos de cada pessoa. A cada rodada aparecem a imagem original e duas versões, A e B, e a pessoa escolhe uma. São quatro etapas:

1. **Tipo** (só para quem não sabe o seu): qual simulação, protan, deutan ou tritan, parece mais igual à original.
2. **Modelo:** um torneio entre `brettel`, `vienot` e `machado`, com a mesma pergunta.
3. **Brilho:** só com imagens que têm bastante da cor ligada ao cone afetado (vermelho para protan, verde para deutan, azul para tritan). A e B diferem apenas no brilho dessa cor, e uma busca vai estreitando o valor que deixa a simulação mais igual à original.
4. **Severidade:** uma das imagens é cópia da original e a outra é simulada, e a pergunta é qual delas é diferente. Uma escada (*staircase*, método clássico da psicofísica) sobe a severidade quando a pessoa não vê diferença e desce quando vê. O resultado é a simulação mais forte que a pessoa ainda não distingue da original.

A ideia por trás: se a simulação estiver certa para você, ela é indistinguível da original *para os seus olhos*, porque só remove o que você já não enxerga.

No fim, a página gera um perfil em JSON, com o tipo, o modelo, a severidade e o registro de todas as escolhas.

A página `converter.html` aplica um perfil (ou parâmetros escolhidos à mão) a qualquer imagem: você carrega o JSON e a imagem, compara a original com a simulada e baixa o resultado. A imagem é processada no próprio navegador e não é enviada para lugar nenhum.

A interface é toda em cinza neutro, de propósito: cores em volta das imagens alteram a percepção das cores dentro delas.

**Para rodar localmente**, a página precisa ser servida por HTTP (os módulos JavaScript não carregam direto do disco):

```bash
cd web && python3 -m http.server 8000
```

E abra `http://localhost:8000` no navegador.

**Isto não é um diagnóstico.** A tela não é calibrada e a luz do ambiente interfere. Para confirmar daltonismo, procure um oftalmologista.

## Testes

Para conferir se o CLI e o `oby.js` dão o mesmo resultado (precisa de Python com Pillow e numpy, e de Node.js), com o CLI já compilado:

```bash
python3 tests/compare.py
```

## Tipos de deficiência

| Tipo | Cone afetado | Confusão principal |
|------|--------------|--------------------|
| `protan` | L (longo, "vermelho") | vermelho e verde; vermelhos ficam escuros |
| `deutan` | M (médio, "verde") | vermelho e verde |
| `tritan` | S (curto, "azul") | azul e verde, amarelo e rosa |

Com **severidade 1** o cone está ausente (dicromacia: protanopia, deuteranopia, tritanopia). Com severidade menor o cone existe, mas com sensibilidade alterada (tricromacia anômala: protanomalia, deuteranomalia, tritanomalia), que é a forma mais comum de daltonismo.

## Modelos

| Modelo | Artigo | Indicado para | Severidade parcial |
|--------|--------|---------------|--------------------|
| `brettel` | Brettel, Viénot e Mollon (1997) | todos; o mais preciso para tritan | interpolação linear |
| `vienot` | Viénot, Brettel e Mollon (1999) | protan e deutan | interpolação linear |
| `machado` | Machado, Oliveira e Fernandes (2009) | tricromacia anômala | nativa (modelo fisiológico) |
| `vischeck` | Brettel (1997), constantes do Vischeck | compatibilidade com o GIMP | interpolação linear |
| `auto` | | escolha automática (padrão) | |

O modo `auto` segue a recomendação do projeto DaltonLens: `brettel` para tritan, `machado` quando a severidade é menor que 1 e `vienot` nos demais casos.

Para protan e deutan em severidade 1, os três modelos modernos dão resultados muito parecidos. O `vienot` e o `machado` são pouco precisos para tritan; o programa avisa quando você combina os dois.

### Como funcionam

Os três primeiros seguem o mesmo princípio:

1. **Linearização:** o valor RGB da imagem (0 a 255) é convertido para RGB linear usando a curva do padrão sRGB.
2. **RGB → LMS:** uma matriz leva o RGB linear para o espaço LMS, que representa a resposta dos três tipos de cone da retina.
3. **Projeção:** como o dicromata perde um dos cones, a cor é projetada sobre uma superfície de cores que dicromatas e tricromatas percebem igual: o eixo dos cinzas e algumas cores espectrais.
   - **Brettel 1997:** a superfície é formada por **dois semiplanos**. Para protan e deutan eles passam por 475 nm (azul) e 575 nm (amarelo); para tritan, por 485 nm (ciano) e 660 nm (vermelho). Cada cor é projetada no semiplano do seu lado.
   - **Viénot 1999:** simplifica para **um único plano**, o que funciona bem para protan e deutan, mas não para tritan.
4. **LMS → RGB:** a matriz inversa leva de volta para RGB linear, que é limitado ao intervalo válido e convertido de volta para sRGB.

Como todas essas etapas são lineares, o programa usa matrizes 3×3 pré-calculadas que fazem o caminho inteiro de uma vez.

O **Machado 2009** é diferente: em vez de remover um cone, ele desloca o pico de sensibilidade do cone afetado e passa o resultado por um modelo de cores oponentes (teoria dos estágios da visão). Isso permite simular cada grau de severidade de forma fisiologicamente fundamentada. Os autores publicaram matrizes para severidades de 0,0 a 1,0 em passos de 0,1; o programa interpola entre elas.

O **Vischeck** é o Brettel 1997 com as constantes originais do Vischeck (também usadas no filtro do GIMP): uma matriz RGB→LMS calibrada para um monitor CRT específico e gama 2.0 no lugar da curva sRGB. Está aqui por compatibilidade e comparação; para uso normal, prefira `brettel`.

### Brilho

Os modelos de projeção preservam a resposta dos cones que a pessoa tem, mas o brilho percebido de algumas cores pode não bater com o de cada pessoa. Na prática, um protanope pode ver os vermelhos mais escuros do que o modelo prevê.

O parâmetro de brilho (`-l`, ou `luminance` no perfil) corrige isso: multiplica o peso da cor ligada ao cone afetado na luminância de cada pixel. Com 1, a simulação é o modelo puro. Abaixo de 1, esses tons ficam mais escuros; acima, mais claros. Cinzas, branco e preto nunca mudam.

É um ajuste empírico, medido na calibração, e não parte dos modelos originais.

O canal alfa (transparência) é sempre preservado.

## Compilação

Não há dependências externas. A leitura e gravação de imagens usa os headers `stb_image.h` e `stb_image_write.h`, que já vêm na pasta `cli/`. É preciso um compilador com suporte a C++17 (g++ ou clang++).

Todos os comandos abaixo são executados dentro de `cli/`.

**Com CMake:**

```bash
cmake -B build && cmake --build build
```

O executável fica em `cli/build/oby`. Para instalar no sistema: `sudo cmake --install build`.

**Com Make:**

```bash
make
```

O executável fica na própria pasta. Para instalar: `sudo make install` (vai para `/usr/local/bin`; mude com `PREFIX=...`). Para limpar: `make clean`.

## Uso

```
oby <imagem> [opções]
```

| Opção | Valor | Padrão |
|-------|-------|--------|
| `-t`, `--type` | `protan`, `deutan`, `tritan` ou `all` (aceita `p`, `d`, `t`) | `all` |
| `-m`, `--model` | `auto`, `brettel`, `vienot`, `machado`, `vischeck` | `auto` |
| `-s`, `--severity` | número de 0 a 1 | `1` |
| `-l`, `--luminance` | brilho da cor ligada ao cone afetado, de 0.2 a 2 (ver abaixo) | `1` |
| `-p`, `--profile` | perfil JSON gerado pela calibração | |
| `-o`, `--output` | arquivo de saída (PNG, JPG, BMP ou TGA) | automático |
| `-q`, `--quality` | qualidade do JPG, de 1 a 100 | `95` |
| `-h`, `--help` | mostra a ajuda | |

As opções longas aceitam as duas formas: `--type protan` ou `--type=protan`.

A entrada pode ser PNG, JPG, BMP, TGA, GIF (primeiro quadro), PSD ou outros formatos lidos pelo stb_image.

Sem `--output`, o resultado é salvo ao lado do original, no mesmo formato (ou PNG, se o formato não puder ser gravado), com o tipo, o modelo e a severidade no nome.

### Exemplos

Gerar os três tipos com o modelo automático:

```bash
oby foto.png
# foto_protan_vienot.png
# foto_deutan_vienot.png
# foto_tritan_brettel.png
```

Um tipo e um modelo específicos:

```bash
oby foto.png --type protan --model brettel
# foto_protan_brettel.png
```

Deuteranomalia moderada, com nome de saída escolhido:

```bash
oby foto.jpg -t deutan -s 0.6 -o deutan60.jpg
```

Usar o perfil da calibração (tipo, modelo e severidade vêm do arquivo):

```bash
oby foto.png --profile meu-perfil.json
```

O que for dado na linha de comando tem prioridade sobre o perfil. Por exemplo, o perfil com severidade 1:

```bash
oby foto.png --profile meu-perfil.json -s 1
```

Comparar todos os modelos para protan:

```bash
for m in brettel vienot machado vischeck; do oby foto.png -t protan -m $m; done
```

Códigos de saída: `0` sucesso, `1` argumentos inválidos, `2` erro ao abrir, `3` erro ao salvar.

## Limitações

Simulação não é percepção. Alguns pontos para ter em mente:

- **Variação individual.** A visão de cada pessoa é única. Os modelos representam um observador "médio" com aquela deficiência.
- **Tela e imagem.** O programa supõe que a imagem está em sRGB e que será vista numa tela sRGB calibrada. Perfis de cor embutidos (ICC) são ignorados.
- **Severidade nos modelos de projeção.** Em `brettel`, `vienot` e `vischeck`, a severidade parcial é só uma mistura com a imagem original, sem base fisiológica. Para tricromacia anômala, use `machado`.
- **Tritan.** Os dados experimentais sobre tritanopia são escassos; todos os modelos são menos confiáveis nesse caso.

## Créditos

**Algoritmos:**

- BRETTEL, H.; VIÉNOT, F.; MOLLON, J. D. Computerized simulation of color appearance for dichromats. *Journal of the Optical Society of America A*, v. 14, n. 10, p. 2647-2655, 1997. DOI: [10.1364/JOSAA.14.002647](https://doi.org/10.1364/JOSAA.14.002647).
- VIÉNOT, F.; BRETTEL, H.; MOLLON, J. D. Digital video colourmaps for checking the legibility of displays by dichromats. *Color Research & Application*, v. 24, n. 4, p. 243-252, 1999.
- MACHADO, G. M.; OLIVEIRA, M. M.; FERNANDES, L. A. F. A physiologically-based model for simulation of color vision deficiency. *IEEE Transactions on Visualization and Computer Graphics*, v. 15, n. 6, p. 1291-1298, 2009. Matrizes publicadas pelos autores em [inf.ufrgs.br/~oliveira](https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html).

**Constantes e implementações de referência:**

- **DaltonLens**, de Nicolas Burrus: as matrizes pré-calculadas de `brettel` e `vienot` (sRGB e modelo LMS de Smith e Pokorny) vêm da [libDaltonLens](https://github.com/DaltonLens/libDaltonLens), em domínio público. As matrizes do Machado foram conferidas com o [DaltonLens-Python](https://github.com/DaltonLens/DaltonLens-Python).
- **Vischeck**, de Bob Dougherty e Alex Wade: constantes do modelo `vischeck`, depois incorporadas ao **GIMP** no filtro de exibição *Color Deficient Vision*.
- SMITH, V. C.; POKORNY, J. Spectral sensitivity of the foveal cone photopigments between 400 and 500 nm. *Vision Research*, v. 15, n. 2, p. 161-171, 1975.

**Bibliotecas:**

- [stb_image e stb_image_write](https://github.com/nothings/stb), de Sean Barrett. Domínio público ou licença MIT, à escolha.

**Leitura recomendada:**

- BURRUS, N. [Review of open source color blindness simulations](https://daltonlens.org/opensource-cvd-simulation/). DaltonLens, 2021.
- BURRUS, N. [Understanding CVD simulation](https://daltonlens.org/understanding-cvd-simulation/). DaltonLens, 2021.

**Nome:**

- NAVARRO, E. A. *Dicionário de tupi antigo: a língua indígena clássica do Brasil*. São Paulo: Global, 2013. Verbete *obyeté*, p. 355.

## Licença

Copyright (C) 2026 Saulo Popov Zambiasi.

O código do oby é software livre: você pode redistribuí-lo e modificá-lo sob os termos da **GNU General Public License, versão 3** ou (a seu critério) qualquer versão posterior. O texto completo está em [`LICENSE`](LICENSE).

Em resumo: qualquer pessoa pode usar, estudar, modificar e distribuir o oby, desde que as versões distribuídas continuem livres, sob a mesma licença.

Partes de terceiros mantêm as suas próprias licenças:

- `cli/stb_image.h` e `cli/stb_image_write.h`: domínio público ou MIT, à escolha (Sean Barrett).
- As fotos em `web/imagens/`: domínio público ou CC0 (ver [`web/imagens/CREDITOS.md`](web/imagens/CREDITOS.md)).
- As constantes dos modelos são dados publicados pelos autores citados em **Créditos**.

> *Information wants to be free.*
>
> Stewart Brand, respondendo a Steve Wozniak na primeira Hackers Conference (1984). A fala completa era uma tensão: a informação quer ser cara, porque é valiosa, e quer ser livre, porque distribuí-la custa cada vez menos. A segunda metade virou lema da cultura hacker e do software livre. A transcrição está em [*Information wants to be free*, na Wikipédia](https://en.wikipedia.org/wiki/Information_wants_to_be_free).

## Histórico

Este programa começou como um porte para C++ de um simulador em Java (baseado nas constantes do Vischeck), obtido por descompilação. Depois foi revisado, corrigido e ampliado com os modelos modernos e a interface de linha de comando atual, e renomeado para *oby*.

Organização, porte e manutenção: Saulo Popov Zambiasi.
