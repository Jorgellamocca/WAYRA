
import json
import math
import sys
from pathlib import Path

import pandas as pd

from config_wayra import (
    obtener_rutas,
    condiciones_disponibles,
    validar_ci
)


# ============================================================
# 1. CONFIGURACION
# ============================================================

ORIGEN = Path(
    r"C:\Users\USER\Downloads\DASH\WINDY"
)

REGIONES = {
    "N12": "Niño 1+2",
    "N34": "Niño 3.4"
}


# ============================================================
# 2. CONVERTIR OBSERVACIONES
# ============================================================

def convertir_observaciones(ci, region):

    rutas = obtener_rutas(ci)

    archivo = (
        ORIGEN
        / region
        / ci
        / "obs_data.csv"
    )

    destino = rutas[region.lower()]

    salida = destino / "obs_data.json"

    print("\n" + "-" * 70)
    print("REGION:", REGIONES[region])
    print("CI:", ci)
    print("ENTRADA:", archivo)

    if not archivo.is_file():

        print("OMITIDO: No existe obs_data.csv")

        return False

    # --------------------------------------------------------
    # LEER CSV
    # --------------------------------------------------------

    df = pd.read_csv(archivo)

    df.columns = df.columns.str.strip()

    if not {"time", "Obs"}.issubset(df.columns):

        raise ValueError(
            f"Columnas incorrectas: {df.columns.tolist()}"
        )

    # --------------------------------------------------------
    # VALIDAR FECHAS Y VALORES
    # --------------------------------------------------------

    df["time"] = pd.to_datetime(
        df["time"],
        errors="coerce"
    )

    df["Obs"] = pd.to_numeric(
        df["Obs"],
        errors="coerce"
    )

    df = df.dropna(
        subset=["time", "Obs"]
    ).copy()

    df = df[
        df["Obs"].map(math.isfinite)
    ].copy()

    # Normalizar las fechas al dia 15 de cada mes

    df["time"] = (
        df["time"]
        .dt.to_period("M")
        .dt.to_timestamp()
        + pd.Timedelta(days=14)
    )

    # Promediar posibles meses duplicados

    df = (
        df.groupby("time", as_index=False)["Obs"]
        .mean()
        .sort_values("time")
    )

    # --------------------------------------------------------
    # CONSERVAR SOLO OBSERVACIONES ANTERIORES A LA CI
    # --------------------------------------------------------

    fecha_ci = pd.to_datetime(
        ci,
        format="%Y%m"
    )

    df = df[
        df["time"] < fecha_ci
    ].copy()

    if df.empty:

        raise RuntimeError(
            f"No existen observaciones validas: {archivo}"
        )

    primera_fecha = df["time"].min()
    ultima_fecha = df["time"].max()

    # --------------------------------------------------------
    # VERIFICAR LOS ULTIMOS 18 MESES
    # --------------------------------------------------------

    meses_esperados = pd.period_range(
        end=fecha_ci.to_period("M") - 1,
        periods=18,
        freq="M"
    )

    meses_disponibles = set(
        df["time"].dt.to_period("M")
    )

    faltantes = [
        str(mes)
        for mes in meses_esperados
        if mes not in meses_disponibles
    ]

    # --------------------------------------------------------
    # GENERAR JSON
    # --------------------------------------------------------

    df["time"] = df["time"].dt.strftime(
        "%Y-%m-%d"
    )

    registros = df.to_dict(
        orient="records"
    )

    destino.mkdir(
        parents=True,
        exist_ok=True
    )

    temporal = salida.with_suffix(".tmp")

    temporal.write_text(

        json.dumps(
            registros,
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":")
        ),

        encoding="utf-8"

    )

    temporal.replace(salida)

    # --------------------------------------------------------
    # RESUMEN
    # --------------------------------------------------------

    print("REGISTROS:", len(registros))

    print(
        "PRIMERA FECHA:",
        primera_fecha.strftime("%Y-%m-%d")
    )

    print(
        "ULTIMA FECHA:",
        ultima_fecha.strftime("%Y-%m-%d")
    )

    print(
        "MINIMO:",
        round(df["Obs"].min(), 3)
    )

    print(
        "MAXIMO:",
        round(df["Obs"].max(), 3)
    )

    print(
        "MESES HISTORICOS DISPONIBLES:",
        f"{18 - len(faltantes)}/18"
    )

    if faltantes:

        print("ADVERTENCIA: MESES FALTANTES")
        print(", ".join(faltantes))

    print("SALIDA:", salida)

    print(
        f"PESO: {salida.stat().st_size / 1024:.2f} KB"
    )

    print("ESTADO: CONVERTIDO")

    return True


# ============================================================
# 3. PROGRAMA PRINCIPAL
# ============================================================

def main():

    if len(sys.argv) > 1:

        periodos = [
            validar_ci(sys.argv[1])
        ]

    else:

        periodos = condiciones_disponibles()

    if not periodos:

        raise RuntimeError(
            "No existen condiciones iniciales disponibles"
        )

    print("=" * 70)
    print("WAYRA - CONVERSION DE OBSERVACIONES ENSO")
    print("=" * 70)

    print("PERIODOS:", periodos)

    total = 0
    errores = 0

    for ci in periodos:

        for region in REGIONES:

            try:

                resultado = convertir_observaciones(
                    ci,
                    region
                )

                if resultado:
                    total += 1
                else:
                    errores += 1

            except Exception as error:

                errores += 1

                print("ERROR:", error)

    print("\n" + "=" * 70)
    print("RESUMEN FINAL")
    print("=" * 70)

    print("JSON GENERADOS:", total)
    print("ERRORES U OMITIDOS:", errores)

    if errores:

        print("ESTADO: INCOMPLETO")
        sys.exit(1)

    print("ESTADO: FINALIZADO")
    print("=" * 70)


if __name__ == "__main__":

    main()
