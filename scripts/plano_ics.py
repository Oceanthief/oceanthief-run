"""Escreve o plano de treino como calendário (plano.ics), para assinar no celular.

    python scripts/plano_ics.py _site        grava _site/plano.ics (o passo do workflow)
    python scripts/plano_ics.py              grava plano.ics na pasta atual (para conferir)

Cada treino do config/plano.json vira um evento de dia inteiro, com o título e a distância no nome
("Rodagem leve · 9 km") e, na descrição, o detalhe, o ritmo alvo, a zona de FC e o foco da semana.

O ritmo alvo é calculado aqui, na hora, com a mesma conta da página do plano (scripts/plano_comum.py):
o VDOT da melhor marca dos últimos 12 meses (data/evolucao.json e data/site.json) e a meta da prova
(meta_pace). Nada fica guardado: a cada rodada do workflow o arquivo é refeito, e quem assinou recebe os
alvos novos quando o VDOT muda. Os treinos que já passaram também saem com o alvo de agora.

O formato segue a RFC 5545: linhas terminadas em CRLF, dobradas em até 75 bytes, um UID fixo por treino
(a data e a posição no dia: editar o título atualiza o mesmo evento, em vez de criar outro) e DTSTART
com VALUE=DATE (dia inteiro, sem fuso). Com "rascunho": true no plano.json, o arquivo sai do mesmo jeito
(o plano.json já é público), com "(rascunho)" no nome do calendário.
"""

from __future__ import annotations

import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from plano_comum import RAIZ, alvo_do_treino, km_texto, ler_json, relogio, ritmos_do_plano, texto_alvo, texto_fc, tipo_do_treino, treinos_do_plano, url_do_site

NOMES_TIPO = {"leve": "Leve", "regenerativo": "Regenerativo", "longao": "Longão", "maratona": "Ritmo de maratona", "limiar": "Limiar",
              "intervalado": "Intervalado", "fartlek": "Fartlek", "subidas": "Subidas", "prova": "Prova"}
NOMES_DIST = {"5K": "5 km", "10K": "10 km", "15K": "15 km", "Half-Marathon": "meia maratona", "30K": "30 km", "Marathon": "maratona"}


def texto(v) -> str:
    """Um texto do plano.json (que pode vir como {"pt": ...}) em português."""
    if isinstance(v, dict):
        return v.get("pt") or next(iter(v.values()), "")
    return str(v or "")


def escapar(s: str) -> str:
    """TEXT da RFC 5545 (3.3.11): barra, ponto e vírgula, vírgula e quebra de linha."""
    return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\r\n", "\\n").replace("\n", "\\n")


def dobrar(linha: str) -> str:
    """Linhas de até 75 bytes (3.1); as seguintes começam com um espaço. Nunca corta um caractere UTF-8 no meio."""
    saida, atual, tam = [], "", 0
    for c in linha:
        n = len(c.encode("utf-8"))
        limite = 75 if not saida else 74  # a continuação já gasta 1 byte com o espaço
        if tam + n > limite:
            saida.append(atual)
            atual, tam = "", 0
        atual += c
        tam += n
    saida.append(atual)
    return "\r\n ".join(saida)


