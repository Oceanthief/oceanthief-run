"""Baixa seus dados do Strava e gera os arquivos que o site lê.

    python scripts/sync_strava.py                    # sincroniza e gera o site
    python scripts/sync_strava.py --max-detalhes 900 # primeira vez: baixa mais detalhes
    python scripts/sync_strava.py --so-gerar         # só refaz os arquivos a partir do cache
    python scripts/sync_strava.py --max-series 1000  # baixa as séries (altimetria, ritmo, FC) que faltam

Precisa de STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET e STRAVA_REFRESH_TOKEN, no
arquivo .env (criado pelo strava_auth.py) ou em variáveis de ambiente (GitHub).

O que fica salvo no repositório (data/cache/) não tem coordenadas exatas:
detalhes dos treinos (parciais e melhores esforços), clima e cidades. A lista
de atividades com as rotas completas fica em data/local/, fora do git.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from bisect import bisect_left, insort
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from strava_api import bases_da_api

RAIZ = Path(__file__).resolve().parent.parent
CACHE = RAIZ / "data" / "cache"        # vai para o git
LOCAL = RAIZ / "data" / "local"        # fica só no seu PC
SERIES = CACHE / "series"               # altimetria, ritmo e FC de cada treino (vai para o git)
SAIDA = RAIZ / "data"
CONFIG = RAIZ / "config" / "perfil.json"
UA = "strava-site-pessoal/1.0"

CORRIDA = {"Run", "TrailRun", "VirtualRun"}
COM_DETALHE = CORRIDA | {"Walk", "Hike", "Ride", "GravelRide", "MountainBikeRide", "Swim"}


class LimiteDiario(Exception):
    """O Strava avisou que a cota do dia acabou."""


# ---------------------------------------------------------------- utilidades

def ler_json(caminho: Path, padrao):
    try:
        return json.loads(caminho.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return padrao


def gravar_json(caminho: Path, dados, compacto: bool = False) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    if compacto:
        texto = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    else:
        texto = json.dumps(dados, ensure_ascii=False, indent=1)
    temp = caminho.with_suffix(caminho.suffix + ".tmp")
    temp.write_text(texto, encoding="utf-8")
    temp.replace(caminho)


def ler_env() -> dict:
    dados = {}
    arquivo = RAIZ / ".env"
    if arquivo.exists():
        for linha in arquivo.read_text(encoding="utf-8").splitlines():
            linha = linha.strip()
            if linha and not linha.startswith("#") and "=" in linha:
                chave, valor = linha.split("=", 1)
                dados[chave.strip()] = valor.strip()
    for chave in ("STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "STRAVA_REFRESH_TOKEN", "STRAVA_API"):
        if os.environ.get(chave):
            dados[chave] = os.environ[chave]
    return dados


def http_json(url: str, *, dados: dict | None = None, cabecalhos: dict | None = None, timeout: int = 90):
    corpo = urllib.parse.urlencode(dados).encode() if dados else None
    req = urllib.request.Request(url, data=corpo, headers={"User-Agent": UA, **(cabecalhos or {})})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.load(resp), resp.headers


def log(msg: str) -> None:
    print(msg, flush=True)


# ------------------------------------------------------------- polyline e geo

def decodificar(polyline: str) -> list[tuple[float, float]]:
    pontos, i, lat, lng = [], 0, 0, 0
    while i < len(polyline):
        for eixo in (0, 1):
            resultado, deslocamento = 0, 0
            while True:
                b = ord(polyline[i]) - 63
                i += 1
                resultado |= (b & 0x1F) << deslocamento
                deslocamento += 5
                if b < 0x20:
                    break
            delta = ~(resultado >> 1) if resultado & 1 else resultado >> 1
            if eixo == 0:
                lat += delta
            else:
                lng += delta
        pontos.append((lat / 1e5, lng / 1e5))
    return pontos


def codificar(pontos: list[tuple[float, float]]) -> str:
    saida, ant_lat, ant_lng = [], 0, 0
    for lat, lng in pontos:
        ilat, ilng = round(lat * 1e5), round(lng * 1e5)
        for delta in (ilat - ant_lat, ilng - ant_lng):
            valor = ~(delta << 1) if delta < 0 else delta << 1
            while valor >= 0x20:
                saida.append(chr((0x20 | (valor & 0x1F)) + 63))
                valor >>= 5
            saida.append(chr(valor + 63))
        ant_lat, ant_lng = ilat, ilng
    return "".join(saida)


def distancia_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lng1, lat2, lng2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    return 6371000 * 2 * math.asin(math.sqrt(h))


def cortar_pontas(pontos: list[tuple[float, float]], metros: float, metros_fim: float | None = None) -> list[tuple[float, float]]:
    """Tira os primeiros `metros` e os últimos `metros_fim` da rota (esconde onde você mora)."""
    metros_fim = metros if metros_fim is None else metros_fim
    if (metros <= 0 and metros_fim <= 0) or len(pontos) < 3:
        return pontos

    def corte(lista, limite):
        if limite <= 0:
            return 0
        andado = 0.0
        for i in range(1, len(lista)):
            andado += distancia_m(lista[i - 1], lista[i])
            if andado >= limite:
                return i
        return len(lista)

    inicio = corte(pontos, metros)
    fim = len(pontos) - corte(pontos[::-1], metros_fim)
    return pontos[inicio:fim] if fim - inicio >= 2 else []


def zonas_de_privacidade(atividades: list[dict], perfil: dict, sal: str) -> list[tuple[float, float, float]]:
    """Círculos onde nenhuma rota aparece: em volta do lugar de onde você mais sai (quase sempre a casa)
    e dos lugares listados em privacidade.zonas_extras no perfil.json (trabalho, casa de alguém...).

    Como nas zonas de privacidade do Strava, o centro de cada círculo fica deslocado do lugar real,
    numa direção e distância sorteadas com o segredo do app: o "buraco" no mapa não aponta para o endereço.
    Devolve (lat, lng, raio em metros) de cada zona.
    """
    priv = perfil.get("privacidade") or {}
    raio = float(priv.get("zona_raio_m", 1000))
    if raio <= 0:
        return []
    passo = 0.002  # células de uns 200 m
    pontas = []
    for a in atividades:
        if a.get("polyline"):
            pts = decodificar(a["polyline"])
            if pts:
                pontas += [pts[0], pts[-1]]
    centros = []
    casa = perfil.get("casa")
    for lugar in ([casa] if casa else []) + list(priv.get("zonas_extras") or []):
        if lugar and lugar.get("lat") is not None:
            centros.append((round(float(lugar["lat"]) / passo) * passo, round(float(lugar["lng"]) / passo) * passo))
    # automáticas: os lugares de onde mais saem treinos (o 1º costuma ser a casa; parques e pistas
    # também aparecem nessa lista, por isso o padrão é só 1)
    automaticas = int(priv.get("zonas_automaticas", 1))
    minimo = max(8, len(atividades) // 100)
    for (i, j), n in Counter((round(lat / passo), round(lng / passo)) for lat, lng in pontas).most_common():
        if n < minimo or automaticas <= 0:
            break
        c = (i * passo, j * passo)
        if all(distancia_m(c, x) > raio * 1.5 for x in centros):
            centros.append(c)
            automaticas -= 1
    zonas = []
    for lat, lng in centros:
        h = hashlib.sha256(f"{sal}:zona:{lat:.4f}:{lng:.4f}".encode()).digest()
        angulo = int.from_bytes(h[:4], "big") / 2**32 * 2 * math.pi
        desloc = raio * (0.25 + 0.25 * int.from_bytes(h[4:8], "big") / 2**32)  # de 25% a 50% do raio
        zonas.append((
            lat + desloc * math.cos(angulo) / 111320,
            lng + desloc * math.sin(angulo) / (111320 * math.cos(math.radians(lat))),
            raio,
        ))
    return zonas


def tirar_zonas(pontos: list[tuple[float, float]], zonas: list[tuple[float, float, float]]) -> list[list[tuple[float, float]]]:
    """Apaga os pedaços da rota dentro das zonas; o que sobra vira trechos separados."""
    trechos, atual = [], []

    def fechar():
        if len(atual) >= 2 and sum(distancia_m(atual[i - 1], atual[i]) for i in range(1, len(atual))) >= 150:
            trechos.append(atual[:])

    for p in pontos:
        if any(distancia_m(p, (z[0], z[1])) < z[2] for z in zonas):
            fechar()
            atual = []
        else:
            atual.append(p)
    fechar()
    return trechos


def corte_da_ponta(aid: str, ponta: str, base: float, variacao: float, sal: str) -> float:
    """Metros a cortar numa ponta da rota: `base` mais um extra entre 0 e `variacao`,
    sempre o mesmo para o mesmo treino e a mesma ponta.

    Com o mesmo corte em todo treino, as pontas se amontoam nas ruas por onde você sai de casa
    e o centro delas entrega o endereço. Variando o corte, elas se espalham. O segredo do app
    entra na conta para ninguém recalcular, a partir deste código, quanto foi cortado de cada treino.
    """
    if variacao <= 0:
        return base
    h = hashlib.sha256(f"{sal}:{aid}:{ponta}".encode()).digest()
    return base + int.from_bytes(h[:4], "big") / 2**32 * variacao


def simplificar(pontos: list[tuple[float, float]], tolerancia: float) -> list[tuple[float, float]]:
    """Douglas-Peucker iterativo, tolerância em graus."""
    if len(pontos) < 3:
        return pontos
    manter = [False] * len(pontos)
    manter[0] = manter[-1] = True
    pilha = [(0, len(pontos) - 1)]
    while pilha:
        ini, fim = pilha.pop()
        (y1, x1), (y2, x2) = pontos[ini], pontos[fim]
        dx, dy = x2 - x1, y2 - y1
        norma = math.hypot(dx, dy) or 1e-12
        maior, indice = 0.0, -1
        for i in range(ini + 1, fim):
            y, x = pontos[i]
            d = abs(dy * x - dx * y + x2 * y1 - y2 * x1) / norma
            if d > maior:
                maior, indice = d, i
        if maior > tolerancia and indice > 0:
            manter[indice] = True
            pilha.append((ini, indice))
            pilha.append((indice, fim))
    return [p for p, m in zip(pontos, manter) if m]


def celula(lat: float, lng: float, passo: float = 0.05) -> str:
    return f"{round(lat / passo) * passo:.2f},{round(lng / passo) * passo:.2f}"


# ------------------------------------------------------------------- Strava

class Strava:
    def __init__(self, env: dict, esperar: bool):
        self.env = env
        self.esperar = esperar
        self.token = ""
        self.expira = 0.0
        self.chamadas = 0
        self.uso = (0, 0)
        self.limite = (100, 1000)
        self.api = None  # o endereço da API, escolhido na primeira chamada (strava_api.py)

    def _escolher_api(self) -> str:
        """O primeiro endereço que responder como a API do Strava (uma chamada a /athlete); o último da
        lista fica sem teste. Antes de 04/01/2027 a lista só tem o endereço antigo: nada muda."""
        candidatas = bases_da_api(self.env)
        for i, base in enumerate(candidatas[:-1]):
            proxima = candidatas[i + 1]
            try:
                if time.time() > self.expira - 300:
                    self.autenticar()
                _, cabecalhos = http_json(f"{base}/athlete", cabecalhos={"Authorization": f"Bearer {self.token}"}, timeout=30)
                self.chamadas += 1
                self._ler_limites(cabecalhos)
                log(f"API do Strava: {base}")
                return base
            except urllib.error.HTTPError as erro:
                if erro.code in (401, 429):
                    return base  # respondeu como a API: o get() cuida do login e da espera
                log(f"API do Strava: {base} respondeu {erro.code}; usando {proxima}")
            except (urllib.error.URLError, TimeoutError, OSError) as erro:
                log(f"API do Strava: {base} não respondeu ({erro}); usando {proxima}")
        return candidatas[-1]

    def autenticar(self) -> None:
        dados, _ = http_json(
            "https://www.strava.com/oauth/token",
            dados={
                "client_id": self.env["STRAVA_CLIENT_ID"],
                "client_secret": self.env["STRAVA_CLIENT_SECRET"],
                "grant_type": "refresh_token",
                "refresh_token": self.env["STRAVA_REFRESH_TOKEN"],
            },
        )
        self.token = dados["access_token"]
        self.expira = float(dados.get("expires_at") or time.time() + 3600)
        novo = dados.get("refresh_token")
        if novo and novo != self.env["STRAVA_REFRESH_TOKEN"]:
            log("Aviso: o Strava trocou o refresh token. Atualize STRAVA_REFRESH_TOKEN (.env e segredos do GitHub).")
            arquivo = RAIZ / ".env"
            if arquivo.exists():
                texto = arquivo.read_text(encoding="utf-8").replace(self.env["STRAVA_REFRESH_TOKEN"], novo)
                arquivo.write_text(texto, encoding="utf-8")
            self.env["STRAVA_REFRESH_TOKEN"] = novo

    def _ler_limites(self, cabecalhos) -> None:
        for prefixo in ("X-ReadRateLimit", "X-RateLimit"):
            uso, limite = cabecalhos.get(f"{prefixo}-Usage"), cabecalhos.get(f"{prefixo}-Limit")
            if uso and limite:
                self.uso = tuple(int(x) for x in uso.split(",")[:2])
                self.limite = tuple(int(x) for x in limite.split(",")[:2])
                return

    def _aguardar_janela(self) -> None:
        agora = datetime.now(timezone.utc)
        segundos = (15 - agora.minute % 15) * 60 - agora.second + 5
        if not self.esperar:
            raise LimiteDiario("limite de 15 minutos atingido")
        log(f"  limite de 15 min do Strava atingido; esperando {segundos // 60} min...")
        time.sleep(segundos)
        self.uso = (0, self.uso[1])

    def get(self, caminho: str, **params):
        if self.uso[1] >= self.limite[1] - 3:
            raise LimiteDiario("cota diária do Strava acabou")
        if self.uso[0] >= self.limite[0] - 2:
            self._aguardar_janela()
        if self.api is None:
            self.api = self._escolher_api()
        url = f"{self.api}{caminho}" + (f"?{urllib.parse.urlencode(params)}" if params else "")
        for tentativa in range(4):
            # o token do Strava vence em 6 h: renova antes, inclusive depois de esperas longas
            if time.time() > self.expira - 300:
                self.autenticar()
            try:
                dados, cabecalhos = http_json(url, cabecalhos={"Authorization": f"Bearer {self.token}"})
                self.chamadas += 1
                self._ler_limites(cabecalhos)
                return dados
            except urllib.error.HTTPError as erro:
                self._ler_limites(erro.headers)
                if erro.code == 401 and tentativa == 0:
                    self.autenticar()
                    continue
                if erro.code == 429:
                    if self.uso[1] >= self.limite[1] - 3:
                        raise LimiteDiario("cota diária do Strava acabou") from erro
                    self._aguardar_janela()
                    continue
                if erro.code == 404:
                    return None
                if erro.code >= 500 and tentativa < 3:
                    time.sleep(5 * (tentativa + 1))
                    continue
                raise
            except (urllib.error.URLError, TimeoutError):
                if tentativa == 3:
                    raise
                time.sleep(5 * (tentativa + 1))
        return None


def enxugar_resumo(a: dict) -> dict:
    campos = (
        "id", "name", "sport_type", "type", "start_date", "start_date_local", "distance", "moving_time",
        "elapsed_time", "total_elevation_gain", "average_speed", "max_speed", "average_heartrate",
        "max_heartrate", "trainer", "commute", "manual", "visibility", "private", "workout_type",
        "kudos_count", "achievement_count", "pr_count", "athlete_count", "average_cadence",
        "average_watts", "kilojoules", "gear_id", "start_latlng", "end_latlng",
        # para as figuras de compartilhar: vêm na mesma lista, sem chamada a mais
        "suffer_score", "max_watts", "weighted_average_watts", "elev_high", "elev_low", "average_temp",
    )
    saida = {c: a.get(c) for c in campos}
    saida["polyline"] = (a.get("map") or {}).get("summary_polyline") or ""
    return saida


def enxugar_detalhe(d: dict) -> dict:
    esforcos = [
        {
            "nome": e.get("name"),
            "dist": e.get("distance"),
            "t": e.get("elapsed_time"),
            "inicio": e.get("start_index"),
            "pr": e.get("pr_rank"),
        }
        for e in d.get("best_efforts") or []
    ]
    parciais = [
        {
            "m": round(s.get("distance") or 0),
            "s": s.get("moving_time"),
            "se": s.get("elapsed_time"),
            "el": round(s.get("elevation_difference") or 0, 1),
            "v": round(s.get("average_speed") or 0, 3),
            "hr": round(s["average_heartrate"]) if s.get("average_heartrate") else None,
        }
        for s in d.get("splits_metric") or []
    ]
    # as voltas do relógio: o botão de volta, a volta automática ou cada passo de um treino estruturado
    # (num intervalado, cada tiro e cada recuperação). Uma volta só é o treino inteiro: não guarda.
    voltas = [
        {
            "m": round(v.get("distance") or 0),
            "s": v.get("moving_time"),
            "se": v.get("elapsed_time"),
            "v": round(v.get("average_speed") or 0, 3),
            "hr": round(v["average_heartrate"]) if v.get("average_heartrate") else None,
            "hrx": round(v["max_heartrate"]) if v.get("max_heartrate") else None,
            "cad": round(v["average_cadence"], 1) if v.get("average_cadence") else None,
            "el": round(v.get("total_elevation_gain") or 0, 1),
        }
        for v in d.get("laps") or []
    ]
    return {
        "esforcos": esforcos,
        "parciais": parciais,
        "calorias": round(d["calories"]) if d.get("calories") else None,
        "aparelho": d.get("device_name"),
        # "voltas" existir (mesmo vazia) marca o detalhe no formato novo: os antigos são baixados de novo
        "voltas": voltas if len(voltas) > 1 else [],
        # o texto que a pessoa escreveu no Strava
        "descricao": (d.get("description") or "").strip()[:3000],
    }


def parciais_desencontradas(det: dict, a: dict) -> bool:
    """Parciais guardadas sem o tempo total ("se") e cuja soma não bate com o tempo em movimento.

    Acontece em caminhadas lentas: o Strava conta trechos andando como parados e tira esse tempo
    da parcial. Esses treinos são baixados de novo, para guardar também o tempo total."""
    p = det.get("parciais") or []
    mov = a.get("moving_time") or 0
    if len(p) < 2 or not mov or all("se" in x for x in p):
        return False
    return abs(sum(x.get("s") or 0 for x in p) - mov) > 0.03 * mov


def parciais_coerentes(parciais: list, movimento: int) -> list:
    """Usa, nas parciais, o tempo cuja soma fica mais perto do tempo em movimento do treino.

    Numa caminhada de 24:12 (15:36/km), o Strava tirou 4 minutos do 1º km e as parciais somavam 20:16.
    Com o tempo total de cada parcial, elas somam o mesmo que o treino."""
    saida = [{k: v for k, v in p.items() if k != "se"} for p in parciais]
    if not movimento or not parciais or not all(p.get("se") for p in parciais):
        return saida
    soma_mov = sum(p.get("s") or 0 for p in parciais)
    soma_total = sum(p["se"] for p in parciais)
    if abs(soma_total - movimento) < abs(soma_mov - movimento):
        for p, q in zip(parciais, saida):
            q["s"] = p["se"]
            q["v"] = round(p["m"] / p["se"], 3)
    return saida


PONTOS_SERIE = 160


SERIES_CHAVES = "time,distance,altitude,velocity_smooth,heartrate,cadence,watts"


def enxugar_serie(s: dict) -> dict:
    """Reduz as séries do Strava a uns 160 pontos: distância (m), tempo (s), altitude (m), velocidade (m/s),
    FC, cadência (passos de uma perna por minuto, como o Strava manda) e potência (W).

    Sem coordenadas: o gráfico não precisa delas e assim nada revela onde o treino foi."""
    distancia = (s.get("distance") or {}).get("data") or []
    n = len(distancia)
    if n < 10:
        return {}
    passo = max(1.0, n / PONTOS_SERIE)
    indices = sorted({min(n - 1, round(i * passo)) for i in range(int(n / passo) + 1)})

    def tirar(chave: str, casas: int):
        dados = (s.get(chave) or {}).get("data")
        if not dados or len(dados) != n:
            return None
        # a média de cada janela evita que um pico isolado vire o ponto do gráfico
        saida, ini = [], 0
        for i in indices:
            janela = [v for v in dados[ini : i + 1] if v is not None] or [dados[i]]
            saida.append(round(sum(janela) / len(janela), casas) if janela[0] is not None else None)
            ini = i + 1
        return saida

    tempo = (s.get("time") or {}).get("data") or []
    saida = {
        "d": [round(distancia[i]) for i in indices],
        "t": [tempo[i] for i in indices] if len(tempo) == n else None,
        "alt": tirar("altitude", 1),
        "v": tirar("velocity_smooth", 2),
        "hr": tirar("heartrate", 0),
        "cad": tirar("cadence", 0),
        "w": tirar("watts", 0),
    }
    # o melhor 3 km, medido na série completa (o Strava não mede essa distância; ver tres_km)
    if len(tempo) == n and all(x is not None for x in distancia) and all(x is not None for x in tempo):
        b3 = melhor_trecho(distancia, tempo, 3000)
        saida["b3"] = round(b3) if b3 else None
    # séries que o relógio não mediu (potência numa caminhada, por exemplo) não ocupam espaço
    return {k: v for k, v in saida.items() if v is not None}


def enxugar_atleta(a: dict) -> dict:
    def equipamento(lista):
        return [
            {"id": g.get("id"), "nome": g.get("name") or g.get("nickname"), "m": g.get("distance") or 0,
             "principal": bool(g.get("primary")), "aposentado": bool(g.get("retired"))}
            for g in lista or []
        ]

    return {
        "id": a.get("id"),
        "nome": a.get("firstname") or "",
        "sobrenome": a.get("lastname") or "",
        "cidade": a.get("city") or "",
        "estado": a.get("state") or "",
        "pais": a.get("country") or "",
        "foto": a.get("profile") or "",
        "desde": (a.get("created_at") or "")[:10],
        "tenis": equipamento(a.get("shoes")),
        "bikes": equipamento(a.get("bikes")),
    }


def sincronizar_strava(env: dict, max_detalhes: int, esperar: bool, max_series: int = 60, max_revisitas: int = 30) -> None:
    api = Strava(env, esperar)
    api.autenticar()

    log("Baixando perfil...")
    atleta = api.get("/athlete")
    gravar_json(CACHE / "atleta.json", enxugar_atleta(atleta))
    zonas = api.get("/athlete/zones") or {}
    gravar_json(CACHE / "zonas.json", {"fc": ((zonas.get("heart_rate") or {}).get("zones")) or []})

    log("Baixando a lista de atividades...")
    todas, pagina = [], 1
    while True:
        lote = api.get("/athlete/activities", per_page=200, page=pagina)
        if not lote:
            break
        todas.extend(enxugar_resumo(a) for a in lote)
        log(f"  {len(todas)} atividades")
        if len(lote) < 200:
            break
        pagina += 1
    gravar_json(LOCAL / "atividades.json", todas, compacto=True)

    detalhes = ler_json(CACHE / "detalhes.json", {})
    faltando = [
        a for a in sorted(todas, key=lambda x: x["start_date"], reverse=True)
        if str(a["id"]) not in detalhes and (a.get("sport_type") or a.get("type")) in COM_DETALHE and not a.get("manual")
    ]
    # corridas primeiro: são elas que têm os melhores esforços (recordes)
    faltando.sort(key=lambda a: (a.get("sport_type") or a.get("type")) not in CORRIDA)
    # por último, os que já têm detalhes mas com parciais que não fecham com o tempo do treino
    # (o detalhe antigo continua valendo até o novo chegar)
    faltando += [a for a in todas if str(a["id"]) in detalhes and parciais_desencontradas(detalhes[str(a["id"])], a)]
    # e, aos poucos, os baixados antes de o site guardar as voltas e a descrição (as corridas mais
    # recentes primeiro): uns 30 por rodada, para sobrar folga na cota diária do Strava
    revisitar = [
        a for a in sorted(todas, key=lambda x: x["start_date"], reverse=True)
        if str(a["id"]) in detalhes and "voltas" not in detalhes[str(a["id"])] and a not in faltando
        and (a.get("sport_type") or a.get("type")) in COM_DETALHE and not a.get("manual")
    ]
    revisitar.sort(key=lambda a: (a.get("sport_type") or a.get("type")) not in CORRIDA)
    faltando += revisitar[:max_revisitas]
    if faltando:
        alvo = min(len(faltando), max_detalhes)
        log(f"Baixando detalhes de {alvo} de {len(faltando)} treinos que ainda não têm...")
        feitos = 0
        try:
            for a in faltando[:alvo]:
                d = api.get(f"/activities/{a['id']}")
                if d:
                    detalhes[str(a["id"])] = enxugar_detalhe(d)
                feitos += 1
                if feitos % 25 == 0:
                    gravar_json(CACHE / "detalhes.json", detalhes, compacto=True)
                    log(f"  {feitos}/{alvo}")
        except LimiteDiario as motivo:
            log(f"  parei nos detalhes: {motivo}. O resto vem na próxima sincronização.")
        except (urllib.error.URLError, TimeoutError, OSError) as erro:
            # um erro aqui não pode impedir que o site seja montado com o que já chegou
            log(f"  parei nos detalhes por um erro ({erro}). O resto vem na próxima sincronização.")
        gravar_json(CACHE / "detalhes.json", detalhes, compacto=True)
        restantes = len(faltando) - feitos
        if restantes:
            log(f"  faltam {restantes} treinos sem detalhe (vão sendo baixados aos poucos).")
    baixar_series(api, todas, max_series)
    log(f"Strava: {api.chamadas} chamadas nesta rodada.")


def baixar_series(api: "Strava", todas: list[dict], maximo: int) -> None:
    """Altimetria, ritmo, FC, cadência e potência ao longo de cada treino, para os gráficos da página do
    treino e as figuras de compartilhar."""
    SERIES.mkdir(parents=True, exist_ok=True)
    feitas = {p.stem for p in SERIES.glob("*.json")}
    recentes = sorted(todas, key=lambda x: x["start_date"], reverse=True)
    faltando = [
        a for a in recentes
        if str(a["id"]) not in feitas and (a.get("distance") or 0) > 0 and not a.get("manual")
        and (a.get("sport_type") or a.get("type")) in COM_DETALHE
    ]
    # Depois, as séries do formato antigo (sem o tempo, a cadência e a potência) dos treinos feitos com
    # relógio, que têm esses dados: vão sendo baixadas de novo aos poucos, as mais recentes primeiro.
    # O formato novo sempre traz "t"; quem não tem cadência fica como está.
    for a in recentes:
        if str(a["id"]) in feitas and a.get("average_cadence") and (a.get("sport_type") or a.get("type")) in COM_DETALHE:
            velha = ler_json(SERIES / f"{a['id']}.json", {})
            if velha and "t" not in velha:
                faltando.append(a)
    if not faltando or maximo <= 0:
        return
    alvo = min(len(faltando), maximo)
    log(f"Baixando as séries de {alvo} de {len(faltando)} treinos...")
    feitos = 0
    try:
        for a in faltando[:alvo]:
            s = api.get(f"/activities/{a['id']}/streams", keys=SERIES_CHAVES, key_by_type="true")
            # {} também é gravado: marca que o treino não tem série e não pede de novo
            gravar_json(SERIES / f"{a['id']}.json", enxugar_serie(s) if isinstance(s, dict) else {}, compacto=True)
            feitos += 1
            if feitos % 50 == 0:
                log(f"  {feitos}/{alvo}")
    except LimiteDiario as motivo:
        log(f"  parei nas séries: {motivo}. O resto vem na próxima sincronização.")
    except (urllib.error.URLError, TimeoutError, OSError) as erro:
        log(f"  parei nas séries por um erro ({erro}). O resto vem na próxima sincronização.")
    if len(faltando) - feitos:
        log(f"  faltam {len(faltando) - feitos} treinos (série nova ou para completar com cadência e potência).")


# ---------------------------------------------------------- clima e cidades

def ponto_inicial(a: dict):
    ll = a.get("start_latlng")
    if ll and len(ll) == 2:
        return float(ll[0]), float(ll[1])
    if a.get("polyline"):
        pts = decodificar(a["polyline"])
        if pts:
            return pts[0]
    return None


def sincronizar_clima(atividades: list[dict], limite: int = 40) -> None:
    """Temperatura, chuva e vento na hora do treino (Open-Meteo, grátis)."""
    clima = ler_json(CACHE / "clima.json", {})
    hoje = date.today()
    grupos = defaultdict(list)
    for a in atividades:
        if str(a["id"]) in clima or a.get("trainer") or a.get("manual"):
            continue
        p = ponto_inicial(a)
        dia = date.fromisoformat(a["start_date_local"][:10])
        if not p or (hoje - dia).days < 7:
            continue
        grupos[celula(*p, passo=0.25)].append(a)
    if not grupos:
        return
    log(f"Buscando o clima de {sum(len(g) for g in grupos.values())} treinos ({len(grupos)} regiões)...")
    for n, (cel, lista) in enumerate(sorted(grupos.items(), key=lambda kv: -len(kv[1]))):
        if n >= limite:
            log("  o resto do clima fica para a próxima sincronização.")
            break
        lat, lng = map(float, cel.split(","))
        dias = sorted(a["start_date_local"][:10] for a in lista)
        params = {
            "latitude": lat, "longitude": lng, "start_date": dias[0], "end_date": dias[-1],
            "hourly": "temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
            "timezone": "auto",
        }
        try:
            dados, _ = http_json("https://archive-api.open-meteo.com/v1/archive?" + urllib.parse.urlencode(params), timeout=180)
        except (urllib.error.URLError, TimeoutError) as erro:
            log(f"  clima indisponível agora ({erro}); tento na próxima.")
            break
        horas = dados.get("hourly") or {}
        indice = {t: i for i, t in enumerate(horas.get("time") or [])}
        for a in lista:
            inicio = datetime.fromisoformat(a["start_date_local"][:19].replace("Z", ""))
            chaves = []
            t = inicio.replace(minute=0, second=0)
            while t <= inicio + timedelta(seconds=a.get("elapsed_time") or 0):
                chaves.append(t.strftime("%Y-%m-%dT%H:00"))
                t += timedelta(hours=1)
            idx = [indice[k] for k in chaves if k in indice]
            if not idx:
                continue

            def serie(nome):
                valores = [horas[nome][i] for i in idx if horas.get(nome) and horas[nome][i] is not None]
                return valores

            temps, chuva = serie("temperature_2m"), serie("precipitation")
            codigos = serie("weather_code")
            if not temps:
                continue
            clima[str(a["id"])] = {
                "temp": round(sum(temps) / len(temps), 1),
                "umid": round(sum(serie("relative_humidity_2m")) / max(1, len(serie("relative_humidity_2m")))),
                "chuva": round(sum(chuva), 1),
                "vento": round(max(serie("wind_speed_10m") or [0])),
                "cod": int(max(codigos)) if codigos else None,
            }
        time.sleep(0.5)
    gravar_json(CACHE / "clima.json", clima, compacto=True)


def sincronizar_lugares(atividades: list[dict], limite: int = 120) -> None:
    """Cidade e país de cada região onde você treinou (OpenStreetMap)."""
    lugares = ler_json(CACHE / "lugares.json", {})
    faltando = []
    for a in atividades:
        p = ponto_inicial(a)
        if p:
            cel = celula(*p)
            if cel not in lugares and cel not in faltando:
                faltando.append(cel)
    if not faltando:
        return
    log(f"Descobrindo {min(len(faltando), limite)} de {len(faltando)} cidades novas...")
    for cel in faltando[:limite]:
        lat, lng = cel.split(",")
        url = "https://nominatim.openstreetmap.org/reverse?" + urllib.parse.urlencode(
            {"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 10, "accept-language": "pt-BR"}
        )
        try:
            dados, _ = http_json(url, timeout=30)
        except (urllib.error.URLError, TimeoutError):
            time.sleep(2)
            continue
        end = dados.get("address") or {}
        lugares[cel] = {
            "cidade": end.get("city") or end.get("town") or end.get("village") or end.get("municipality") or end.get("county") or "",
            "estado": end.get("state") or "",
            "pais": end.get("country") or "",
            "cc": (end.get("country_code") or "").upper(),
        }
        time.sleep(1.1)  # regra de uso do OpenStreetMap: 1 pedido por segundo
    gravar_json(CACHE / "lugares.json", lugares)


# ------------------------------------------------------------ gerar o site

def tipo(a: dict) -> str:
    return a.get("sport_type") or a.get("type") or "Workout"


# ------------------------------------------------------------ recordes pessoais

# as distâncias em que o site comemora um recorde pessoal (as em milhas só aparecem para quem usa milhas)
DIST_RECORDE = ("1K", "3K", "1 mile", "5K", "10K", "15K", "10 mile", "20K", "Half-Marathon", "30K", "Marathon", "50K")
# na meia e na maratona, o tempo da prova conta quando o GPS mediu um pouco menos e o Strava não
# registrou o trecho (como na tabela de recordes do site): (mínimo, máximo, distância oficial)
PROVAS_OFICIAIS = {"Half-Marathon": (20800, 21400, 21097), "Marathon": (41700, 42800, 42195)}
# o teste de 3 km avisado no título: "Teste de 3 km", "teste 3k", "Teste 3.000 m", "3 km test", "prueba de 3 km"
_TRES = r"(?<![\d.,])(?:3\s*km?|3[.,]?000\s*m)\b"
TESTE_3K = re.compile(rf"\b(?:teste|test|prueba)\b\D{{0,15}}{_TRES}|{_TRES}\D{{0,15}}\b(?:teste|test|prueba)\b")


# as distâncias de uma corrida inserida à mão, gravadas como o Strava grava os trechos (o 3 km só com
# "teste" no título: o site não tem 3 km antes de 2026, e uma rodagem leve de 3 km viraria recorde)
DIST_MANUAL = {"1K": 1000, "1 mile": 1609, "5K": 5000, "10K": 10000, "15K": 15000, "10 mile": 16090,
               "20K": 20000, "Half-Marathon": 21097, "30K": 30000, "Marathon": 42195, "50K": 50000}


def marcas_manuais(a: dict) -> list[tuple[str, int, int]]:
    """As marcas de uma corrida inserida à mão: sem relógio, só o tempo total, que vale na distância em que
    ela foi lançada (5 km, 10 km, meia...), de 0,5% a menos até 3% a mais; na meia e na maratona, a mesma
    faixa das provas (21 km lançados valem como meia)."""
    m, t = a.get("distance") or 0, a.get("elapsed_time") or a.get("moving_time") or 0
    if not t:
        return []
    saida = []
    for nome, dist in DIST_MANUAL.items():
        minimo, maximo = PROVAS_OFICIAIS[nome][:2] if nome in PROVAS_OFICIAIS else (dist * 0.995, dist * 1.03)
        if minimo <= m <= maximo:
            saida.append((nome, dist, round(t)))
    return saida


def eh_teste_3k(a: dict) -> bool:
    """O título diz que o treino foi um teste de 3 km (sem acento e sem maiúsculas na comparação)."""
    nome = unicodedata.normalize("NFKD", a.get("name") or "").encode("ascii", "ignore").decode().lower()
    return bool(TESTE_3K.search(nome))


def melhor_trecho(d: list, t: list, alvo: float):
    """O menor tempo para correr `alvo` metros seguidos, pela distância e pelo tempo acumulados ponto a
    ponto (a chegada é interpolada entre dois pontos). None se o treino não chega a essa distância."""
    melhor, j, n = None, 0, len(d)
    for i in range(n):
        fim = d[i] + alvo
        while j < n and d[j] < fim:
            j += 1
        if j >= n:
            break
        d0, d1, t0, t1 = d[j - 1], d[j], t[j - 1], t[j]
        chegada = t0 + (t1 - t0) * (fim - d0) / (d1 - d0) if d1 > d0 else t1
        x = chegada - t[i]
        if x > 0 and (melhor is None or x < melhor):
            melhor = x
    return melhor


def tres_km(a: dict, det: dict):
    """O melhor 3 km de uma corrida, em segundos (com as paradas, como os trechos do Strava).

    O Strava não mede 3 km: o site mede pela série do treino (a completa, quando foi baixada depois desta
    mudança, ou a enxuta, que tem o tempo ponto a ponto nas corridas com relógio) e confere com os trechos
    que o Strava mediu no mesmo treino. Mais rápido que 3 vezes o melhor 1 km é salto de GPS e não conta;
    treino sem nenhum trecho do Strava (o Strava desconfiou do GPS) também não. Uma corrida inteira de
    uns 3 km sem paradas longas vale pelo tempo total. Com "teste de 3 km" no título, a corrida de uns
    3 km vale pelo tempo total mesmo com paradas ou inserida à mão (o teste na esteira); sem o título,
    atividade inserida à mão não conta."""
    teste = eh_teste_3k(a)
    if a.get("manual") and not teste:
        return None
    candidatos = []
    strava = {e["nome"]: e["t"] for e in det.get("esforcos") or [] if e.get("t")}
    if strava:
        s = ler_json(SERIES / f"{a['id']}.json", {})
        x = s.get("b3") or (melhor_trecho(s["d"], s["t"], 3000) if s.get("t") and s.get("d") else None)
        if x and not ("1K" in strava and x < 3 * strava["1K"] - 3):
            # o melhor 3 km nunca é mais lento que o mesmo ritmo das 2 milhas do Strava
            if "2 mile" in strava:
                x = min(x, strava["2 mile"] * 3000 / 3218.7)
            candidatos.append(x)
    # o teste de 3 km: a corrida inteira, quando o título avisa ou quando quase não parou
    # (sem o título, uma corrida de 3 km com paradas é um treino com paradas, não um teste)
    total, mov, m = a.get("elapsed_time") or 0, a.get("moving_time") or 0, a.get("distance") or 0
    if teste and 2900 <= m <= 3200 and total:
        candidatos.append(total)
    elif 2950 <= m <= 3150 and total and mov and total <= mov * 1.1 + 30:
        candidatos.append(total)
    return round(min(candidatos)) if candidatos else None


def marcas_pessoais(atividades: list[dict], detalhes: dict, nao_sao_provas: set) -> tuple[dict, dict, dict]:
    """Os recordes pessoais na linha do tempo, só com as corridas do site (as privadas ficam de fora), na
    ordem em que foram feitas. A corrida inserida à mão vale pelo tempo total (`marcas_manuais`).

    Devolve as marcas que não vêm do Strava ({id: [{nome, dist, t}]}: o 3 km e as das corridas inseridas à
    mão), a posição de cada trecho entre todos os feitos até aquele treino ({(id, nome): 1, 2 ou 3}, o
    "2º melhor" da página do treino) e os recordes batidos em cada treino
    ({id: [{nome, dist, t, antes: [t, data, id] ou None, oficial?, teste?, manual?}]}).
    "teste" marca o 3 km que é o tempo inteiro de um teste avisado no título; "manual", o tempo total de
    uma corrida inserida à mão (numa prova, fica "oficial")."""
    extras, marcas = defaultdict(list), []
    for a in atividades:
        if tipo(a) not in CORRIDA:
            continue
        aid = str(a["id"])
        det = detalhes.get(aid) or {}
        quando = ((a.get("start_date_local") or "")[:19], a["id"])
        prova = a.get("workout_type") == 1 and aid not in nao_sao_provas
        nomes = set()
        if a.get("manual"):
            for nome, dist, t in marcas_manuais(a):
                extras[aid].append({"nome": nome, "dist": dist, "t": t})
                marcas.append((quando, aid, nome, dist, t, "oficial" if prova else "manual"))
        for e in det.get("esforcos") or []:
            if e.get("t"):
                marcas.append((quando, aid, e["nome"], round(e.get("dist") or 0), e["t"], False))
                nomes.add(e["nome"])
        x = tres_km(a, det)
        if x:
            extras[aid].append({"nome": "3K", "dist": 3000, "t": x})
            teste = eh_teste_3k(a) and x == round(a.get("elapsed_time") or 0)
            marcas.append((quando, aid, "3K", 3000, x, "teste" if teste else False))
        if prova and a.get("elapsed_time") and not a.get("manual"):
            m = a.get("distance") or 0
            for nome, (minimo, maximo, oficial) in PROVAS_OFICIAIS.items():
                if minimo <= m <= maximo and nome not in nomes:
                    marcas.append((quando, aid, nome, oficial, a["elapsed_time"], "oficial"))
    marcas.sort(key=lambda x: x[0])
    feitos = defaultdict(list)  # os tempos já feitos em cada distância, em ordem
    melhor = {}  # o recorde de cada distância até ali: (tempo, data, id)
    posicao, recordes = {}, defaultdict(list)
    for quando, aid, nome, dist, t, origem in marcas:
        pos = bisect_left(feitos[nome], t) + 1
        if pos <= 3:
            posicao[(aid, nome)] = pos
        ant = melhor.get(nome)
        if ant is None or t < ant[0]:
            if nome in DIST_RECORDE:
                r = {"nome": nome, "dist": dist, "t": t, "antes": list(ant) if ant else None}
                if origem:
                    r[origem] = 1
                recordes[aid].append(r)
            melhor[nome] = (t, quando[0][:10], int(aid))
        insort(feitos[nome], t)
    for lista in recordes.values():
        lista.sort(key=lambda r: r["dist"])
    return dict(extras), posicao, dict(recordes)


# ------------------------------------------------------------ leitura do treino

def tempos_da_serie(s: dict) -> list:
    """O tempo de cada ponto da série: o real, se veio, ou a conta pela velocidade (séries antigas)."""
    d = s.get("d") or []
    if len(s.get("t") or []) == len(d):
        return s["t"]
    v, saida = s.get("v") or [], [0.0]
    for i in range(1, len(d)):
        media = ((v[i] if i < len(v) and v[i] else 0) + (v[i - 1] if i - 1 < len(v) and v[i - 1] else 0)) / 2
        saida.append(saida[-1] + ((d[i] - d[i - 1]) / media if media > 0.3 else 0))
    return saida


def desacoplamento(s: dict) -> float | None:
    """Quanto a relação ritmo/FC piora da primeira para a segunda metade (em %), como em analise.js: os
    10% iniciais ficam de fora (aquecimento), e os trechos parados também. Só treinos de 20 minutos ou mais."""
    d, hr = s.get("d") or [], s.get("hr") or []
    if not d or len(hr) != len(d) or not any(hr):
        return None
    tt = tempos_da_serie(s)
    total = tt[-1] if tt else 0
    if total < 20 * 60:
        return None
    ini = total * 0.1
    meio = ini + (total - ini) / 2
    m = [[0.0, 0.0, 0.0], [0.0, 0.0, 0.0]]  # distância, tempo, batimentos × tempo
    for i in range(1, len(d)):
        dt, dd = tt[i] - tt[i - 1], d[i] - d[i - 1]
        if not hr[i] or dt <= 0 or dd / dt < 0.8:
            continue
        quando = (tt[i] + tt[i - 1]) / 2
        if quando < ini:
            continue
        x = m[0 if quando < meio else 1]
        x[0] += dd
        x[1] += dt
        x[2] += hr[i] * dt
    if m[0][1] < 300 or m[1][1] < 300:
        return None
    # eficiência = velocidade ÷ FC = distância ÷ (batimentos × tempo)
    ef1, ef2 = m[0][0] / m[0][2], m[1][0] / m[1][2]
    return round((ef1 - ef2) / ef1 * 100, 1)


def tempo_nas_zonas(s: dict, zonas: list[dict]) -> list | None:
    """Segundos em cada zona de FC, pela série do treino (as zonas do Strava: a última não tem teto)."""
    zonas = [z for z in zonas or [] if z.get("max") != 0]
    hr, d = s.get("hr") or [], s.get("d") or []
    if len(zonas) < 3 or len(hr) != len(d) or not any(hr):
        return None
    t = tempos_da_serie(s)
    z = [0.0] * len(zonas)
    for i in range(1, len(d)):
        dt = t[i] - t[i - 1]
        if not hr[i] or dt <= 0 or dt > 180:
            continue
        k = next((j for j, x in enumerate(zonas) if x["max"] < 0 or hr[i] < x["max"]), len(zonas) - 1)
        z[k] += dt
    return [round(x) for x in z] if any(z) else None


NOMES_DE_INTERVALADO = re.compile(r"\b\d+\s*x\s*\d|\btiros?\b|interval|fartlek|\brepeti|\bseries\b|repeats")


def eh_intervalado(voltas: list) -> bool:
    """Voltas que alternam rápido e devagar: três ou mais blocos de voltas pelo menos 12% mais rápidas que
    a mediana, separados por voltas mais lentas. Num treino contínuo com volta automática a cada km, as
    voltas têm quase o mesmo ritmo e não passam nesta conta."""
    vs = [v["v"] for v in voltas if (v.get("m") or 0) >= 100 and v.get("v")]
    if len(vs) < 5:
        return False
    mediana = sorted(vs)[len(vs) // 2]
    blocos, antes = 0, False
    for v in vs:
        rapida = v >= mediana * 1.12
        if rapida and not antes:
            blocos += 1
        antes = rapida
    return blocos >= 3


def tipo_de_treino(a: dict, prova: bool, voltas: list, zonas: list | None) -> str | None:
    """O tipo da corrida, para a análise da página do treino, os filtros e o plano: prova, intervalado,
    longão, limiar ou leve. Pela marcação do Strava (prova, longão), pelas voltas do relógio, pelo título,
    pela distância e pelo tempo nas zonas de FC."""
    if tipo(a) not in CORRIDA:
        return None
    if prova:
        return "prova"
    nome = unicodedata.normalize("NFKD", a.get("name") or "").encode("ascii", "ignore").decode().lower()
    m, s = a.get("distance") or 0, a.get("moving_time") or 0
    if eh_intervalado(voltas) or NOMES_DE_INTERVALADO.search(nome):
        return "intervalado"
    if a.get("workout_type") == 2 or m >= 18000 or s >= 95 * 60:
        return "longao"
    # a marcação "treino" do Strava (workout_type 3) aparece em muita corrida comum: só o tempo nas zonas
    # de FC decide o limiar
    if zonas and s >= 15 * 60 and sum(zonas[2:]) >= 0.4 * sum(zonas):
        return "limiar"
    return "leve"


def montar_evolucao(atividades: list[dict], por_distancia: dict, zonas_fc: list[dict]) -> dict:
    """Os dados da página Evolução.

    esforcos: para cada distância, o melhor trecho de cada corrida ([data, segundos, id]), em ordem de data.
    meses: o resumo de cada mês de corrida. A frequência cardíaca e a cadência são médias ponderadas
    pelo tempo; "mpb" é a distância por batimento (metros andados a cada batida do coração), que sobe
    quando o mesmo esforço rende mais. "leve_m"/"leve_s" somam as corridas com a FC média na zona 2.
    """
    esforcos = {}
    for (nome, _dist), lista in por_distancia.items():
        esforcos.setdefault(nome, []).extend([e["d"], e["t"], e["id"]] for e in lista)
    for nome in esforcos:
        esforcos[nome].sort()

    z2 = zonas_fc[1] if len(zonas_fc) > 1 else None
    meses: dict[str, dict] = {}
    for a in atividades:
        m, s = a.get("distance") or 0, a.get("moving_time") or 0
        if tipo(a) not in CORRIDA or m < 500 or s < 60:
            continue
        g = meses.setdefault(a["start_date_local"][:7], {"n": 0, "m": 0.0, "s": 0, "hr_s": 0, "hr_x": 0.0, "batidas": 0.0, "m_hr": 0.0, "cad_s": 0, "cad_x": 0.0, "leve_m": 0.0, "leve_s": 0})
        g["n"] += 1
        g["m"] += m
        g["s"] += s
        fc = a.get("average_heartrate")
        if fc:
            g["hr_s"] += s
            g["hr_x"] += fc * s
            g["batidas"] += fc * s / 60
            g["m_hr"] += m
            if z2 and z2["min"] <= fc < (z2["max"] if z2["max"] > 0 else 999):
                g["leve_m"] += m
                g["leve_s"] += s
        cad = a.get("average_cadence")
        if cad:
            g["cad_s"] += s
            g["cad_x"] += cad * 2 * s  # o Strava manda os passos de uma perna só
    lista = []
    for mes, g in sorted(meses.items()):
        lista.append({
            "mes": mes,
            "n": g["n"],
            "m": round(g["m"]),
            "s": g["s"],
            "hr": round(g["hr_x"] / g["hr_s"]) if g["hr_s"] else None,
            "mpb": round(g["m_hr"] / g["batidas"], 3) if g["batidas"] else None,
            "cad": round(g["cad_x"] / g["cad_s"]) if g["cad_s"] else None,
            "leve_m": round(g["leve_m"]),
            "leve_s": g["leve_s"],
        })
    return {"esforcos": esforcos, "meses": lista}


def pontos_ao_longo(trechos: list[list[tuple[float, float]]], fracoes: list[float]) -> list:
    """Os pontos que ficam a cada fração (0 a 1, em ordem crescente) do comprimento total dos trechos.

    Sem trechos, devolve None para cada fração."""
    segmentos = []
    for tr in trechos:
        for a, b in zip(tr, tr[1:]):
            d = distancia_m(a, b)
            if d > 0:
                segmentos.append((a, b, d))
    total = sum(s[2] for s in segmentos)
    if not segmentos or total <= 0:
        return [None] * len(fracoes)
    saida, i, andado = [], 0, 0.0
    for f in fracoes:
        alvo = min(max(f, 0.0), 1.0) * total
        while i < len(segmentos) - 1 and andado + segmentos[i][2] < alvo:
            andado += segmentos[i][2]
            i += 1
        a, b, d = segmentos[i]
        t = min(1.0, max(0.0, (alvo - andado) / d))
        saida.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return saida


RAIO_DO_MAPA_KM = 25  # pontos mais longe que isso do centro dos treinos contam como "em outra cidade"
METROS_POR_GRAU_LAT = 110540
METROS_POR_GRAU_LNG = 111320  # vezes o cosseno da latitude


def ritmo_no_km(parciais: list[dict], km_na_corrida: float, media: float) -> int:
    """Segundos por km da parcial em que cai esse ponto da corrida (km_na_corrida a partir da largada).

    Sem parciais, ou numa sobra curta no fim (menos de 300 m, que dá ritmo torto), vale a média do treino."""
    i = max(0, math.ceil(km_na_corrida - 1e-9) - 1)
    if i < len(parciais):
        p = parciais[i]
        if (p.get("m") or 0) >= 300 and p.get("s"):
            return round(p["s"] / (p["m"] / 1000))
    return round(media)


def montar_pontos(atividades: list[dict], trechos_por_id: dict, parciais_por_id: dict) -> dict:
    """Os dados da animação "cada quilômetro, um ponto".

    Cada ano tem um ponto por quilômetro inteiro corrido: o ponto k é da corrida em que a soma do
    ano passou de k km, e fica no lugar da rota publicada que corresponde a essa parte da corrida.
    Assim os pontos do ano somam exatamente os km inteiros, e nenhum cai onde a rota é escondida.

    pontos: [i, x, y] no mapa, em metros a partir do canto de cima à esquerda; [i] sem mapa
    (esteira, lançada à mão, sem GPS); [i, -1] em outra cidade. i aponta para "ids".
    ritmo: os segundos por km de cada ponto, na mesma ordem (a parcial daquele km, ou a média do treino).
    """
    corridas = [a for a in atividades if tipo(a) in CORRIDA and (a.get("distance") or 0) > 0]
    por_ano = defaultdict(list)
    for a in corridas:
        por_ano[a["start_date_local"][:4]].append(a)

    brutos = {}
    for ano, lista in por_ano.items():
        lista.sort(key=lambda a: a["start_date"])
        ids, pontos, ritmos, acumulado = [], [], [], 0.0
        for a in lista:
            km = a["distance"] / 1000
            inicio, fim = acumulado, acumulado + km
            acumulado = fim
            ks = range(math.floor(inicio) + 1, math.floor(fim) + 1)
            if not ks:
                continue
            i = len(ids)
            ids.append(a["id"])
            lugares = pontos_ao_longo(trechos_por_id.get(str(a["id"])) or [], [(k - inicio) / km for k in ks])
            pontos.extend((i, p) for p in lugares)
            parciais = parciais_por_id.get(str(a["id"])) or []
            media = (a.get("moving_time") or a.get("elapsed_time") or 0) / km
            ritmos.extend(ritmo_no_km(parciais, k - inicio, media) for k in ks)
        brutos[ano] = (ids, pontos, ritmos)

    # o mapa: em volta do centro (mediana) de todos os pontos com lugar, de todos os anos
    com_lugar = [p for _, (_, pts, _) in brutos.items() for _, p in pts if p]
    mapa = None
    perto = lambda p: False  # noqa: E731
    if com_lugar:
        lats, lngs = sorted(p[0] for p in com_lugar), sorted(p[1] for p in com_lugar)
        centro = (lats[len(lats) // 2], lngs[len(lngs) // 2])
        perto = lambda p: distancia_m(centro, p) <= RAIO_DO_MAPA_KM * 1000  # noqa: E731
        dentro = [p for p in com_lugar if perto(p)]
        folga = 0.004  # ~400 m em volta
        lat1, lat2 = min(p[0] for p in dentro) - folga, max(p[0] for p in dentro) + folga
        lng1, lng2 = min(p[1] for p in dentro) - folga, max(p[1] for p in dentro) + folga
        cos_lat = math.cos(math.radians((lat1 + lat2) / 2))
        mapa = {
            "lat_topo": round(lat2, 5),
            "lng_esq": round(lng1, 5),
            "cos_lat": round(cos_lat, 6),
            "w": round((lng2 - lng1) * cos_lat * METROS_POR_GRAU_LNG),
            "h": round((lat2 - lat1) * METROS_POR_GRAU_LAT),
        }

    def xy(p):
        return [
            round((p[1] - mapa["lng_esq"]) * mapa["cos_lat"] * METROS_POR_GRAU_LNG),
            round((mapa["lat_topo"] - p[0]) * METROS_POR_GRAU_LAT),
        ]

    anos = {}
    for ano, (ids, pontos, ritmos) in sorted(brutos.items()):
        anos[ano] = {
            "ids": ids,
            "pontos": [[i] if not p else [i, *xy(p)] if perto(p) else [i, -1] for i, p in pontos],
            "ritmo": ritmos,
        }
    return {"mapa": mapa, "anos": anos}


def gerar_site() -> None:
    perfil = ler_json(CONFIG, {})
    priv = perfil.get("privacidade") or {}
    corte = float(priv.get("cortar_inicio_fim_m", 400))
    variacao = float(priv.get("cortar_variacao_m", 200))
    sal = ler_env().get("STRAVA_CLIENT_SECRET", "")
    so_publicas = bool(priv.get("ocultar_somente_seguidores", False))
    nao_sao_provas = {str(x) for x in perfil.get("nao_sao_provas") or []}

    atividades = ler_json(LOCAL / "atividades.json", [])
    if not atividades:
        log("Não há atividades no cache. Rode sem --so-gerar primeiro.")
        sys.exit(1)
    atividades = [
        a for a in atividades
        if not a.get("private") and a.get("visibility") != "only_me"
        and not (so_publicas and a.get("visibility") == "followers_only")
    ]
    atividades.sort(key=lambda a: a["start_date"])

    atleta = ler_json(CACHE / "atleta.json", {})
    zonas = ler_json(CACHE / "zonas.json", {"fc": []})
    detalhes = ler_json(CACHE / "detalhes.json", {})
    clima = ler_json(CACHE / "clima.json", {})
    lugares_cache = ler_json(CACHE / "lugares.json", {})

    # casa = região com mais inícios de treino (ou a do perfil.json)
    inicios = [ponto_inicial(a) for a in atividades]
    contagem = Counter(celula(*p, passo=0.02) for p in inicios if p)
    casa = perfil.get("casa")
    if casa and casa.get("lat") is not None:
        casa_pt = (float(casa["lat"]), float(casa["lng"]))
    elif contagem:
        casa_pt = tuple(map(float, contagem.most_common(1)[0][0].split(",")))
    else:
        casa_pt = None

    zonas_priv = zonas_de_privacidade(atividades, perfil, sal)
    log(f"Zonas de privacidade: {len(zonas_priv)}.")

    extras, posicao, recordes_treino = marcas_pessoais(atividades, detalhes, nao_sao_provas)
    log(
        f"Recordes pessoais: {sum(len(x) for x in recordes_treino.values())} em {len(recordes_treino)} treinos; "
        f"3 km medido em {sum(e['nome'] == '3K' for x in extras.values() for e in x)} corridas; "
        f"{sum(e['nome'] != '3K' for x in extras.values() for e in x)} marcas de corridas inseridas à mão."
    )

    lugares, indice_lugar = [], {}
    compactas, rotas = [], []
    trechos_corrida = {}  # rotas publicadas das corridas, para os pontos de cada km
    parciais_corrida = {}  # e as parciais, para o ritmo de cada um desses km
    pasta_ativ = SAIDA / "atividades"
    pasta_ativ.mkdir(parents=True, exist_ok=True)
    ids_validos = set()

    for a, inicio in zip(atividades, inicios):
        aid = str(a["id"])
        ids_validos.add(aid)
        # rota publicada: sem as pontas e sem o que passa dentro das zonas de privacidade, quando o
        # perfil.json pede (hoje o corte é 0 e não há zonas: a rota sai inteira, como veio do Strava)
        pts = (
            cortar_pontas(
                decodificar(a["polyline"]),
                corte_da_ponta(aid, "inicio", corte, variacao, sal),
                corte_da_ponta(aid, "fim", corte, variacao, sal),
            )
            if a.get("polyline")
            else []
        )
        trechos = tirar_zonas(pts, zonas_priv) if zonas_priv else ([pts] if len(pts) >= 2 else [])
        cortada = bool(trechos) and (corte > 0 or sum(len(tr) for tr in trechos) < len(pts))
        ponto_mapa = trechos[0][0] if trechos else (round(inicio[0], 2), round(inicio[1], 2)) if inicio else None

        lugar_idx = None
        if inicio:
            info = lugares_cache.get(celula(*inicio))
            if info and info.get("cidade"):
                chave = (info["cidade"], info["pais"])
                if chave not in indice_lugar:
                    indice_lugar[chave] = len(lugares)
                    lat_c, lng_c = map(float, celula(*inicio).split(","))  # centro da região, não o ponto exato
                    lugares.append({**info, "lat": lat_c, "lng": lng_c})
                lugar_idx = indice_lugar[chave]

        det = detalhes.get(aid) or {}
        cl = clima.get(aid)
        c = {
            "id": a["id"],
            "n": a.get("name") or "",
            "t": tipo(a),
            "d": (a.get("start_date_local") or "")[:16],
            "m": round(a.get("distance") or 0),
            "s": a.get("moving_time") or 0,
            "e": a.get("elapsed_time") or 0,
            "el": round(a.get("total_elevation_gain") or 0),
        }
        if a.get("average_heartrate"):
            c["hr"] = round(a["average_heartrate"])
            c["hrx"] = round(a.get("max_heartrate") or 0)
        if a.get("suffer_score"):
            # esforço relativo: a figura "Esforço" compara o treino com os dos últimos 90 dias
            c["re"] = round(a["suffer_score"])
        if a.get("trainer") or tipo(a).startswith("Virtual"):
            c["in"] = 1
        # inserida à mão no Strava (sem GPS nem relógio): desafios como o Final Hundred não contam
        if a.get("manual"):
            c["ma"] = 1
        # 1 = prova de corrida, 11 = prova de pedal; perfil.json pode desmarcar
        if a.get("workout_type") in (1, 11) and aid not in nao_sao_provas:
            c["prova"] = 1
        if a.get("kudos_count"):
            c["k"] = a["kudos_count"]
        if a.get("pr_count"):
            c["pr"] = a["pr_count"]
        if (a.get("athlete_count") or 1) > 1:
            c["pessoas"] = a["athlete_count"]
        if a.get("gear_id"):
            c["g"] = a["gear_id"]
        if lugar_idx is not None:
            c["l"] = lugar_idx
        if ponto_mapa:
            c["ll"] = [round(ponto_mapa[0], 3), round(ponto_mapa[1], 3)]
            if casa_pt:
                c["casa"] = round(distancia_m(casa_pt, ponto_mapa) / 1000)
        if cl:
            c["cl"] = [cl["temp"], cl.get("cod"), cl.get("chuva", 0)]
        if det.get("aparelho"):
            c["ap"] = det["aparelho"]
        serie = ler_json(SERIES / f"{aid}.json", {}) or None
        if tipo(a) in CORRIDA:
            # o tempo em cada zona de FC (para o 80/20 e a distribuição de intensidade da Evolução)
            z = tempo_nas_zonas(serie or {}, zonas.get("fc") or [])
            if z:
                c["z"] = z
            c["tp"] = tipo_de_treino(a, bool(c.get("prova")), det.get("voltas") or [], z)
            # o desacoplamento das corridas de 40 minutos ou mais (o gráfico dos longões na Evolução)
            if serie and c["tp"] != "intervalado" and (a.get("moving_time") or 0) >= 40 * 60:
                dc = desacoplamento(serie)
                if dc is not None:
                    c["dc"] = dc
        compactas.append(c)

        # vários trechos vão no mesmo texto, separados por espaço (que não existe no formato polyline)
        if trechos:
            rotas.append([a["id"], " ".join(codificar(simplificar(tr, 0.00015)) for tr in trechos)])
            if tipo(a) in CORRIDA:
                trechos_corrida[aid] = trechos

        arquivo = {
            **c,
            "v": round(a.get("average_speed") or 0, 3),
            "vx": round(a.get("max_speed") or 0, 2),
            "cad": round(a["average_cadence"], 1) if a.get("average_cadence") else None,
            "w": round(a["average_watts"]) if a.get("average_watts") else None,
            "cal": det.get("calorias"),
            # para as figuras de compartilhar (vêm na lista do Strava; ficam de fora quando não existem)
            "re": round(a["suffer_score"]) if a.get("suffer_score") else None,  # esforço relativo
            "wx": a.get("max_watts"),
            "wp": a.get("weighted_average_watts"),
            "kj": round(a["kilojoules"]) if a.get("kilojoules") else None,
            "altx": round(a["elev_high"]) if a.get("elev_high") is not None else None,
            "altn": round(a["elev_low"]) if a.get("elev_low") is not None else None,
            "temp": a.get("average_temp"),
            "rota": " ".join(codificar(tr) for tr in trechos),
            # parte da rota ficou escondida pela privacidade do perfil.json (a página do treino avisa)
            "cortada": 1 if cortada else None,
            # tinha GPS, mas a rota toda ficou dentro do que é escondido
            "oculta": 1 if a.get("polyline") and not trechos and (corte > 0 or zonas_priv) else None,
            "parciais": parciais_coerentes(det.get("parciais") or [], a.get("moving_time")),
            # a posição ("pr": 1 é recorde) é a do site, contada só com as corridas dele
            "esforcos": sorted(
                [{"nome": e["nome"], "dist": e["dist"], "t": e["t"], "pr": posicao.get((aid, e["nome"]))} for e in det.get("esforcos") or []]
                + [{**e, "pr": posicao.get((aid, e["nome"]))} for e in extras.get(aid, [])],
                key=lambda e: e["dist"] or 0,
            ),
            "recordes": recordes_treino.get(aid),
            "serie": serie,
            # as voltas do relógio e o texto escrito no Strava (os treinos baixados antes de o site
            # guardar isso vão ganhando os dois aos poucos)
            "voltas": det.get("voltas") or None,
            "desc": det.get("descricao") or None,
            "clima": cl,
            "lugar": lugares[lugar_idx] if lugar_idx is not None else None,
        }
        for chave in ("re", "wx", "wp", "kj", "altx", "altn", "temp", "cortada", "recordes", "voltas", "desc"):
            if arquivo.get(chave) is None:
                arquivo.pop(chave, None)
        gravar_json(pasta_ativ / f"{aid}.json", arquivo, compacto=True)
        if tipo(a) in CORRIDA:
            parciais_corrida[aid] = arquivo["parciais"]

    for velho in pasta_ativ.glob("*.json"):
        if velho.stem not in ids_validos:
            velho.unlink()

    # recordes: melhores esforços de todas as corridas detalhadas
    por_distancia = defaultdict(list)
    for a in atividades:
        if tipo(a) not in CORRIDA:
            continue
        aid = str(a["id"])
        # mais as marcas que não vêm do Strava: o 3 km e as das corridas inseridas à mão
        for e in ((detalhes.get(aid) or {}).get("esforcos") or []) + extras.get(aid, []):
            if e.get("t"):
                por_distancia[(e["nome"], round(e["dist"] or 0))].append(
                    {"t": e["t"], "id": a["id"], "d": a["start_date_local"][:10], "n": a.get("name") or ""}
                )
    recordes = []
    for (nome, dist), lista in sorted(por_distancia.items(), key=lambda kv: kv[0][1]):
        lista.sort(key=lambda x: x["t"])
        por_ano = {}
        for e in lista:
            por_ano.setdefault(e["d"][:4], e["t"])
        recordes.append({"nome": nome, "dist": dist, "top": lista[:5], "por_ano": dict(sorted(por_ano.items()))})

    evolucao = montar_evolucao(atividades, por_distancia, zonas.get("fc") or [])

    uso_equip = Counter()
    for a in atividades:
        if a.get("gear_id"):
            uso_equip[a["gear_id"]] += 1
    equipamento = []
    for g in (atleta.get("tenis") or []):
        equipamento.append({**g, "tipo": "tenis", "usos": uso_equip.get(g["id"], 0)})
    for g in (atleta.get("bikes") or []):
        equipamento.append({**g, "tipo": "bike", "usos": uso_equip.get(g["id"], 0)})

    site = {
        "gerado_em": datetime.now(timezone.utc).isoformat(timespec="minutes"),
        "atleta": {k: v for k, v in atleta.items() if k not in ("tenis", "bikes")},
        "zonas_fc": zonas.get("fc") or [],
        "casa": lugares[Counter(c["l"] for c in compactas if "l" in c).most_common(1)[0][0]] if any("l" in c for c in compactas) else None,
        "detalhados": sum(1 for a in atividades if str(a["id"]) in detalhes),
        "atividades": compactas,
        "lugares": lugares,
        "recordes": recordes,
        "equipamento": equipamento,
    }
    gravar_json(SAIDA / "site.json", site, compacto=True)
    gravar_json(SAIDA / "rotas.json", rotas, compacto=True)
    gravar_json(SAIDA / "evolucao.json", evolucao, compacto=True)
    gravar_json(SAIDA / "pontos.json", montar_pontos(atividades, trechos_corrida, parciais_corrida), compacto=True)
    log(f"Site gerado: {len(compactas)} atividades, {len(rotas)} rotas, {len(lugares)} cidades, {len(recordes)} distâncias com recorde.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--max-detalhes", type=int, default=80, help="quantos treinos detalhar nesta rodada")
    parser.add_argument("--max-series", type=int, default=60, help="quantas séries (altimetria, ritmo, FC) baixar nesta rodada")
    parser.add_argument("--max-revisitas", type=int, default=30, help="quantos detalhes antigos (sem as voltas) baixar de novo nesta rodada")
    parser.add_argument("--so-gerar", action="store_true", help="não fala com o Strava; só refaz os arquivos")
    parser.add_argument("--sem-esperar", action="store_true", help="não espera a janela de 15 min do Strava")
    args = parser.parse_args()

    if not args.so_gerar:
        env = ler_env()
        faltam = [c for c in ("STRAVA_CLIENT_ID", "STRAVA_CLIENT_SECRET", "STRAVA_REFRESH_TOKEN") if not env.get(c)]
        if faltam:
            log(f"Faltam {', '.join(faltam)}. Rode antes: python scripts/strava_auth.py")
            return 1
        if (LOCAL / "DEMO").exists():
            log("Apagando os dados de demonstração antes de baixar os seus...")
            for pasta in (CACHE, LOCAL, SAIDA / "atividades"):
                for arquivo in pasta.glob("*"):
                    if arquivo.is_file():
                        arquivo.unlink()
            for arquivo in ("site.json", "rotas.json"):
                (SAIDA / arquivo).unlink(missing_ok=True)
        esperar = not args.sem_esperar and not os.environ.get("CI")
        sincronizar_strava(env, args.max_detalhes, esperar, args.max_series, args.max_revisitas)
        atividades = ler_json(LOCAL / "atividades.json", [])
        sincronizar_lugares(atividades)
        sincronizar_clima(atividades)
    gerar_site()
    return 0


if __name__ == "__main__":
    sys.exit(main())
