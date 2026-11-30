"""Uma página por treino, para o link mandado no WhatsApp (ou Instagram, Telegram...) mostrar o treino.

O WhatsApp não roda JavaScript: a prévia do link sai das etiquetas <meta> do HTML. Como a página do treino
(atividade.html?id=...) é uma só para todos, a prévia era sempre a mesma. Aqui cada treino ganha o seu
t/<id>.html, uma cópia da atividade.html com o nome, a distância, o tempo e o dia nas etiquetas.
<base href="../"> faz os caminhos relativos (CSS, scripts, dados) continuarem apontando para a raiz.

Roda no workflow, depois de montar e etiquetar a pasta _site:
    python scripts/previas.py _site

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


def descricao(a: dict, lugares: list) -> str:
    partes = [TIPOS.get(a.get("t"), a.get("t") or "Treino")]
    m, s = a.get("m") or 0, a.get("s") or 0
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
    d = a.get("d", "")
    try:
        ano, mes, dia = int(d[:4]), int(d[5:7]), int(d[8:10])
        semana = DIAS[datetime.date(ano, mes, dia).weekday()]
        quando = f"{semana}, {dia} {MESES[mes - 1]} {ano}"
    except (ValueError, IndexError):
        quando = ""
    l = a.get("l")
    cidade = lugares[l].get("cidade") if isinstance(l, int) and 0 <= l < len(lugares) else ""
    partes.append(", ".join(x for x in (quando, cidade) if x))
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
    feitas = 0
    for a in site.get("atividades", []):
        id_ = str(a.get("id", ""))
        if not id_.isdigit() or not (pasta / "data" / "atividades" / f"{id_}.json").exists():
            continue
        nome = nome_pt(a.get("n", "")) or "Treino"
        desc = descricao(a, lugares)
        url = f"{base}t/{id_}.html"
        pagina = modelo.replace("<head>", '<head>\n  <base href="../">', 1)
        pagina = re.sub(r"<title>[^<]*</title>", f"<title>{html.escape(nome)}: {html.escape(nome_site)}</title>", pagina, count=1)
        pagina = trocar_meta(pagina, "name", "description", desc)
        pagina = trocar_meta(pagina, "property", "og:title", nome)
        pagina = trocar_meta(pagina, "property", "og:description", desc)
        pagina = trocar_meta(pagina, "property", "og:url", url)
        if base:
            pagina = pagina.replace("</title>", f'</title>\n  <link rel="canonical" href="{html.escape(url, quote=True)}">', 1)
        (destino / f"{id_}.html").write_text(pagina, encoding="utf-8")
        feitas += 1
    print(f"Páginas de treino: {feitas} em {destino}")


if __name__ == "__main__":
    main()
