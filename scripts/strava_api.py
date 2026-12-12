"""O endereço da API do Strava, que muda em 2027.

O Strava avisou (developers.strava.com/docs/changelog, entrada de 01/06/2026) que a API sai de
https://www.strava.com/api/v3 e vai para https://api-v3.strava.com, que passa a existir em 04/01/2027.
O endereço antigo continua valendo, sem data para acabar. Por isso:
- até 03/01/2027, só o antigo;
- a partir de 04/01/2027, o novo primeiro e o antigo de reserva (se o novo não responder, o robô usa o
  antigo e avisa no registro);
- STRAVA_API no .env ou nos segredos do GitHub força um endereço só (por exemplo, para voltar ao antigo).
O login (https://www.strava.com/oauth/token) não muda de endereço.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

API_ANTIGA = "https://www.strava.com/api/v3"
API_NOVA = "https://api-v3.strava.com"
DATA_API_NOVA = date(2027, 1, 4)


def bases_da_api(env: dict | None = None, hoje: date | None = None) -> list[str]:
    """Os endereços a tentar, em ordem."""
    forcada = str((env or {}).get("STRAVA_API") or "").strip().rstrip("/")
    if forcada:
        return [forcada]
    hoje = hoje or datetime.now(timezone.utc).date()
    return [API_NOVA, API_ANTIGA] if hoje >= DATA_API_NOVA else [API_ANTIGA]