def montar(plano: dict, site: dict, evolucao: dict, agora: datetime | None = None) -> str:
    agora = agora or datetime.now(timezone.utc)
    ritmos = ritmos_do_plano(plano, site, evolucao)
    zonas = site.get("zonas_fc")
    prova = plano.get("prova") or {}
    fases = plano.get("fases") or {}
    semanas = plano.get("semanas") or []
    url = url_do_site()
    carimbo = agora.strftime("%Y%m%dT%H%M%SZ")
    nome = f"Plano: {texto(prova.get('nome')) or 'próxima prova'}" + (" (rascunho)" if plano.get("rascunho") else "")
    base = ""
    if ritmos and ritmos.get("vdot"):
        b = ritmos["base"]
        base = f"Ritmos pelo VDOT {str(round(ritmos['vdot'], 1)).replace('.', ',')} (marca de {NOMES_DIST.get(b['nome'], b['nome'])} em {relogio(b['t']) if b['t'] < 3600 else _horas(b['t'])}, {b['data']:%d/%m/%Y}), calculados em {agora.astimezone(timezone(timedelta(hours=-3))):%d/%m/%Y}."

    linhas = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//The Oceanthief Run//Plano de treino//PT",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{escapar(nome)}",
        f"X-WR-CALDESC:{escapar('Os treinos do plano até a ' + (texto(prova.get('nome')) or 'próxima prova') + ', com o ritmo alvo de cada um.')}",
        "X-WR-TIMEZONE:America/Sao_Paulo",
        # de quanto em quanto tempo o aplicativo deve buscar de novo (nem todos obedecem)
        "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
        "X-PUBLISHED-TTL:PT6H",
    ]
    for n, s, i, w, quando in treinos_do_plano(plano):
        alvo = alvo_do_treino(w, ritmos, zonas)
        titulo = texto(w.get("titulo"))
        resumo = f"{titulo} · {km_texto(w['km'])}" if w.get("km") else titulo
        desc = [f"Semana {n} de {len(semanas)} · {texto(fases.get(s.get('fase'), s.get('fase')))} · {km_texto(s.get('km'))}"]
        desc.append(f"Tipo: {NOMES_TIPO.get(tipo_do_treino(w), '')}" + (" · treino-chave" if w.get("chave") else ""))
        if texto_alvo(alvo):
            desc.append(f"Ritmo alvo: {texto_alvo(alvo)}")
        if texto_fc(alvo["fc"]):
            desc.append(f"FC: {texto_fc(alvo['fc'])}")
        if w.get("detalhe"):
            desc += ["", texto(w["detalhe"])]
        if s.get("foco"):
            desc += ["", f"Foco da semana: {texto(s['foco'])}"]
        if base:
            desc += ["", base]
        if url:
            desc += ["", f"{url}plano.html"]
        fim = quando + timedelta(days=1)
        linhas += [
            "BEGIN:VEVENT",
            f"UID:plano-{quando:%Y%m%d}-{i}@oceanthief-run",
            f"DTSTAMP:{carimbo}",
            f"DTSTART;VALUE=DATE:{quando:%Y%m%d}",
            f"DTEND;VALUE=DATE:{fim:%Y%m%d}",
            f"SUMMARY:{escapar(resumo)}",
            f"DESCRIPTION:{escapar(chr(10).join(desc))}",
            f"CATEGORIES:{escapar(NOMES_TIPO.get(tipo_do_treino(w), 'Treino'))}",
            # dia inteiro que não ocupa a agenda (não aparece como "ocupado")
            "TRANSP:TRANSPARENT",
            *([f"URL:{url}plano.html"] if url else []),
            "END:VEVENT",
        ]
    linhas.append("END:VCALENDAR")
    return "".join(dobrar(x) + "\r\n" for x in linhas)


def _horas(seg: float) -> str:
    s = round(seg)
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}"


def main() -> int:
    pasta = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".")
    plano = ler_json(RAIZ / "config" / "plano.json")
    if not plano or not plano.get("semanas"):
        print("Sem plano em config/plano.json: plano.ics não foi gerado.")
        return 0
    site = ler_json(RAIZ / "data" / "site.json", {}) or {}
    evolucao = ler_json(RAIZ / "data" / "evolucao.json", {}) or {}
    ics = montar(plano, site, evolucao)
    pasta.mkdir(parents=True, exist_ok=True)
    # newline="" grava os CRLF como estão (sem isso, o Windows trocaria \n por \r\n de novo)
    (pasta / "plano.ics").write_text(ics, encoding="utf-8", newline="")
    eventos = ics.count("BEGIN:VEVENT")
    print(f"plano.ics: {eventos} treinos{' (rascunho)' if plano.get('rascunho') else ''}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
