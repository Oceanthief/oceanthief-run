"""Uma página por treino, para o link mandado no WhatsApp (ou Instagram, Telegram...) mostrar o treino.

O WhatsApp não roda JavaScript: a prévia do link sai das etiquetas <meta> do HTML. Como a página do treino
(atividade.html?id=...) é uma só para todos, a prévia era sempre a mesma. Aqui cada treino ganha o seu
t/<id>.html, uma cópia da atividade.html com o nome, a distância, o tempo e o dia nas etiquetas.
<base href="../"> faz os caminhos relativos (CSS, scripts, dados) continuarem apontando para a raiz.

Roda no workflow, depois de montar e etiquetar a pasta _site e de fazer as imagens (imagens_previa.py):
    python scripts/previas.py _site

Se existir a imagem do treino (og/<id>.jpg, com a rota e os números), o og:image aponta para ela; senão
fica a foto padrão do site. No fim grava o sitemap.xml e o robots.txt, para os buscadores.

Também marca as páginas da raiz com <meta name="previas">: é assim que o JavaScript sabe que pode usar
os links t/<id>.html (no computador, sem esta etapa, os links continuam atividade.html?id=...).
Só biblioteca padrão.
"""
from __future__ import annotations

import datetime
import html
import json
import re
import sys
from pathlib import Path

DIAS = ["segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado", "domingo"]
MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
TIPOS = {
    "Run": "Corrida", "TrailRun": "Trail", "VirtualRun": "Esteira", "Walk": "Caminhada", "Hike": "Trilha",
    "Ride": "Pedal", "VirtualRide": "Rolo", "Swim": "Natação", "WeightTraining": "Musculação", "Workout": "Treino",
    "Soccer": "Futebol", "Yoga": "Yoga", "Elliptical": "Elíptico",
}
CORRIDA_A_PE = {"Run", "TrailRun", "VirtualRun", "Walk", "Hike"}
PEDAL = {"Ride", "VirtualRide", "GravelRide", "MountainBikeRide", "EBikeRide"}

# os nomes automáticos do Strava em inglês viram os nomes em português (o mesmo de nomeTreino() no comum.js)
EN_ESPORTE = {"Run": ("Corrida", "f"), "Walk": ("Caminhada", "f"), "Weight Training": ("Musculação", "f"), "Workout": ("Treino", "m"),
              "Swim": ("Natação", "f"), "Football (Soccer)": ("Futebol", "m"), "Soccer": ("Futebol", "m"), "Ride": ("Pedal", "m"), "Hike": ("Trilha", "f")}
EN_PERIODO = {"Morning": {"f": "matinal", "m": "matinal"}, "Lunch": "na hora do almoço", "Afternoon": {"f": "vespertina", "m": "vespertino"},
              "Evening": "ao entardecer", "Night": {"f": "noturna", "m": "noturno"}}
RE_AUTO = re.compile(r"^(%s) (%s)(\s+[^\w]*)?$" % ("|".join(EN_PERIODO), "|".join(re.escape(e) for e in EN_ESPORTE)))


def nome_pt(nome: str) -> str:
    m = RE_AUTO.match(nome or "")
    if not m:
        return nome or ""
    palavra, genero = EN_ESPORTE[m.group(2)]
    quando = EN_PERIODO[m.group(1)]
    return f"{palavra} {quando if isinstance(quando, str) else quando[genero]}{m.group(3) or ''}"


def relogio(s: float) -> str:
    s = round(s)
    h, m, ss = s // 3600, (s % 3600) // 60, s % 60
    return f"{h}:{m:02d}:{ss:02d}" if h else f"{m}:{ss:02d}"


def numero(v: float, casas: int) -> str:
    texto = f"{v:,.{casas}f}"  # 1,234.56
    return texto.replace(",", "X").replace(".", ",").replace("X", ".")


def dia_por_extenso(d: str) -> str:
    """"2026-11-01T07:30" vira "domingo, 1 nov 2026" (vazio se a data não vier certa)."""
    try:
        ano, mes, dia = int(d[:4]), int(d[5:7]), int(d[8:10])
        semana = DIAS[datetime.date(ano, mes, dia).weekday()]
    except (ValueError, IndexError, TypeError):
        return ""
    return f"{semana}, {dia} {MESES[mes - 1]} {ano}"


