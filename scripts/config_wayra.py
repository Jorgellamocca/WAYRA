
from pathlib import Path
import re
import sys

# ============================================================
# 1. CONFIGURACION GENERAL
# ============================================================

BASE = Path(r"F:\SMN\SORIAN")

WAYRA = Path(__file__).resolve().parents[1]

PUBLIC = WAYRA / "public"
DATA = PUBLIC / "data"
MAPS = PUBLIC / "maps"

# ============================================================
# 2. DATOS ESTATICOS
# ============================================================

SHAPE = BASE / "SHAPE" / "JSON"

SALIDA_SHAPE = MAPS / "peru"
SALIDA_TEXTURAS = MAPS / "textures"
SALIDA_MASCARAS = MAPS / "masks"

CONFIG = DATA / "config.json"

# ============================================================
# 3. VALIDAR CONDICION INICIAL
# ============================================================

def validar_ci(ci):

    ci = str(ci)

    if not re.fullmatch(r"\d{4}(0[1-9]|1[0-2])", ci):
        raise ValueError(
            f"Condicion inicial incorrecta: {ci}. "
            "Utilizar YYYYMM."
        )

    return ci


# ============================================================
# 4. RUTAS SEGUN CONDICION INICIAL
# ============================================================

def obtener_rutas(ci):

    ci = validar_ci(ci)

    origen = BASE / ci
    destino = DATA / ci

    return {

        "ci": ci,

        # Rutas de origen

        "atmosferico": origen / "atmosferico" / "JSON",

        "n12": origen / "enso" / "N12" / "JSON",

        "n34": origen / "enso" / "N34" / "JSON",

        "shape": SHAPE,

        # Rutas de destino

        "salida": destino,

        "binary": destino / "binary",

        "manifest": destino / "manifest.json",

        "enso": destino / "enso",

        "salida_n12": destino / "enso" / "N12",

        "salida_n34": destino / "enso" / "N34",

        "salida_shape": SALIDA_SHAPE,

        "config": CONFIG
    }


# ============================================================
# 5. DETECTAR CONDICIONES INICIALES DISPONIBLES
# ============================================================

def condiciones_disponibles():

    if not BASE.is_dir():
        raise FileNotFoundError(BASE)

    periodos = []

    for carpeta in BASE.iterdir():

        if not carpeta.is_dir():
            continue

        if not re.fullmatch(
            r"\d{4}(0[1-9]|1[0-2])",
            carpeta.name
        ):
            continue

        rutas = obtener_rutas(carpeta.name)

        if all(
            rutas[k].is_dir()
            for k in ["atmosferico", "n12", "n34"]
        ):
            periodos.append(carpeta.name)

    return sorted(periodos)


# ============================================================
# 6. DETECTAR ULTIMA CONDICION INICIAL
# ============================================================

def ultima_ci():

    periodos = condiciones_disponibles()

    if not periodos:
        raise RuntimeError(
            "No existen condiciones iniciales disponibles"
        )

    return periodos[-1]


# ============================================================
# 7. DIAGNOSTICO DE ARCHIVOS
# ============================================================

if __name__ == "__main__":

    CI = sys.argv[1] if len(sys.argv) > 1 else ultima_ci()

    rutas = obtener_rutas(CI)

    print("=" * 80)
    print("WAYRA 2.0 - CONFIGURACION OPERATIVA")
    print("=" * 80)

    print("PROYECTO:", WAYRA)
    print("BASE    :", BASE)
    print("CI      :", CI)

    print("\nCONDICIONES INICIALES DISPONIBLES:")

    for periodo in condiciones_disponibles():
        print("  -", periodo)

    # Verificar datos de origen

    for nombre in ["atmosferico", "n12", "n34", "shape"]:

        ruta = rutas[nombre]

        print("\n" + "-" * 80)
        print(nombre.upper())
        print(ruta)
        print("-" * 80)

        if not ruta.is_dir():

            print("ERROR: CARPETA NO ENCONTRADA")
            continue

        archivos = sorted(ruta.glob("*.json"))

        total = 0

        for archivo in archivos:

            peso = archivo.stat().st_size
            total += peso

            print(
                f"{archivo.name:50s} "
                f"{peso / 1024**2:10.3f} MiB"
            )

        print("\nTotal archivos:", len(archivos))
        print(f"Peso total: {total / 1024**2:.3f} MiB")

        if not archivos:
            print("ADVERTENCIA: NO EXISTEN ARCHIVOS JSON")

    # Mostrar rutas de destino

    print("\n" + "=" * 80)
    print("RUTAS DE DESTINO")
    print("=" * 80)

    for nombre in [
        "binary",
        "manifest",
        "salida_n12",
        "salida_n34",
        "salida_shape",
        "config"
    ]:

        print(f"{nombre:20s}: {rutas[nombre]}")

    print("=" * 80)
    print("FIN DEL DIAGNOSTICO")
    print("=" * 80)
