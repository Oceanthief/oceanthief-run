"""O plano de treino para os scripts do calendário (plano_ics.py) e do relógio (intervals_icu.py).

As mesmas regras da página do plano (assets/js/treinos-plano.js), em Python: o tipo de cada treino pelo
título, as partes escritas no título ("3x3 km", "5x1600 m no ritmo de meia"), o aquecimento do detalhe
e o ritmo alvo. Os ritmos saem do VDOT, com a mesma conta de assets/js/analise.js: a melhor marca de 5 km
para cima dos últimos 12 meses (data/evolucao.json, mais o tempo oficial das provas em data/site.json).
Mudou uma regra lá, mude aqui também.

Só a biblioteca padrão, como o resto dos scripts.
"""

from __future__ import annotations

import json
import math
import re
import unicodedata
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
# o Brasil não tem horário de verão desde 2019: o "hoje" do Victor é sempre UTC-3
FUSO = timezone(timedelta(hours=-3))
CORRIDA = {"Run", "TrailRun", "VirtualRun"}
TIPOS = ["leve", "regenerativo", "longao", "maratona", "limiar", "intervalado", "fartlek", "subidas", "prova"]


def ler_json(caminho: Path, padrao=None):
    try:
        return json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return padrao


def hoje_local() -> date:
    return datetime.now(FUSO).date()


def normal(s) -> str:
    """Minúsculas e sem acento: "Longão" vira "longao"."""
    return "".join(c for c in unicodedata.normalize("NFD", str(s or "")) if unicodedata.category(c) != "Mn").lower()


def em_portugues(v):
    """Os textos do plano podem vir como {"pt": ..., "en": ...}: as regras leem o português."""
    if isinstance(v, dict):
        return v.get("pt") or next(iter(v.values()), "")
    return v or ""


def segundos_do_ritmo(texto) -> int | None:
    """"4:40" vira 280 (segundos por km)."""
    m = re.fullmatch(r"\s*(\d{1,2}):(\d{2})\s*", str(texto or ""))
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def relogio(seg: float) -> str:
    s = round(seg)
    return f"{s // 60}:{s % 60:02d}"


# ------------------------------------------------------------------ tipo e partes
RE_PARTE = re.compile(r"(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(km|minutos?|min|m|segundos?|s)\b(?:\s+(?:no |em )?ritmo de (maratona|meia|10k|5k|prova|limiar))?")


def partes_do_titulo(texto) -> list[dict]:
    """As partes de qualidade do título: repetições ("3x3 km") ou trechos com ritmo ("12 km no ritmo de
    maratona"). Um tamanho solto (o "27 km" do longão) fica de fora."""
    saida = []
    for m in RE_PARTE.finditer(normal(em_portugues(texto))):
        reps = int(m.group(1)) if m.group(1) else 1
        if not (reps > 1 or m.group(4)):
            continue
        valor = float(m.group(2).replace(",", "."))
        u = m.group(3)
        p = {"reps": reps, "ritmo": m.group(4)}
        if u == "km":
            p.update(m=valor * 1000, u="km")
        elif u == "m":
            p.update(m=valor, u="m")
        elif u.startswith("min"):
            p.update(s=valor * 60, u="min")
        else:
            p.update(s=valor, u="s")
        saida.append(p)
    return saida


def tipo_do_treino(w: dict) -> str:
    """O tipo pelo "tipo" do plano.json ou, sem ele, pelo título (a mesma ordem de perguntas do site)."""
    if w.get("tipo") in TIPOS:
        return w["tipo"]
    if w.get("prova"):
        return "prova"
    x = normal(em_portugues(w.get("titulo")))
    if re.search(r"\blong(ao|oes|o)\b|long run", x):
        return "longao"
    if re.search(r"regenerativ|\btrote\b|recuperac", x):
        return "regenerativo"
    if "fartlek" in x:
        return "fartlek"
    if re.search(r"subida|ladeira|morro", x):
        return "subidas"
    if re.search(r"tempo run|limiar|threshold|cruise", x):
        return "limiar"
    partes = partes_do_titulo(x)
    primeira = partes[0] if partes else None
    if primeira and primeira["ritmo"] in ("maratona", "prova"):
        return "maratona"
    if (primeira and primeira["reps"] > 1) or re.search(r"\btiros?\b|intervalad|\bseries\b", x):
        return "intervalado"
    if re.search(r"ritmo de (prova|maratona)", x):
        return "maratona"
    if re.search(r"\bprova\b|meia maratona|\bmaratona\b|\b(21|42)k\b", x):
        return "prova"
    return "leve"