def cidade_de(a: dict, lugares: list) -> str:
    l = a.get("l")
    return (lugares[l].get("cidade") or "") if isinstance(l, int) and 0 <= l < len(lugares) else ""


def tem_pagina(a: dict, pasta: Path) -> bool:
    """Só ganha página (e imagem de prévia) o treino com id de números e com o arquivo de detalhes publicado."""
    id_ = str(a.get("id", ""))
    return id_.isdigit() and (pasta / "data" / "atividades" / f"{id_}.json").exists()


def descricao(a: dict, lugares: list) -> str:
    partes = [TIPOS.get(a.get("t"), a.get("t") or "Treino")]
    m, s = a.get("m") or 0, a.get("s") or 0
    # na prova vale o tempo total, como na imagem de prévia e nas figuras do site
    if a.get("prova") and a.get("e"):
        s = a["e"]
    if m:
        medida = f"{numero(m / 1000, 2)} km em {relogio(s)}"
        if a.get("t") in CORRIDA_A_PE and s:
            medida += f" ({relogio(s / (m / 1000))} /km)"
        elif a.get("t") in PEDAL and s:
            medida += f" ({numero((m / 1000) / (s / 3600), 1)} km/h)"
        elif a.get("t") == "Swim" and s:
            medida += f" ({relogio(s / (m / 100))} /100 m)"
        partes.append(medida)
    elif s:
        partes.append(relogio(s))
    partes.append(", ".join(x for x in (dia_por_extenso(a.get("d", "")), cidade_de(a, lugares)) if x))
    return " · ".join(p for p in partes if p)


def trocar_meta(texto: str, atributo: str, chave: str, valor: str) -> str:
    padrao = re.compile(r'(<meta %s="%s" content=")[^"]*(")' % (atributo, re.escape(chave)))
    return padrao.sub(lambda m: m.group(1) + html.escape(valor, quote=True) + m.group(2), texto, count=1)


def marcar(texto: str) -> str:
    """<meta name="previas"> logo depois do <meta charset>, uma vez só."""
    if 'name="previas"' in texto:
        return texto
    return texto.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta name="previas" content="t/">', 1)


def main() -> None:
    pasta = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
    modelo = (pasta / "atividade.html").read_text(encoding="utf-8")
    site = json.loads((pasta / "data" / "site.json").read_text(encoding="utf-8"))
    perfil_arq = pasta / "config" / "perfil.json"
    perfil = json.loads(perfil_arq.read_text(encoding="utf-8")) if perfil_arq.exists() else {}
    nome_site = perfil.get("nome_site") or "Strava"

    url_modelo = re.search(r'<meta property="og:url" content="([^"]+)"', modelo)
    base = url_modelo.group(1).rsplit("/", 1)[0] + "/" if url_modelo else ""

    # as páginas da raiz (menos a de erro) passam a usar os links t/<id>.html
    for arq in pasta.glob("*.html"):
        if arq.name != "404.html":
            arq.write_text(marcar(arq.read_text(encoding="utf-8")), encoding="utf-8")
    modelo = marcar(modelo)

    destino = pasta / "t"
    destino.mkdir(exist_ok=True)
    lugares = site.get("lugares") or []
    rotas_arq = pasta / "data" / "rotas.json"
    com_rota = {str(i) for i, r in json.loads(rotas_arq.read_text(encoding="utf-8")) if r} if rotas_arq.exists() else set()
    feitas, com_imagem, treinos = 0, 0, []
    for a in site.get("atividades", []):
        if not tem_pagina(a, pasta):
            continue
        id_ = str(a["id"])
        nome = nome_pt(a.get("n", "")) or "Treino"
        desc = descricao(a, lugares)
        url = f"{base}t/{id_}.html"
        pagina = modelo.replace("<head>", '<head>\n  <base href="../">', 1)
        pagina = re.sub(r"<title>[^<]*</title>", f"<title>{html.escape(nome)}: {html.escape(nome_site)}</title>", pagina, count=1)
        pagina = trocar_meta(pagina, "name", "description", desc)
        pagina = trocar_meta(pagina, "property", "og:title", nome)
        pagina = trocar_meta(pagina, "property", "og:description", desc)
        pagina = trocar_meta(pagina, "property", "og:url", url)
        # a imagem do próprio treino (rota e números, feita pelo imagens_previa.py), se ela existir;
        # senão fica a foto padrão do site. O og:image precisa de endereço completo, por isso o "base".
        if base and (pasta / "og" / f"{id_}.jpg").exists():
            imagem = f"{base}og/{id_}.jpg"
            pagina = trocar_meta(pagina, "property", "og:image", imagem)
            pagina = trocar_meta(pagina, "property", "og:image:width", "1200")
            pagina = trocar_meta(pagina, "property", "og:image:height", "630")
            pagina = trocar_meta(pagina, "property", "og:image:alt",
                                 f"{'Rota e números' if id_ in com_rota else 'Números'} do treino {nome}")
            pagina = trocar_meta(pagina, "name", "twitter:image", imagem)  # só troca se a etiqueta existir
            com_imagem += 1
        if base:
            pagina = pagina.replace("</title>", f'</title>\n  <link rel="canonical" href="{html.escape(url, quote=True)}">', 1)
        (destino / f"{id_}.html").write_text(pagina, encoding="utf-8")
        treinos.append((url, str(a.get("d", ""))[:10]))
        feitas += 1
    print(f"Páginas de treino: {feitas} em {destino} ({com_imagem} com imagem própria)")
    gravar_mapa(pasta, base, treinos, site)


