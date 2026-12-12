"""Uma imagem de prévia (1200×630) por treino, para o cartão do link no WhatsApp, Instagram, Telegram...

Cada t/<id>.html (feita pelo previas.py) aponta o og:image para og/<id>.jpg. Assim o cartão mostra a rota e
os números daquele treino, e não a mesma foto em todos os links.

Roda no workflow, depois de montar a pasta _site e ANTES do previas.py (ele só usa a imagem que existir):
    python scripts/imagens_previa.py _site --cache ~/og-cache

São quase mil treinos e o robô roda várias vezes por dia, então nada de desenhar tudo de novo a cada rodada.
As imagens ficam numa pasta de cache (o workflow guarda essa pasta de uma rodada para a outra com o
actions/cache), junto com um manifesto: para cada treino, uma impressão digital (hash) de tudo o que aparece
na imagem. Só se desenha o treino novo ou o que mudou (nome, números, rota...). Mudou o desenho? Some 1 em
VERSAO_DESENHO e todas saem de novo na próxima rodada.

As rotas vêm só de data/rotas.json: as já cortadas para a privacidade, as mesmas que o site mostra.
Precisa do Pillow (pip install pillow). As fontes ficam em scripts/fontes (licença OFL, nos arquivos OFL-*.txt).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import shutil
import time
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

from previas import CORRIDA_A_PE, PEDAL, TIPOS, cidade_de, dia_por_extenso, nome_pt, numero, relogio, tem_pagina
from sync_strava import decodificar

# Mudou alguma coisa no desenho? Some 1 aqui: o manifesto deixa de bater e todas as imagens saem de novo.
VERSAO_DESENHO = 1

LARGURA, ALTURA = 1200, 630
# JPEG qualidade 82 com cor em 4:2:0: ~40 KB cada (o WhatsApp recusa prévia acima de ~300 KB) e não se
# nota diferença do 4:4:4, que gasta o dobro do tempo
QUALIDADE = 82

# as cores do site (tema escuro)
FUNDO = (0x19, 0x0C, 0x07)     # café
BRILHO = (0xB6, 0x51, 0x27)    # o brilho suave no canto e o halo da rota
CREME = (0xE9, 0xD7, 0xB4)     # texto
CREME_2 = (0xB4, 0x9F, 0x82)   # texto de apoio
LARANJA = (0xE0, 0x80, 0x4F)   # destaque e rota
FIO = (0x4A, 0x36, 0x2A)       # o fio fino em cima dos números

FONTES = Path(__file__).resolve().parent / "fontes"
FORUM = FONTES / "Forum-Regular.ttf"
MANROPE = FONTES / "Manrope-VariableFont_wght.ttf"  # fonte variável: o peso sai de set_variation_by_name

MARGEM = 72                          # margem da esquerda (texto)
TOPO_MARCA = 86                      # linha de base do "THE OCEANTHIEF RUN"
BASE_NUMEROS = ALTURA - 70           # linha de base dos números grandes
CAIXA_ROTA = (668, 54, LARGURA - 58, ALTURA - 54)  # onde a rota cabe (lado direito, ~45% da largura)
FOLGA_COLUNA = 44                    # espaço entre o texto e a rota
SUPER = 3                            # a rota é desenhada 3x maior e reduzida: linha lisa, sem serrilhado


# ------------------------------------------------------------------ fontes e texto
@lru_cache(maxsize=None)
def fonte(qual: str, tamanho: int) -> ImageFont.FreeTypeFont:
    """qual = "forum" ou um peso da Manrope ("Medium", "SemiBold", "Bold"...)."""
    if qual == "forum":
        return ImageFont.truetype(str(FORUM), tamanho)
    f = ImageFont.truetype(str(MANROPE), tamanho)
    f.set_variation_by_name(qual)
    return f


@lru_cache(maxsize=8192)
def medir(qual: str, tamanho: int, texto: str) -> float:
    """Largura do texto em pixels. Guardada: as mesmas medidas se repetem de um treino para o outro."""
    return fonte(qual, tamanho).getlength(texto)


# Emojis saem do nome, como nas figuras do site. Lá é \p{Extended_Pictographic}, que o "re" do Python não
# conhece; aqui vão as faixas de Unicode onde os emojis moram, mais os "coladores" de emoji (seletor de
# variação FE0E/FE0F, o "zero width joiner" 200D, a tecla 20E3 e as etiquetas das bandeiras E0020-E007F).
FAIXAS_EMOJI = [
    (0x00A9, 0x00A9), (0x00AE, 0x00AE), (0x203C, 0x203C), (0x2049, 0x2049), (0x2122, 0x2122),
    (0x2139, 0x2139), (0x2194, 0x2199), (0x21A9, 0x21AA), (0x231A, 0x231B), (0x2328, 0x2328),
    (0x23CF, 0x23CF), (0x23E9, 0x23F3), (0x23F8, 0x23FA), (0x24C2, 0x24C2), (0x25AA, 0x25AB),
    (0x25B6, 0x25B6), (0x25C0, 0x25C0), (0x25FB, 0x25FE), (0x2600, 0x27BF), (0x2934, 0x2935),
    (0x2B05, 0x2B07), (0x2B1B, 0x2B1C), (0x2B50, 0x2B50), (0x2B55, 0x2B55), (0x3030, 0x3030),
    (0x303D, 0x303D), (0x3297, 0x3297), (0x3299, 0x3299), (0x1F000, 0x1FAFF), (0x1FC00, 0x1FFFD),
    (0xFE0E, 0xFE0F), (0x200D, 0x200D), (0x20E3, 0x20E3), (0xE0020, 0xE007F),
]
RE_EMOJI = re.compile("[" + "".join(f"{re.escape(chr(a))}-{re.escape(chr(b))}" for a, b in FAIXAS_EMOJI) + "]")
NENHUM = chr(0x10FFFD)  # um caractere que nenhuma fonte tem


@lru_cache(maxsize=None)
def tem_glifo(qual: str, ch: str) -> bool:
    """A fonte desenha este caractere? Um caractere que ela não tem sai igual ao de um que nenhuma fonte
    tem (o "tofu", a caixinha vazia): é assim que dá para saber, sem ler a tabela da fonte."""
    if ch.isspace():
        return True
    f = fonte(qual, 40)

    def retrato(c: str) -> tuple:
        img = Image.new("L", (100, 100), 0)
        ImageDraw.Draw(img).text((20, 70), c, font=f, fill=255, anchor="ls")
        return f.getlength(c), img.tobytes()

    return retrato(ch) != retrato(NENHUM)


def limpar(texto: str, qual: str = "forum") -> str:
    """Tira os emojis e o que a fonte não sabe desenhar, e arruma os espaços que sobraram."""
    texto = RE_EMOJI.sub("", texto or "")
    texto = re.sub(r"-[ \t]*\n\s*", "-", texto)  # "meia-" no fim de uma linha e "maratona" na outra: "meia-maratona"
    texto = "".join(ch for ch in texto if tem_glifo(qual, ch))
    texto = re.sub(r"\s+([)\].,!?;:])", r"\1", texto)  # "(era 500m 🥲)" vira "(era 500m)", e não "(era 500m )"
    texto = re.sub(r"([(\[])\s+", r"\1", texto)
    return re.sub(r"\s{2,}", " ", texto).strip()


def largura_espacada(texto: str, qual: str, tamanho: int, espaco: float) -> float:
    return sum(medir(qual, tamanho, ch) for ch in texto) + espaco * max(len(texto) - 1, 0)


@lru_cache(maxsize=256)
def carimbo(texto: str, qual: str, tamanho: int, espaco: float) -> tuple[Image.Image, int]:
    """Texto com as letras afastadas (o letter-spacing do CSS, que o Pillow não tem), desenhado uma vez numa
    máscara e reaproveitado: os rótulos ("DISTÂNCIA", "CORRIDA"...) se repetem em quase todas as imagens.
    Devolve a máscara e a altura da linha de base dentro dela."""
    f = fonte(qual, tamanho)
    subida, descida = f.getmetrics()
    m = Image.new("L", (math.ceil(largura_espacada(texto, qual, tamanho, espaco)) + 4, subida + descida), 0)
    d = ImageDraw.Draw(m)
    x = 0.0
    for ch in texto:
        d.text((x, subida), ch, font=f, fill=255, anchor="ls")
        x += medir(qual, tamanho, ch) + espaco
    return m, subida


def carimbar(img: Image.Image, x: float, base: float, texto: str, qual: str, tamanho: int, espaco: float, cor) -> None:
    m, subida = carimbo(texto, qual, tamanho, espaco)
    img.paste(cor, (round(x), round(base) - subida), m)


def quebrar(palavras: list[str], tamanho: int, largura: float) -> list[str] | None:
    """Uma ou duas linhas que caibam na largura; None se não couber.
    Com duas, o corte fica onde as linhas ficam mais parecidas (nada de uma palavra sozinha embaixo)."""
    inteiro = " ".join(palavras)
    if medir("forum", tamanho, inteiro) <= largura:
        return [inteiro]
    melhor = None
    for i in range(1, len(palavras)):
        a, b = " ".join(palavras[:i]), " ".join(palavras[i:])
        maior = max(medir("forum", tamanho, a), medir("forum", tamanho, b))
        if maior <= largura and (melhor is None or maior < melhor[0]):
            melhor = (maior, [a, b])
    return melhor[1] if melhor else None


def encaixar_nome(nome: str, largura: float, maior: int, menor: int) -> tuple[int, list[str]]:
    """O maior tamanho em que o nome cabe em até duas linhas. Nem no menor? Corta com reticências."""
    palavras = nome.split()
    for tamanho in range(maior, menor - 1, -2):
        linhas = quebrar(palavras, tamanho, largura)
        if linhas:
            return tamanho, linhas
    # não coube: enche a primeira linha, e a segunda vai até onde der, terminando em "…"
    reticencias = "…" if tem_glifo("forum", "…") else "..."

    def cabe(texto: str) -> bool:
        return medir("forum", menor, texto) <= largura

    def cortar(texto: str) -> str:
        inteiro = texto
        while texto and not cabe(texto.rstrip(" ,.;:-(") + reticencias):
            texto = texto[:-1]
        # parou no meio de uma palavra? volta para o fim da palavra anterior ("da Ascom…" vira "da…")
        if texto != inteiro and not inteiro[len(texto)].isspace() and " " in texto:
            texto = texto.rsplit(" ", 1)[0]
        return texto.rstrip(" ,.;:-(") + reticencias

    primeira = ""
    while palavras and cabe(f"{primeira} {palavras[0]}".strip()):
        primeira = f"{primeira} {palavras.pop(0)}".strip()
    if not primeira:  # a primeira palavra sozinha já passa da linha (um nome sem espaços)
        return menor, [cortar(" ".join(palavras))]
    if not palavras:
        return menor, [primeira]
    segunda = " ".join(palavras)
    return menor, [primeira, segunda if cabe(segunda) else cortar(segunda)]


# ------------------------------------------------------------------ o que vai na imagem
def numeros_do_treino(a: dict) -> list[tuple[str, str, str]]:
    """Os números grandes: (rótulo, valor, unidade). Na prova vale o tempo total (o relógio da prova), como
    nas figuras do site; no treino, o tempo em movimento. O ritmo usa o mesmo tempo que aparece ao lado.
    O ritmo de cada esporte segue o descricao() do previas.py: /km a pé, km/h no pedal, /100 m na natação."""
    tipo, m = a.get("t"), a.get("m") or 0
    prova = bool(a.get("prova") and a.get("e"))
    s = a.get("e") if prova else (a.get("s") or 0)
    itens = []
    if m:
        if tipo == "Swim":
            itens.append(("Distância", numero(m, 0), "m"))
        else:
            itens.append(("Distância", numero(m / 1000, 2), "km"))
    if s:
        itens.append(("Tempo de prova" if prova else "Tempo", relogio(s), ""))
    if m and s:
        if tipo in CORRIDA_A_PE:
            itens.append(("Ritmo", relogio(s / (m / 1000)), "/km"))
        elif tipo in PEDAL:
            itens.append(("Velocidade", numero((m / 1000) / (s / 3600), 1), "km/h"))
        elif tipo == "Swim":
            itens.append(("Ritmo", relogio(s / (m / 100)), "/100 m"))
    # sem distância (musculação, treino funcional...): a frequência cardíaca, se tiver, completa a faixa
    if not m:
        if a.get("hr"):
            itens.append(("FC média", str(round(a["hr"])), "bpm"))
        if a.get("hrx"):
            itens.append(("FC máxima", str(round(a["hrx"])), "bpm"))
    return itens[:3]


def dados_da_imagem(a: dict, lugares: list, rota: str) -> dict:
    """Tudo o que aparece na imagem, já pronto. É também o que entra na impressão digital do manifesto."""
    tipo = TIPOS.get(a.get("t"), a.get("t") or "Treino")
    nome = limpar(nome_pt(a.get("n", ""))) or tipo
    rotulo = f"{tipo} · Prova" if a.get("prova") else tipo
    linha = " · ".join(x for x in (dia_por_extenso(a.get("d", "")), cidade_de(a, lugares)) if x)
    return {"v": VERSAO_DESENHO, "nome": nome, "rotulo": rotulo, "linha": linha,
            "numeros": numeros_do_treino(a), "rota": rota or ""}


def impressao(dados: dict) -> str:
    return hashlib.sha1(json.dumps(dados, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:20]


# ------------------------------------------------------------------ desenho
@lru_cache(maxsize=1)
def fundo() -> Image.Image:
    """O que é igual em todas, feito uma vez só: o café, um brilho laranja bem suave no canto de cima, à
    direita, e a marca THE OCEANTHIEF RUN."""
    base = Image.new("RGB", (LARGURA, ALTURA), FUNDO)
    raio = 760
    # radial_gradient: 0 no centro, 255 na borda. Invertido e suavizado (curva ao quadrado), vira o brilho.
    grad = Image.radial_gradient("L").resize((raio * 2, raio * 2), Image.BILINEAR)
    grad = grad.point(lambda v: round(0.26 * 255 * max(0.0, 1 - v / 255) ** 2))
    mascara = Image.new("L", (LARGURA, ALTURA), 0)
    mascara.paste(grad, (LARGURA - 170 - raio, -150 - raio))
    base = Image.composite(Image.new("RGB", base.size, BRILHO), base, mascara)
    # um grão finíssimo: no JPEG, degradê escuro e liso vira faixas; o grão esconde as faixas
    grao = Image.effect_noise((LARGURA, ALTURA), 6).convert("RGB")
    base = Image.blend(base, grao, 0.022)
    espaco = 4.2
    carimbar(base, MARGEM, TOPO_MARCA, "THE OCEANTHIEF", "SemiBold", 17, espaco, CREME_2)
    x = MARGEM + largura_espacada("THE OCEANTHIEF ", "SemiBold", 17, espaco) + espaco
    carimbar(base, x, TOPO_MARCA, "RUN", "SemiBold", 17, espaco, LARANJA)
    return base


def desenhar_rota(img: Image.Image, trechos: list[list[tuple[float, float]]]) -> bool:
    """A rota dentro da CAIXA_ROTA, sem distorcer: a longitude encolhe pelo cosseno da latitude.
    Cada trecho (o corte de privacidade pode partir a rota em pedaços) é uma linha separada.
    Devolve False (e não desenha nada) se não houver rota que se veja: menos de 2 pontos, ou todos no
    mesmo lugar (menos de ~10 m de um lado a outro)."""
    todos = [p for tr in trechos for p in tr]
    if len(todos) < 2:
        return False
    x0, y0, x1, y1 = CAIXA_ROTA
    larg, alt = x1 - x0, y1 - y0
    k = math.cos(math.radians(sum(p[0] for p in todos) / len(todos)))
    proj = [[(lng * k, -lat) for lat, lng in tr] for tr in trechos]
    xs = [p[0] for tr in proj for p in tr]
    ys = [p[1] for tr in proj for p in tr]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    if max(maxx - minx, maxy - miny) < 0.0001:
        return False
    folga = 24  # espaço para o halo não bater na borda da caixa
    escala = min((larg - 2 * folga) / max(maxx - minx, 1e-9), (alt - 2 * folga) / max(maxy - miny, 1e-9))
    dx = (larg - (maxx - minx) * escala) / 2  # centraliza na caixa
    dy = (alt - (maxy - miny) * escala) / 2
    pontos = [[((x - minx) * escala + dx, (y - miny) * escala + dy) for x, y in tr] for tr in proj]

    def tracar(fator: float, grossura: float) -> Image.Image:
        """A linha da rota como máscara (branco = rota), na escala pedida."""
        m = Image.new("L", (round(larg * fator), round(alt * fator)), 0)
        d = ImageDraw.Draw(m)
        g = grossura * fator
        for tr in pontos:
            xy = [(x * fator, y * fator) for x, y in tr]
            if len(xy) > 1:
                d.line(xy, fill=255, width=round(g), joint="curve")
            for x, y in (xy[0], xy[-1]):  # pontas redondas
                d.ellipse((x - g / 2, y - g / 2, x + g / 2, y + g / 2), fill=255)
        return m

    caixa = img.crop((x0, y0, x1, y1))
    # um halo suave por baixo da linha (a rota "acende" sobre o café). Feito em meia escala: o desfoque
    # esconde a diferença e sai quatro vezes mais barato.
    halo = tracar(0.5, 14).filter(ImageFilter.GaussianBlur(5)).resize((larg, alt), Image.BILINEAR)
    caixa = Image.composite(Image.new("RGB", caixa.size, BRILHO), caixa, halo.point(lambda v: v * 45 // 100))
    linha = tracar(SUPER, 6).reduce(SUPER)
    caixa = Image.composite(Image.new("RGB", caixa.size, LARANJA), caixa, linha)
    # a largada: um ponto creme com um anel da cor do fundo, para destacar da linha
    sx, sy = pontos[0][0]
    d = ImageDraw.Draw(caixa)
    d.ellipse((sx - 11, sy - 11, sx + 11, sy + 11), fill=FUNDO)
    d.ellipse((sx - 7.5, sy - 7.5, sx + 7.5, sy + 7.5), fill=CREME)
    img.paste(caixa, (x0, y0))
    return True


def imagem(dados: dict) -> Image.Image:
    img = fundo().copy()
    draw = ImageDraw.Draw(img)
    trechos = [tr for tr in (decodificar(p) for p in dados["rota"].split()) if tr]
    com_rota = desenhar_rota(img, trechos)
    # sem rota, o texto e os números ficam com a largura toda (nada de caixa vazia)
    largura = (CAIXA_ROTA[0] - FOLGA_COLUNA - MARGEM) if com_rota else (LARGURA - 2 * MARGEM)

    # faixa de números, de baixo para cima: o valor grande, o rótulo pequeno em cima e um fio por cima de tudo.
    # Começa grande e diminui até caber na coluna.
    itens = dados["numeros"]
    vao = 38 if com_rota else 72
    for tv in range(64 if com_rota else 76, 33, -2):
        tu = round(tv * 0.4)
        larguras = [max(medir("SemiBold", tv, v) + (medir("Medium", tu, " " + u) if u else 0),
                        largura_espacada(r.upper(), "Bold", 15, 2.4)) for r, v, u in itens]
        if sum(larguras) + vao * (len(itens) - 1) <= largura:
            break
    fv, fu = fonte("SemiBold", tv), fonte("Medium", tu)
    base_rotulo = BASE_NUMEROS - round(tv * 0.72) - 20
    fio = base_rotulo - 38
    x = MARGEM
    for (rotulo, valor, unidade), w in zip(itens, larguras):
        carimbar(img, x, base_rotulo, rotulo.upper(), "Bold", 15, 2.4, CREME_2)
        draw.text((x, BASE_NUMEROS), valor, font=fv, fill=CREME, anchor="ls")
        if unidade:
            draw.text((x + medir("SemiBold", tv, valor) + medir("Medium", tu, " "), BASE_NUMEROS), unidade,
                      font=fu, fill=CREME_2, anchor="ls")
        x += w + vao
    if itens:
        draw.line((MARGEM, fio, MARGEM + largura, fio), fill=FIO, width=2)

    # rótulo (tipo de treino), nome e a linha do dia e da cidade, centralizados entre a marca e o fio
    tn, linhas = encaixar_nome(dados["nome"], largura, 78 if com_rota else 84, 38)
    entre = round(tn * 1.04)
    altura_letra = round(tn * 0.7)  # do alto das maiúsculas à linha de base, na Forum
    abaixo = round(tn * 0.32) + 28  # da última linha do nome até a linha do dia: maior nome, mais folga
    altura_bloco = 26 + altura_letra + entre * (len(linhas) - 1) + (abaixo if dados["linha"] else 0)
    livre_topo, livre_base = TOPO_MARCA + 14, (fio if itens else BASE_NUMEROS)
    y = livre_topo + (livre_base - livre_topo - altura_bloco - 13) / 2 + 13
    carimbar(img, MARGEM, y, dados["rotulo"].upper(), "Bold", 16, 3.0, LARANJA)
    y += 26 + altura_letra
    fn = fonte("forum", tn)
    for i, linha in enumerate(linhas):
        draw.text((MARGEM - 2, y + i * entre), linha, font=fn, fill=CREME, anchor="ls")
    y += entre * (len(linhas) - 1)
    if dados["linha"]:
        linha = dados["linha"]
        while medir("Medium", 25, linha) > largura and " · " in linha:
            linha = linha.rsplit(" · ", 1)[0]  # sem espaço para a cidade: fica só o dia
        draw.text((MARGEM, y + abaixo), linha, font=fonte("Medium", 25), fill=CREME_2, anchor="ls")
    return img


def desenhar(dados: dict, destino: Path) -> int:
    """Desenha a imagem de um treino e grava em destino. Devolve o tamanho do arquivo em bytes.
    Sem arquivo temporário: se a rodada cair no meio, o manifesto antigo não bate e ela sai de novo."""
    imagem(dados).save(destino, "JPEG", quality=QUALIDADE, optimize=True, subsampling="4:2:0")
    return destino.stat().st_size


def _desenhar(tarefa: tuple[dict, str]) -> int:
    dados, caminho = tarefa
    return desenhar(dados, Path(caminho))


# ------------------------------------------------------------------ rodada
def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("pasta", nargs="?", default="_site", help="a pasta do site montada (padrão: _site)")
    p.add_argument("--cache", default=str(Path.home() / ".cache" / "oceanthief-og"),
                   help="onde ficam as imagens já feitas e o manifesto, entre uma rodada e outra")
    args = p.parse_args()
    inicio = time.perf_counter()
    pasta, cache = Path(args.pasta), Path(args.cache).expanduser()
    cache.mkdir(parents=True, exist_ok=True)

    site = json.loads((pasta / "data" / "site.json").read_text(encoding="utf-8"))
    rotas_arq = pasta / "data" / "rotas.json"
    rotas = {str(i): r for i, r in json.loads(rotas_arq.read_text(encoding="utf-8"))} if rotas_arq.exists() else {}
    lugares = site.get("lugares") or []

    arq_manifesto = cache / "manifesto.json"
    try:
        manifesto = json.loads(arq_manifesto.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        manifesto = {}

    novo, tarefas = {}, []
    for a in site.get("atividades", []):
        if not tem_pagina(a, pasta):
            continue
        id_ = str(a["id"])
        dados = dados_da_imagem(a, lugares, rotas.get(id_, ""))
        novo[id_] = impressao(dados)
        if manifesto.get(id_) != novo[id_] or not (cache / f"{id_}.jpg").exists():
            tarefas.append((dados, str(cache / f"{id_}.jpg")))

    # treino apagado (ou que deixou de ter página): a imagem sai do cache também
    removidas = 0
    for arq in cache.glob("*.jpg"):
        if arq.stem not in novo:
            arq.unlink()
            removidas += 1

    # muitas de uma vez (a primeira rodada, ou VERSAO_DESENHO nova): divide entre os núcleos do processador
    if len(tarefas) > 40 and (os.cpu_count() or 1) > 1:
        with ProcessPoolExecutor() as grupo:
            list(grupo.map(_desenhar, tarefas, chunksize=8))
    else:
        for t in tarefas:
            _desenhar(t)
    arq_manifesto.write_text(json.dumps(novo, sort_keys=True, indent=0), encoding="utf-8")

    # As imagens vão para _site/og como "hard link" (o mesmo arquivo com dois nomes, sem copiar os bytes):
    # quase mil cópias custam bem mais. Se não der (cache em outro disco, por exemplo), copia mesmo.
    destino = pasta / "og"
    destino.mkdir(exist_ok=True)
    tamanhos = []
    for id_ in novo:
        origem, alvo = cache / f"{id_}.jpg", destino / f"{id_}.jpg"
        alvo.unlink(missing_ok=True)
        try:
            os.link(origem, alvo)
        except OSError:
            shutil.copyfile(origem, alvo)
        tamanhos.append(alvo.stat().st_size)

    # no GitHub Actions: avisa o passo seguinte se vale guardar o cache de novo (só quando algo mudou)
    mudou = bool(tarefas or removidas)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as saida:
            saida.write(f"mudou={'true' if mudou else 'false'}\n")
    media = sum(tamanhos) // max(len(tamanhos), 1) // 1024
    maior = max(tamanhos, default=0) // 1024
    print(f"Imagens de prévia: {len(novo)} em {destino} ({len(tarefas)} desenhadas agora, "
          f"{len(novo) - len(tarefas)} do cache, {removidas} removidas), "
          f"média {media} KB, maior {maior} KB, em {time.perf_counter() - inicio:.1f} s")


if __name__ == "__main__":
    main()