# ------------------------------------------------------------------ VDOT (Daniels e Gilbert)
def _vo2(v: float) -> float:
    return -4.6 + 0.182258 * v + 0.000104 * v * v


def _fracao_max(minutos: float) -> float:
    return 0.8 + 0.1894393 * math.exp(-0.012778 * minutos) + 0.2989558 * math.exp(-0.1932605 * minutos)


def vdot_de(metros: float, segundos: float) -> float | None:
    if not (metros > 0 and segundos > 0):
        return None
    minutos = segundos / 60
    return _vo2(metros / minutos) / _fracao_max(minutos)


def tempo_equivalente(vdot: float, metros: float) -> float:
    lo, hi = metros / 1000 * 90, metros / 1000 * 900
    for _ in range(60):
        meio = (lo + hi) / 2
        if vdot_de(metros, meio) > vdot:
            lo = meio
        else:
            hi = meio
    return (lo + hi) / 2


def _velocidade_do_vo2(alvo: float) -> float:
    return (-0.182258 + math.sqrt(0.182258**2 + 4 * 0.000104 * (alvo + 4.6))) / (2 * 0.000104)


def ritmos_de_treino(vdot: float) -> dict:
    r = lambda f: 60000 / _velocidade_do_vo2(f * vdot)  # noqa: E731 (segundos por km)
    return {
        "leve": [r(0.62), r(0.7)],  # do mais lento ao mais rápido
        "maratona": tempo_equivalente(vdot, 42195) / 42.195,
        "limiar": r(0.88),
        "intervalado": r(0.975),
        "repeticao": r(1.05),
    }


BASES_VDOT = [("5K", 5000), ("10K", 10000), ("15K", 15000), ("Half-Marathon", 21097.5), ("30K", 30000), ("Marathon", 42195)]
OFICIAIS = {"Half-Marathon": (20800, 21400), "Marathon": (41700, 42800)}


def _data_atividade(a: dict) -> datetime:
    return datetime.strptime(a["d"][:16], "%Y-%m-%dT%H:%M")


def vdot_atual(evolucao: dict, atividades: list[dict], ate: datetime | None = None) -> dict | None:
    """O maior VDOT entre as melhores marcas de 5 km para cima dos 12 meses até `ate` (sem hora: agora)."""
    ate = ate or datetime.now(FUSO).replace(tzinfo=None)
    desde = ate - timedelta(days=365)
    corridas = [a for a in atividades if a.get("t") in CORRIDA]
    melhor = None
    for nome, d in BASES_VDOT:
        lista = [{"data": datetime.strptime(dia, "%Y-%m-%d").replace(hour=12), "t": t, "id": i} for dia, t, i in (evolucao.get("esforcos") or {}).get(nome, [])]
        faixa = OFICIAIS.get(nome)
        if faixa:
            for a in corridas:
                if not a.get("prova") or not (faixa[0] <= (a.get("m") or 0) <= faixa[1]):
                    continue
                tempo = a.get("e") or a.get("s")
                mesmo = next((x for x in lista if x["id"] == a["id"]), None)
                if mesmo:
                    mesmo["t"] = min(mesmo["t"], tempo)
                else:
                    lista.append({"data": _data_atividade(a), "t": tempo, "id": a["id"]})
        for x in lista:
            if x["data"] < desde or x["data"] > ate:
                continue
            v = vdot_de(d, x["t"])
            if v and v < 85 and (not melhor or v > melhor["vdot"]):
                melhor = {"vdot": v, "nome": nome, "m": d, "t": x["t"], "id": x["id"], "data": x["data"]}
    return melhor


def ritmos_do_plano(plano: dict, site: dict | None = None, evolucao: dict | None = None) -> dict | None:
    """Os ritmos (s/km) pelo VDOT de agora, mais o equivalente da meia e dos 10 km e a meta da prova."""
    site = site if site is not None else ler_json(RAIZ / "data" / "site.json", {}) or {}
    evolucao = evolucao if evolucao is not None else ler_json(RAIZ / "data" / "evolucao.json", {}) or {}
    meta = segundos_do_ritmo((plano.get("prova") or {}).get("meta_pace"))
    base = vdot_atual(evolucao, site.get("atividades") or [])
    if not base:
        return {"meta": meta} if meta else None
    v = base["vdot"]
    return {**ritmos_de_treino(v), "meia": tempo_equivalente(v, 21097.5) / 21.0975, "dez": tempo_equivalente(v, 10000) / 10, "meta": meta, "vdot": v, "base": base}


