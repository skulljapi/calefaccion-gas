"""SOLO LECTURA. Este script únicamente consulta Netatmo: no puede encender,
apagar ni cambiar la temperatura. Usa solo dos endpoints de lectura
(homesdata y getmeasure) y se niega a funcionar si el token tiene permiso
de escritura (write_thermostat).

Recogida de datos: descarga de Netatmo los segundos de caldera encendida
en franjas de 30 minutos y los guarda cifrados en docs/datos.enc para la app.

Variables de entorno:
    NETATMO_CLIENT_ID, NETATMO_CLIENT_SECRET, NETATMO_REFRESH_TOKEN, APP_CLAVE
Opcionales:
    NETATMO_RELAY_ID, NETATMO_THERM_ID  (si no, se detectan solos)
    NUEVO_TOKEN_EN   ruta donde dejar el refresh token si Netatmo lo renueva
    DIAS_ATRAS       días que se revisan en cada ejecución (por defecto 3)
"""
from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

from cifrado import cifrar, derivar_clave, descifrar, parametros

RAIZ = Path(__file__).parent
DOCS = RAIZ / "docs"
RUTA_DATOS = DOCS / "datos.enc"
RUTA_CONFIG_APP = DOCS / "config.enc"
API = "https://api.netatmo.com"
PASO = 1800             # 30 minutos
MAX_VALORES = 1024      # límite de getmeasure por petición
TROZO = PASO * 1000     # unos 20 días por petición
# Únicos endpoints de Netatmo que se pueden llamar (ambos de solo lectura)
LECTURA = {"/api/homesdata", "/api/getmeasure"}


def consultar(ruta: str, token: str, params: dict | None = None, timeout: int = 30):
    """GET a Netatmo, limitado a los endpoints de lectura."""
    if ruta not in LECTURA:
        raise RuntimeError(f"Bloqueado: {ruta} no es un endpoint de solo lectura.")
    return requests.get(f"{API}{ruta}", params=params,
                        headers={"Authorization": f"Bearer {token}"}, timeout=timeout)


def renovar_token() -> tuple[str, str]:
    r = requests.post(f"{API}/oauth2/token", data={
        "grant_type": "refresh_token",
        "refresh_token": os.environ["NETATMO_REFRESH_TOKEN"].strip(),
        "client_id": os.environ["NETATMO_CLIENT_ID"].strip(),
        "client_secret": os.environ["NETATMO_CLIENT_SECRET"].strip(),
    }, timeout=30)
    if r.status_code != 200:
        sys.exit(f"Error al renovar el token de Netatmo ({r.status_code}): {r.text}")
    j = r.json()
    permisos = j.get("scope") or []
    if isinstance(permisos, str):
        permisos = permisos.split()
    if any(p.startswith("write") for p in permisos):
        sys.exit("El token de Netatmo tiene permisos de escritura "
                 f"({', '.join(permisos)}). Por seguridad no se usa: genera uno nuevo "
                 "marcando SOLO read_thermostat.")
    return j["access_token"], j.get("refresh_token", os.environ["NETATMO_REFRESH_TOKEN"])


def detectar_modulos(token: str) -> tuple[str, str]:
    relay, therm = os.environ.get("NETATMO_RELAY_ID"), os.environ.get("NETATMO_THERM_ID")
    if relay and therm:
        return relay, therm
    r = consultar("/api/homesdata", token)
    r.raise_for_status()
    for home in r.json()["body"]["homes"]:
        for m in home.get("modules", []):
            if m.get("type") == "NATherm1":
                print(f"Termostato encontrado: {m.get('name')} ({m['id']}) en {home.get('name')}")
                return m["bridge"], m["id"]
    sys.exit("No se ha encontrado ningún termostato NATherm1 en la cuenta.")