# as páginas da raiz que entram no sitemap.xml (saúde, vídeo e a de erro ficam de fora)
PAGINAS_MAPA = ["index.html", "evolucao.html", "provas.html", "conquistas.html", "pontos.html", "final-hundred.html", "plano.html"]


def gravar_mapa(pasta: Path, base: str, treinos: list[tuple[str, str]], site: dict) -> None:
    """sitemap.xml (a lista de páginas para os buscadores) e robots.txt (deixa todos entrarem e diz onde está a lista).
    O plano só entra quando não é rascunho ("rascunho": true no config/plano.json esconde as semanas)."""
    def data(d: str) -> str:  # o <lastmod> só aceita data de verdade (AAAA-MM-DD)
        return d if re.fullmatch(r"\d{4}-\d{2}-\d{2}", d or "") else ""

    robots = "User-agent: *\nAllow: /\n"
    if not base:
        # sem o endereço do site (og:url) não dá para montar a lista: buscador só aceita endereço completo
        (pasta / "robots.txt").write_text(robots, encoding="utf-8", newline="\n")
        print("Sem og:url na atividade.html: robots.txt sem sitemap.")
        return
    plano_arq = pasta / "config" / "plano.json"
    try:
        rascunho = bool(json.loads(plano_arq.read_text(encoding="utf-8")).get("rascunho"))
    except (OSError, ValueError, AttributeError):
        rascunho = True  # sem plano legível, a página do plano não entra
    atualizado = data(str(site.get("gerado_em", ""))[:10])
    paginas = []
    for nome in PAGINAS_MAPA:
        if not (pasta / nome).exists() or (nome == "plano.html" and rascunho):
            continue
        paginas.append((base if nome == "index.html" else base + nome, atualizado))
    linhas = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for url, quando in paginas + treinos:
        mod = f"<lastmod>{data(quando)}</lastmod>" if data(quando) else ""
        linhas.append(f"  <url><loc>{html.escape(url, quote=False)}</loc>{mod}</url>")
    linhas.append("</urlset>")
    (pasta / "sitemap.xml").write_text("\n".join(linhas) + "\n", encoding="utf-8", newline="\n")
    (pasta / "robots.txt").write_text(f"{robots}\nSitemap: {base}sitemap.xml\n", encoding="utf-8", newline="\n")
    print(f"sitemap.xml com {len(paginas) + len(treinos)} páginas, e robots.txt")


if __name__ == "__main__":
    main()