# ------------------------------------------------------------------ alvo
def faixa_do_ritmo(tipo: str, r: dict | None) -> list[float] | None:
    """[rápido, lento] em s/km: leve na faixa de Daniels; regenerativo 15 a 30 s mais lento que o leve mais
    lento; maratona, limiar, meia e 10 km 5 s para cada lado; intervalado e repetição 3 s; meta da prova."""
    if not r:
        return None

    def em(v, d):
        return [v - d, v + d] if v else None

    if tipo == "leve":
        return [r["leve"][1], r["leve"][0]] if r.get("leve") else None
    if tipo == "regenerativo":
        return [r["leve"][0] + 15, r["leve"][0] + 30] if r.get("leve") else None
    if tipo in ("maratona", "prova"):
        # o ritmo de maratona do plano é o da meta (o plano é para ela); sem meta, o M do VDOT
        return em(r.get("meta"), 5) if r.get("meta") else em(r.get("maratona"), 5)
    if tipo == "limiar":
        return em(r.get("limiar"), 5)
    if tipo == "meia":
        return em(r.get("meia"), 5)
    if tipo == "10k":
        return em(r.get("dez"), 5)
    if tipo in ("5k", "intervalado"):
        return em(r.get("intervalado"), 3)
    if tipo == "repeticao":
        return em(r.get("repeticao"), 3)
    if tipo == "meta":
        return [r["meta"], r["meta"]] if r.get("meta") else None
    return None


RITMO_DO_TIPO = {"leve": "leve", "regenerativo": "regenerativo", "longao": "leve", "maratona": "maratona", "limiar": "limiar",
                 "intervalado": "intervalado", "fartlek": "intervalado", "subidas": "subida", "prova": "meta"}
ZONAS_DO_RITMO = {"leve": (1, 2), "regenerativo": (1, 2), "maratona": (2, 3), "meta": (2, 3), "limiar": (3, 4), "meia": (3, 4),
                  "10k": (4, 4), "5k": (4, 5), "intervalado": (4, 5), "repeticao": (4, 5), "subida": (4, 5)}


def zona_do_ritmo(ritmo: str, zonas: list | None) -> dict | None:
    z = ZONAS_DO_RITMO.get(ritmo)
    lista = [x for x in (zonas or []) if x and x.get("max") != 0]
    if not z or len(lista) < 5:
        return None
    de, ate = lista[z[0] - 1], lista[z[1] - 1]
    return {"z": z, "bpm": [de.get("min") or 0, ate["max"] if ate.get("max", -1) > 0 else None]}


def _alvo_escrito(v) -> list[float] | None:
    partes = [segundos_do_ritmo(x) for x in re.split(r"\s*[-–]\s*", str(v or ""))]
    if not partes or not partes[0]:
        return None
    a = partes[0]
    b = partes[1] if len(partes) > 1 and partes[1] else a
    return [min(a, b), max(a, b)]


def alvo_do_treino(w: dict, ritmos: dict | None, zonas: list | None = None) -> dict:
    """O mesmo alvo da página: tipo, ritmo principal e faixa, partes com faixa, FC, aquecimento,
    desaquecimento (km, do detalhe) e acelerações."""
    tipo = tipo_do_treino(w)
    titulo = normal(em_portugues(w.get("titulo")))
    detalhe = normal(em_portugues(w.get("detalhe")))
    escrito = _alvo_escrito(w.get("alvo"))
    padrao = RITMO_DO_TIPO[tipo]

    def faixa(r):
        return None if r == "subida" else (escrito or faixa_do_ritmo(r, ritmos))

    partes = []
    if tipo not in ("leve", "regenerativo", "prova"):
        for p in partes_do_titulo(titulo):
            r = "maratona" if p["ritmo"] == "prova" else (p["ritmo"] or ("maratona" if tipo == "longao" else padrao))
            partes.append({**p, "ritmo": r, "faixa": faixa(r)})
    ritmo = padrao if tipo == "longao" or not partes else partes[0]["ritmo"]
    if tipo == "longao":
        principal = escrito or faixa_do_ritmo("leve", ritmos)
    else:
        principal = partes[0]["faixa"] if partes and partes[0]["faixa"] else faixa(ritmo)

    def km(padrao_re):
        m = re.search(padrao_re, detalhe)
        return float(m.group(1).replace(",", ".")) if m else 0

    acel = re.search(r"(\d+)\s+aceleracoes", f"{titulo} {detalhe}")
    seg_acel = re.search(r"aceleracoes de (\d+)\s*s", detalhe)
    return {
        "tipo": tipo,
        "ritmo": ritmo,
        "faixa": principal,
        "partes": partes,
        "fc": zona_do_ritmo(ritmo, zonas),
        "aquecimento": km(r"(?<!des)aquec(?:imento de|er)\s+(\d+(?:[.,]\d+)?)\s*km"),
        "desaquecimento": km(r"(?:desaquecimento de|soltar)\s+(\d+(?:[.,]\d+)?)\s*km"),
        "aceleracoes": {"reps": int(acel.group(1)), "s": int(seg_acel.group(1)) if seg_acel else 20} if acel else None,
        "escrito": bool(escrito),
    }


