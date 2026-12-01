"""Leva o sono, a FC de repouso e o peso da exportação do Garmin Connect para a página Saúde.

    python -I scripts/importar_garmin.py "Data Garmin"
    node scripts/cifrar_saude.mjs

A exportação (Garmin Connect > Conta > Gerenciamento de dados > Exportar dados) chega por e-mail como .zip.
Descompacte numa pasta que NÃO vá para o GitHub (ela tem o seu e-mail e todos os seus dados) e passe o
caminho dela, ou o da subpasta DI_CONNECT. O script junta os dados em data/local/saude.json (que também
não vai para o GitHub): por data, o que vem da Garmin substitui o que já havia naquele dia, e os outros
dias ficam. Suplementos e exames não são tocados.

- Sono (DI-Connect-Wellness/*sleepData.json): as horas dormidas são sono profundo + leve + REM (o tempo
  acordado na cama não conta), na data em que você acordou, com a nota do sono da Garmin.
- FC de repouso (DI-Connect-Aggregator/UDSFile_*.json): a "restingHeartRate" de cada dia.
- Peso (DI-Connect-Wellness/*userBioMetrics.json): as pesagens (balança ou registro manual). O peso do
  perfil ("USER_SETTING") não é uma pesagem: só entra o último, e só quando não há pesagem nenhuma, porque
  a Garmin guarda ali o valor de fábrica (68,04 kg = 150 lb) e as correções de digitação.
Só biblioteca padrão. Rode com -I: a pasta da exportação é dado de fora.
"""
from __future__ import annotations

import datetime
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SAUDE = RAIZ / "data" / "local" / "saude.json"


def ler(caminho: Path):
    return json.loads(caminho.read_text(encoding="utf-8"))


def achar_raiz(pasta: Path) -> Path:
    if (pasta / "DI-Connect-Wellness").is_dir():
        return pasta
    for p in pasta.rglob("DI_CONNECT"):
        if p.is_dir():
            return p
    sys.exit(f"Não achei a pasta DI_CONNECT em {pasta}.")


def sono(raiz: Path) -> list[dict]:
    noites = {}
    for arq in sorted(raiz.glob("DI-Connect-Wellness/*sleepData.json")):
        for n in ler(arq):
            data = n.get("calendarDate")
            partes = [n.get(k) for k in ("deepSleepSeconds", "lightSleepSeconds", "remSleepSeconds")]
            if not data or partes[0] is None or partes[1] is None:
                continue  # noite sem medida (o relógio não ficou no pulso)
            horas = sum(p or 0 for p in partes) / 3600
            if horas < 1:
                continue  # cochilo ou registro quebrado
            item = {"data": data, "horas": round(horas, 2)}
            nota = (n.get("sleepScores") or {}).get("overallScore")
            if isinstance(nota, (int, float)):
                item["nota"] = int(nota)
            noites[data] = item
    return [noites[d] for d in sorted(noites)]


def fc_repouso(raiz: Path) -> list[dict]:
    dias = {}
    for arq in sorted(raiz.glob("DI-Connect-Aggregator/UDSFile_*.json")):
        for u in ler(arq):
            bpm = u.get("restingHeartRate")
            if u.get("calendarDate") and isinstance(bpm, (int, float)) and 25 <= bpm <= 120:
                dias[u["calendarDate"]] = {"data": u["calendarDate"], "bpm": int(bpm)}
    return [dias[d] for d in sorted(dias)]


def peso(raiz: Path) -> list[dict]:
    pesagens, perfil = {}, []
    for arq in sorted(raiz.glob("DI-Connect-Wellness/*userBioMetrics.json")):
        for b in ler(arq):
            w = (b.get("weight") or {}).get("weight")
            data = str((b.get("metaData") or {}).get("calendarDate") or "")[:10]
            if not w or not data:
                continue
            kg = round(w / 1000 if w > 1000 else w, 1)  # a Garmin guarda em gramas
            if not 30 <= kg <= 200:
                continue
            if (b["weight"].get("sourceType") or "") == "USER_SETTING":
                perfil.append({"data": data, "kg": kg})
            else:
                pesagens[data] = {"data": data, "kg": kg}
    if pesagens:
        return [pesagens[d] for d in sorted(pesagens)]
    return [sorted(perfil, key=lambda x: x["data"])[-1]] if perfil else []


def juntar(antigos: list, novos: list) -> list:
    por_data = {x["data"]: x for x in antigos if isinstance(x, dict) and x.get("data")}
    por_data.update({x["data"]: x for x in novos})
    return [por_data[d] for d in sorted(por_data)]


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    raiz = achar_raiz(Path(sys.argv[1]).resolve())
    atual = ler(SAUDE) if SAUDE.exists() else {"suplementos": [], "exames": []}
    novos = {"sono": sono(raiz), "fc_repouso": fc_repouso(raiz), "peso": peso(raiz)}
    for chave, lista in novos.items():
        atual[chave] = juntar(atual.get(chave) or [], lista)
        periodo = f"de {lista[0]['data']} a {lista[-1]['data']}" if lista else "nada"
        print(f"{chave}: {len(lista)} da Garmin ({periodo}); {len(atual[chave])} no total")
    atual["atualizado"] = datetime.date.today().isoformat()
    SAUDE.parent.mkdir(parents=True, exist_ok=True)
    SAUDE.write_text(json.dumps(atual, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Guardado em {SAUDE}. Agora: node scripts/cifrar_saude.mjs")


if __name__ == "__main__":
    main()
