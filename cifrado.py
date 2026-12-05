"""Cifrado compatible con la app web (WebCrypto):
PBKDF2-SHA256 → clave AES-256-GCM. Formato de archivo:
    {"v": 1, "iv": "<base64>", "ct": "<base64 de cifrado+etiqueta>"}
La sal y las iteraciones están en docs/crypto.json (públicas, como debe ser).
"""
from __future__ import annotations

import base64
import json
import os
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

ITERACIONES = 310_000


def _b64(b: bytes) -> str:
    return base64.b64encode(b).decode()


def parametros(ruta: Path) -> dict:
    """Lee docs/crypto.json o lo crea con una sal aleatoria."""
    if ruta.exists():
        return json.loads(ruta.read_text())
    p = {"salt": _b64(os.urandom(16)), "iter": ITERACIONES}
    ruta.write_text(json.dumps(p))
    return p


def derivar_clave(clave: str, p: dict) -> bytes:
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32,
                     salt=base64.b64decode(p["salt"]), iterations=p["iter"])
    return kdf.derive(clave.encode("utf-8"))


def cifrar(obj, key: bytes) -> str:
    iv = os.urandom(12)
    ct = AESGCM(key).encrypt(iv, json.dumps(obj, separators=(",", ":")).encode(), None)
    return json.dumps({"v": 1, "iv": _b64(iv), "ct": _b64(ct)})


def descifrar(texto: str, key: bytes):
    d = json.loads(texto)
    pt = AESGCM(key).decrypt(base64.b64decode(d["iv"]), base64.b64decode(d["ct"]), None)
    return json.loads(pt)
