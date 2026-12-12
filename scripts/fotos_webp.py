"""Versões WebP das fotos da abertura (config/perfil.json, "fotos"), bem mais leves que o JPG.

Para cada foto, lê a versão "grande" (ou o "arquivo", se não houver) e grava, ao lado dela,
<nome>-1000.webp, <nome>-1440.webp e <nome>-1920.webp (larguras maiores que a da foto ficam de fora).
No fim mostra o "webp" de cada foto para pôr no perfil.json; quem não tiver "webp" continua só com o JPG.

    python scripts/fotos_webp.py
"""
import json
import sys
from pathlib import Path

from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
LARGURAS = (1000, 1440, 1920)
QUALIDADE = 78


def main() -> int:
    perfil = json.loads((RAIZ / "config" / "perfil.json").read_text(encoding="utf-8"))
    fotos = [f for f in perfil.get("fotos") or [] if f.get("arquivo")]
    if not fotos:
        print("Sem fotos no perfil.json.")
        return 1
    for f in fotos:
        origem = RAIZ / (f.get("grande") or f["arquivo"])
        img = Image.open(origem).convert("RGB")
        base = Path(f["arquivo"]).with_suffix("")
        saida = {}
        for w in LARGURAS:
            if w > img.width:
                continue
            x = img if w == img.width else img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
            nome = f"{base.as_posix()}-{w}.webp"
            x.save(RAIZ / nome, "WEBP", quality=QUALIDADE, method=6)
            saida[str(w)] = nome
            print(f"{nome}: {(RAIZ / nome).stat().st_size // 1024} KB")
        print(f'  "webp": {json.dumps(saida, ensure_ascii=False)}\n')
    return 0


if __name__ == "__main__":
    sys.exit(main())