# ------------------------------------------------------------------ textos
def texto_faixa(f, unidade: bool = True) -> str:
    if not f:
        return ""
    a, b = relogio(f[0]), relogio(f[1])
    return f"{a if a == b else f'{a}–{b}'}{' /km' if unidade else ''}"


def km_texto(km) -> str:
    """9 vira "9 km"; 42.2, "42,2 km"."""
    if km is None:
        return ""
    return f"{int(km)} km" if float(km).is_integer() else f"{km:.1f}".replace(".", ",") + " km"


def tamanho(p: dict) -> str:
    if p.get("u") == "km":
        um = km_texto(p["m"] / 1000)
    elif p.get("u") == "m":
        um = f"{int(p['m'])} m"
    elif p.get("u") == "min":
        um = f"{p['s'] / 60:g} min"
    else:
        um = f"{p['s']:g} s"
    return f"{p['reps']} × {um}" if p["reps"] > 1 else um


def texto_alvo(al: dict) -> str:
    """O alvo de ritmo em uma linha, como na página: "3 × 3 km a 4:07–4:17 /km"."""
    if al["tipo"] == "subidas":
        return " + ".join(tamanho(p) for p in al["partes"]) + " forte na subida, pelo esforço"

    def parte(p, unidade):
        return f"{tamanho(p)} a {texto_faixa(p['faixa'], unidade)}" if p["faixa"] else tamanho(p)

    if al["tipo"] == "longao":
        if not al["faixa"]:
            return ""
        com = [p for p in al["partes"] if p["faixa"]]
        return texto_faixa(al["faixa"]) + (", com " + " + ".join(parte(p, False) for p in com) if com else "")
    if al["partes"]:
        if not any(p["faixa"] for p in al["partes"]):
            return ""
        return " + ".join(parte(p, i == len(al["partes"]) - 1) for i, p in enumerate(al["partes"]))
    if not al["faixa"]:
        return ""
    s = texto_faixa(al["faixa"])
    if al["tipo"] == "prova":
        s += ", o ritmo da meta"
    if al["aceleracoes"]:
        s += f" + {al['aceleracoes']['reps']} acelerações de {al['aceleracoes']['s']} s"
    return s


def texto_fc(fc: dict | None) -> str:
    if not fc:
        return ""
    z1, z2 = fc["z"]
    zonas = f"Z{z1}" if z1 == z2 else f"Z{z1}–Z{z2}"
    lo, hi = fc["bpm"]
    bpm = f"até {hi} bpm" if not lo else f"acima de {lo} bpm" if hi is None else f"{lo}–{hi} bpm"
    return f"{zonas} ({bpm})"


# ------------------------------------------------------------------ semanas
def treinos_do_plano(plano: dict):
    """Cada treino com a data de verdade: (n da semana, semana, i do treino no dia, treino, data)."""
    for n, s in enumerate(plano.get("semanas") or [], 1):
        ini = datetime.strptime(s["inicio"], "%Y-%m-%d").date()
        por_dia: dict[date, int] = {}
        for w in s.get("treinos") or []:
            quando = ini + timedelta(days=w.get("dia") or 0)
            por_dia[quando] = por_dia.get(quando, 0) + 1
            yield n, s, por_dia[quando], w, quando


def url_do_site() -> str:
    """O endereço do site, tirado do og:url do plano.html ("https://.../oceanthief-run/")."""
    try:
        m = re.search(r'property="og:url" content="([^"]+?)plano\.html"', (RAIZ / "plano.html").read_text(encoding="utf-8"))
        return m.group(1) if m else ""
    except OSError:
        return ""
