"""Manda os treinos dos próximos 14 dias do plano para o intervals.icu, que os passa ao Garmin Connect
e ao relógio (Forerunner 165), com os passos e o ritmo alvo de cada um.

    python scripts/intervals_icu.py                         sincroniza (precisa das duas variáveis abaixo)
    python scripts/intervals_icu.py --dry-run               mostra o que seria mandado, sem chamar a API
    python scripts/intervals_icu.py --dry-run --hoje 2027-05-10 --dias 7    finge outra data (para conferir)

Variáveis de ambiente (no GitHub, dois segredos): INTERVALS_API_KEY (a chave criada em intervals.icu,
Settings → Developer Settings) e INTERVALS_ATHLETE_ID (o id do atleta, como "i123456"; "0" também serve:
é "o dono da chave"). Sem elas, o script avisa e sai sem erro.

Como sincroniza: cada treino vira um evento WORKOUT com um external_id fixo ("oceanthief-plano-" + data +
posição no dia). O script lista os eventos da janela, cria os que faltam (POST .../events/bulk), atualiza
os que mudaram (PUT .../events/{id}) e apaga os que ele mesmo criou e saíram do plano (DELETE
.../events/{id}). Eventos sem esse prefixo (os que você cria à mão no intervals.icu) nunca são tocados.
O "upsert" do endpoint bulk não é usado de propósito: a documentação diz que ele só casa o external_id de
eventos criados pelo mesmo app OAuth, e aqui a chave é pessoal.

Os ritmos são os mesmos da página do plano (scripts/plano_comum.py): VDOT da melhor marca dos últimos 12
meses e a meta da prova. Todos os passos levam alvo de ritmo (nunca misturando com FC: o Garmin perde os
alvos quando um treino mistura os dois). Com "rascunho": true no plano.json o envio acontece do mesmo
jeito: quem liga isso são os segredos.

Documentação seguida (dezembro de 2026):
- API: https://intervals.icu/api/v1/docs (OpenAPI 3.0.1): autenticação HTTP Basic com usuário "API_KEY" e
  a chave como senha; listEvents (GET /api/v1/athlete/{id}/events?oldest&newest&category),
  createMultipleEvents (POST .../events/bulk), updateEvent (PUT .../events/{eventId}) e deleteEvent
  (DELETE .../events/{eventId}); campos do EventEx: category, start_date_local, type, name, description,
  external_id.
- Fórum, "API access to Intervals.icu": https://forum.intervals.icu/t/api-access-to-intervals-icu/609
  (o id "0", a chave em /settings, os limites de pedidos e o aviso de que o Cloudflare barra o
  User-Agent padrão do Python).
- Sintaxe dos treinos ("Workout builder"): https://forum.intervals.icu/t/workout-builder/1163 (passos com
  "- ", repetições numa linha "3x", seções Warmup/Cooldown, "m" é minuto e metro é "mtr", o texto antes da
  duração vira a dica do passo) e https://forum.intervals.icu/t/115846 (ritmo absoluto: "- 10m
  7:15-7:00/km Pace").
- Garmin: https://forum.intervals.icu/t/1521 ("Upload planned workouts"; só os próximos 7 dias vão para o
  Garmin) e https://forum.intervals.icu/t/130706 (sem limiar de ritmo da corrida nas configurações do
  intervals.icu, os passos chegam ao relógio sem alvo).
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
import time
from datetime import date, datetime, timedelta
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from plano_comum import RAIZ, alvo_do_treino, em_portugues, faixa_do_ritmo, hoje_local, ler_json, normal, relogio, ritmos_do_plano, treinos_do_plano

API = "https://intervals.icu/api/v1"
PREFIXO = "oceanthief-plano-"
# o Cloudflare do intervals.icu pode barrar o "Python-urllib" padrão
AGENTE = "Mozilla/5.0 (compatible; oceanthief-run-plano/1.0; +https://oceanthief.github.io/oceanthief-run/)"

# a dica de cada passo de qualidade (sem números: o texto antes da duração vira a dica do passo)
DICA = {"maratona": "Ritmo de maratona", "limiar": "Limiar", "meia": "Ritmo de meia", "10k": "Tiro", "5k": "Tiro",
        "intervalado": "Tiro", "repeticao": "Tiro", "subida": "Subida forte"}


# ------------------------------------------------------------------ texto do treino
def ritmo_icu(f) -> str:
    """[rápido, lento] em s/km vira "5:04-5:35/km Pace". Um ritmo só ganha 3 s para cada lado."""
    a, b = f
    if round(a) == round(b):
        a, b = a - 3, b + 3
    return f"{relogio(a)}-{relogio(b)}/km Pace"


def distancia_icu(km: float) -> str:
    """2 vira "2km", 2.5 vira "2.5km"; menos de 1 km vai em metros ("400mtr": "m" sozinho é minuto)."""
    if km < 1:
        return f"{round(km * 1000)}mtr"
    return f"{round(km, 1):g}km"


def tempo_icu(s: float) -> str:
    s = round(s)
    if s < 60:
        return f"{s}s"
    return f"{s // 60}m" if s % 60 == 0 else f"{s // 60}m{s % 60}s"


def passo(dica: str, duracao: str, faixa) -> str:
    return f"- {dica} {duracao} {ritmo_icu(faixa)}"


def recuperacao(p: dict) -> int:
    """O trote entre as repetições, em segundos (o plano não diz; estes são os de costume)."""
    if p.get("s"):
        return 90 if p["ritmo"] == "subida" else int(p["s"])
    m = p["m"]
    return 90 if m <= 1000 else 120 if m <= 3000 else 180


def descricao(w: dict, alvo: dict, ritmos: dict) -> str | None:
    """O treino na sintaxe do intervals.icu. Sem os ritmos do VDOT, não há o que mandar (None)."""
    leve = faixa_do_ritmo("leve", ritmos)
    if not leve:
        return None
    trote = [leve[0], leve[1] + 60]  # recuperação: do leve até 1 min mais lento, para o relógio não apitar à toa
    meio = lambda f: (f[0] + f[1]) / 2  # noqa: E731
    km = float(w.get("km") or 0)
    tipo = alvo["tipo"]
    titulo = normal(em_portugues(w.get("titulo")))
    blocos: list[list[str]] = []

    if tipo == "leve":
        acel = alvo["aceleracoes"]
        blocos.append([passo("Leve", distancia_icu(max(1, km - (1 if acel else 0))), alvo["faixa"] or leve)])
        if acel:
            blocos.append([f"{acel['reps']}x", passo("Aceleração", tempo_icu(acel["s"]), faixa_do_ritmo("repeticao", ritmos)), passo("Trote", "1m", trote)])
    elif tipo == "regenerativo":
        minutos = re.search(r"(\d+)\s*minutos?", titulo)
        blocos.append([passo("Regenerativo", f"{minutos.group(1)}m" if minutos else distancia_icu(km), alvo["faixa"])])
    elif tipo == "prova":
        if not alvo["faixa"]:
            return None
        blocos.append([passo("Prova", distancia_icu(km), alvo["faixa"])])
    elif tipo == "longao":
        com = [p for p in alvo["partes"] if p["faixa"] and p.get("m")]
        q = sum(p["m"] * p["reps"] for p in com) / 1000
        if com and km - q - 2 > 0:
            # o trecho forte vem depois do leve, com 2 km soltos no fim
            blocos.append([passo("Leve", distancia_icu(km - q - 2), alvo["faixa"])])
            blocos.append([passo(DICA.get(p["ritmo"], "Forte"), distancia_icu(p["m"] / 1000 * p["reps"]), p["faixa"]) for p in com])
            blocos.append([passo("Leve", distancia_icu(2), alvo["faixa"])])
        else:
            blocos.append([passo("Longão", distancia_icu(km), alvo["faixa"])])
    else:
        # com partes: aquecimento, as partes (com o trote entre as repetições) e desaquecimento. Sem
        # aquecimento escrito no detalhe, 2 km de cada lado, como nos outros treinos do plano.
        aq = alvo["aquecimento"] or 2
        desaq = alvo["desaquecimento"] or 2
        principal: list[list[str]] = []
        estimado = 0.0
        for p in alvo["partes"]:
            # nas subidas o ritmo não diz nada: a faixa larga (repetição até o leve) só evita apito à toa
            f = p["faixa"] or [faixa_do_ritmo("repeticao", ritmos)[0], leve[1]]
            dur = distancia_icu(p["m"] / 1000) if p.get("m") else tempo_icu(p["s"])
            estimado += p["reps"] * (p["m"] / 1000 if p.get("m") else p["s"] / meio(f))
            if p["reps"] > 1:
                if tipo == "fartlek":
                    # "10x1 min forte / 1 min leve": a parte leve vem do título
                    m = re.search(r"/\s*(\d+)\s*min", titulo)
                    rec, f_rec, dica_rec = (int(m.group(1)) * 60 if m else int(p.get("s") or 60)), leve, "Leve"
                else:
                    rec, f_rec, dica_rec = recuperacao(p), trote, "Volta trotando" if p["ritmo"] == "subida" else "Trote"
                estimado += p["reps"] * rec / meio(f_rec)
                principal.append([f"{p['reps']}x", passo(DICA.get(p["ritmo"], "Forte"), dur, f), passo(dica_rec, tempo_icu(rec), f_rec)])
            else:
                principal.append([passo(DICA.get(p["ritmo"], "Forte"), dur, f)])
        if not principal:
            principal = [[passo("Leve", distancia_icu(max(1, km - aq - desaq)), alvo["faixa"] or leve)]]
        # o desaquecimento completa a distância do plano (arredondado a 0,5 km), nunca menos que o escrito
        desaq = max(desaq, round((km - aq - estimado) * 2) / 2)
        blocos = [["Warmup", passo("Aquecimento", distancia_icu(aq), leve)], *principal, ["Cooldown", passo("Desaquecimento", distancia_icu(desaq), leve)]]

    nota = " ".join(x for x in (em_portugues(w.get("detalhe")),) if x)
    return "\n\n".join(([nota] if nota else []) + ["\n".join(b) for b in blocos])


def eventos(plano: dict, ritmos: dict, zonas, de: date, ate: date) -> list[dict]:
    """Os eventos WORKOUT dos treinos com data de `de` até `ate` (inclusive)."""
    saida = []
    for _n, _s, i, w, quando in treinos_do_plano(plano):
        if not (de <= quando <= ate):
            continue
        alvo = alvo_do_treino(w, ritmos, zonas)
        texto = descricao(w, alvo, ritmos)
        if not texto:
            continue
        saida.append({
            "category": "WORKOUT",
            "start_date_local": f"{quando:%Y-%m-%d}T00:00:00",
            "type": "Run",
            "name": em_portugues(w.get("titulo")),
            "description": texto,
            "external_id": f"{PREFIXO}{quando:%Y%m%d}-{i}",
        })
    return saida


# ------------------------------------------------------------------ API
class Intervals:
    def __init__(self, chave: str, atleta: str):
        self.atleta = atleta
        self.auth = "Basic " + base64.b64encode(f"API_KEY:{chave}".encode()).decode()

    def pedir(self, metodo: str, caminho: str, corpo=None, consulta: dict | None = None):
        url = f"{API}/athlete/{self.atleta}{caminho}" + (f"?{urlencode(consulta)}" if consulta else "")
        dados = json.dumps(corpo).encode("utf-8") if corpo is not None else None
        cabecalhos = {"Authorization": self.auth, "Accept": "application/json", "User-Agent": AGENTE}
        if dados is not None:
            cabecalhos["Content-Type"] = "application/json"
        for tentativa in range(4):
            try:
                with urlopen(Request(url, data=dados, method=metodo, headers=cabecalhos), timeout=40) as r:
                    texto = r.read().decode("utf-8")
                    return json.loads(texto) if texto.strip() else None
            except HTTPError as e:
                # 429: passou do limite de pedidos; o servidor diz quanto esperar
                if e.code == 429 and tentativa < 3:
                    time.sleep(int(e.headers.get("Retry-After") or 15))
                    continue
                raise RuntimeError(f"{metodo} {caminho}: HTTP {e.code} {e.read()[:300].decode('utf-8', 'replace')}") from None
            except URLError as e:
                if tentativa < 3:
                    time.sleep(5 * (tentativa + 1))
                    continue
                raise RuntimeError(f"{metodo} {caminho}: {e.reason}") from None
        return None


def sincronizar(api: Intervals, desejados: list[dict], de: date, ate: date) -> None:
    # sem limiar de ritmo da corrida, o intervals.icu manda os passos ao Garmin sem alvo
    try:
        run = api.pedir("GET", "/sport-settings/Run") or {}
        if not run.get("threshold_pace"):
            print("Aviso: falta o limiar de ritmo da corrida (Settings → Run → Threshold pace) no intervals.icu; sem ele, o relógio recebe os passos sem alvo.")
    except RuntimeError as e:
        print(f"Aviso: não consegui conferir o limiar de ritmo ({e}).")

    existentes = api.pedir("GET", "/events", consulta={"oldest": f"{de}", "newest": f"{ate}", "category": "WORKOUT"}) or []
    meus = {e["external_id"]: e for e in existentes if str(e.get("external_id") or "").startswith(PREFIXO)}
    por_id = {e["external_id"]: e for e in desejados}

    novos = [e for k, e in por_id.items() if k not in meus]
    mudados = [(meus[k], e) for k, e in por_id.items() if k in meus and (meus[k].get("name"), (meus[k].get("description") or "").strip(), str(meus[k].get("start_date_local"))[:10]) != (e["name"], e["description"].strip(), e["start_date_local"][:10])]
    velhos = [e for k, e in meus.items() if k not in por_id]

    if novos:
        api.pedir("POST", "/events/bulk", novos, consulta={"upsertOnUid": "false", "updatePlanApplied": "false"})
    for antigo, novo in mudados:
        api.pedir("PUT", f"/events/{antigo['id']}", novo)
    for e in velhos:
        api.pedir("DELETE", f"/events/{e['id']}")
    print(f"intervals.icu: {len(novos)} criados, {len(mudados)} atualizados, {len(velhos)} apagados, {len(desejados) - len(novos) - len(mudados)} sem mudança ({de:%d/%m} a {ate:%d/%m}).")


def main() -> int:
    ap = argparse.ArgumentParser(description="Manda os próximos treinos do plano ao intervals.icu (e de lá ao Garmin).")
    ap.add_argument("--dry-run", action="store_true", help="só mostra o que seria mandado")
    ap.add_argument("--dias", type=int, default=14, help="quantos dias à frente, contando hoje (padrão: 14)")
    ap.add_argument("--hoje", help="finge outra data de hoje (AAAA-MM-DD), para conferir")
    args = ap.parse_args()

    plano = ler_json(RAIZ / "config" / "plano.json")
    if not plano or not plano.get("semanas"):
        print("Sem plano em config/plano.json: nada a mandar.")
        return 0
    chave = os.environ.get("INTERVALS_API_KEY", "").strip()
    atleta = os.environ.get("INTERVALS_ATHLETE_ID", "").strip()
    if not args.dry_run and not (chave and atleta):
        print("INTERVALS_API_KEY e INTERVALS_ATHLETE_ID não estão configurados: os treinos não vão para o relógio.")
        return 0

    de = datetime.strptime(args.hoje, "%Y-%m-%d").date() if args.hoje else hoje_local()
    ate = de + timedelta(days=max(1, args.dias) - 1)
    site = ler_json(RAIZ / "data" / "site.json", {}) or {}
    ritmos = ritmos_do_plano(plano, site)
    if not ritmos or not ritmos.get("leve"):
        print("Sem marca para o VDOT: não há ritmo alvo para mandar.")
        return 0
    desejados = eventos(plano, ritmos, site.get("zonas_fc"), de, ate)

    if args.dry_run:
        print(f"[dry-run] {len(desejados)} treinos de {de:%d/%m/%Y} a {ate:%d/%m/%Y} (VDOT {ritmos['vdot']:.1f}). Nada foi enviado.")
        print(f"POST {API}/athlete/{atleta or '<INTERVALS_ATHLETE_ID>'}/events/bulk (só os que ainda não existem; os outros vão por PUT)")
        print(json.dumps(desejados, ensure_ascii=False, indent=1))
        for e in desejados:
            print(f"\n--- {e['start_date_local'][:10]}  {e['name']}\n{e['description']}")
        return 0

    try:
        sincronizar(Intervals(chave, atleta), desejados, de, ate)
    except RuntimeError as e:
        print(f"Erro no intervals.icu: {e}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