def leer_trozo(token: str, relay: str, therm: str, t0: int, t1: int) -> dict[int, int]:
    params = {"device_id": relay, "module_id": therm, "scale": "30min", "type": "sum_boiler_on",
              "date_begin": t0, "date_end": t1, "optimize": "false", "real_time": "true",
              "limit": MAX_VALORES}
    for intento in range(3):
        r = consultar("/api/getmeasure", token, params, timeout=60)
        if r.status_code == 200:
            break
        time.sleep(5 * (intento + 1))
    else:
        sys.exit(f"Error en getmeasure ({r.status_code}): {r.text}")
    body = r.json().get("body") or {}
    out: dict[int, int] = {}
    if isinstance(body, dict):                       # optimize=false → {"ts": [valor]}
        for ts, v in body.items():
            if v and v[0] is not None:
                out[int(ts)] = int(v[0])
    else:                                            # formato optimizado
        for bloque in body:
            for i, v in enumerate(bloque.get("value", [])):
                if v and v[0] is not None:
                    out[bloque["beg_time"] + i * bloque.get("step_time", PASO)] = int(v[0])
    return out


def cargar_serie(key: bytes) -> dict[int, int]:
    """Lee datos.enc → {ts_utc_inicio_franja: segundos_on}."""
    if not RUTA_DATOS.exists():
        return {}
    d = descifrar(RUTA_DATOS.read_text(), key)
    return {d["t0"] + i * d["paso"]: v for i, v in enumerate(d["s"]) if v is not None}


def guardar_serie(serie: dict[int, int], key: bytes) -> None:
    t0, t1 = min(serie), max(serie)
    s = [serie.get(t) for t in range(t0, t1 + PASO, PASO)]
    datos = {"t0": t0, "paso": PASO, "s": s,
             "generado": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    RUTA_DATOS.write_text(cifrar(datos, key))


def main() -> None:
    clave = os.environ.get("APP_CLAVE", "").strip()
    if len(clave) < 10:
        sys.exit("Falta el secreto APP_CLAVE o es demasiado corto (mínimo 10 caracteres).")
    DOCS.mkdir(exist_ok=True)
    key = derivar_clave(clave, parametros(DOCS / "crypto.json"))
    cfg = json.loads((RAIZ / "config.json").read_text(encoding="utf-8"))
    if not RUTA_CONFIG_APP.exists():  # la app la edita después; aquí solo se crea la primera vez
        RUTA_CONFIG_APP.write_text(cifrar(cfg, key))
        print("Creada la configuración inicial de la app (docs/config.enc).")

    token, refresh = renovar_token()
    destino = os.environ.get("NUEVO_TOKEN_EN")
    if destino and refresh != os.environ["NETATMO_REFRESH_TOKEN"].strip():
        Path(destino).write_text(refresh)
        print("Netatmo ha renovado el refresh token; se actualizará el secreto.")
    relay, therm = detectar_modulos(token)

    serie = cargar_serie(key)
    ahora = int(datetime.now(timezone.utc).timestamp())
    if serie:
        desde = ahora - int(os.environ.get("DIAS_ATRAS", 3)) * 86400
    else:
        inicio = datetime.fromisoformat(cfg["historial_desde"]).replace(tzinfo=timezone.utc)
        desde = int(inicio.timestamp())
        print(f"Primera ejecución: descargando historial desde {cfg['historial_desde']}")

    nuevos: dict[int, int] = {}
    t0 = desde
    while t0 < ahora:
        t1 = min(t0 + TROZO, ahora)
        nuevos.update(leer_trozo(token, relay, therm, t0, t1))
        t0 = t1
    for ts, v in nuevos.items():
        serie[(ts // PASO) * PASO] = min(max(v, 0), PASO)
    if not serie:
        sys.exit("Netatmo no ha devuelto datos de la caldera para ese periodo.")
    guardar_serie(serie, key)
    print(f"{len(nuevos)} franjas leídas; {len(serie)} en total; "
          f"{sum(nuevos.values()) / 3600:.1f} h encendida en lo descargado.")


if __name__ == "__main__":
    main()
