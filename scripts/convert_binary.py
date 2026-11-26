import json
import re
import sys
import shutil
from pathlib import Path

import numpy as np


# ============================================================
# 1. CONFIGURACION GENERAL
# ============================================================

ROOT = Path(__file__).resolve().parent.parent

DATA = ROOT / "public" / "data"

MODELO = "mme"

DIAS_MES = 30
SEG_MES = DIAS_MES * 24 * 3600

ARCHIVOS = {
    "flx.mme.json": ("flx", "forecast"),
    "flx.anom.mme.json": ("flx", "anom"),
    "pgb.mme.json": ("pgb", "forecast"),
    "pgb.anom.mme.json": ("pgb", "anom")
}


# ============================================================
# 2. DETECTAR PERIODO OPERATIVO
# ============================================================

def detectar_periodo():

    periodos = sorted([

        p.name
        for p in DATA.iterdir()
        if p.is_dir()
        and re.fullmatch(r"\d{4}(0[1-9]|1[0-2])", p.name)

    ])

    if not periodos:
        raise RuntimeError("No existen carpetas YYYYMM")

    return periodos[-1]


PERIODO = (
    sys.argv[1]
    if len(sys.argv) > 1
    else detectar_periodo()
)

if not re.fullmatch(r"\d{4}(0[1-9]|1[0-2])", PERIODO):
    raise ValueError("Periodo incorrecto. Utilizar YYYYMM")


INPUT = DATA / PERIODO

OUTPUT = INPUT / "binary"
TEMP = INPUT / "binary_tmp"

MANIFEST = INPUT / "manifest.json"
CONFIG = DATA / "config.json"


# ============================================================
# 3. NOMBRES DE VARIABLES
# ============================================================

NOMBRES = {

    "u10": "Viento zonal a 10 m",
    "v10": "Viento meridional a 10 m",

    "ua10": "Anomalia de viento zonal a 10 m",
    "va10": "Anomalia de viento meridional a 10 m",

    "u": "Viento zonal",
    "v": "Viento meridional",

    "sst": "Temperatura superficial del mar",
    "ssta": "Anomalia de temperatura superficial del mar",

    "t": "Temperatura del aire",
    "t2m": "Temperatura a 2 m",

    "mx2t24": "Temperatura maxima",
    "mn2t24": "Temperatura minima",

    "mx2t24a": "Anomalia de temperatura maxima",
    "mn2t24a": "Anomalia de temperatura minima",

    "msl": "Presion a nivel del mar",
    "msla": "Anomalia de presion a nivel del mar",

    "tp": "Precipitacion mensual",
    "tprate": "Precipitacion mensual",
    "tpara": "Anomalia de precipitacion mensual",

    "rh": "Humedad relativa",
    "r": "Humedad relativa",

    "q": "Humedad especifica",
    "sh": "Humedad especifica"

}


# ============================================================
# 4. CONVERSION DE UNIDADES
# ============================================================

def convertir_unidades(data, variable, units, tipo):

    units = str(units).strip()
    unit = units.lower().replace(" ", "")

    anomalia = tipo == "anom"

    # TEMPERATURA

    if variable in [
        "sst", "ssta",
        "t", "t2m",
        "mx2t24", "mn2t24",
        "mx2t24a", "mn2t24a"
    ]:

        if unit in ["k", "kelvin"]:

            if not anomalia:
                data = data - 273.15

            return data, "°C"

    # PRESION

    if variable in ["msl", "msla"]:

        if unit in ["pa", "pascal", "pascals"]:

            return data / 100.0, "hPa"

    # PRECIPITACION

    if variable in ["tp", "tprate", "tpara"]:

        if unit in [
            "ms**-1",
            "ms^-1",
            "ms-1",
            "m/s"
        ]:

            return data * 1000.0 * SEG_MES, "mm/mes"

        if unit in [
            "kgm**-2s**-1",
            "kgm^-2s^-1",
            "kgm-2s-1",
            "kg/m2/s"
        ]:

            return data * SEG_MES, "mm/mes"

        if unit in ["m", "m/month", "m/mes"]:

            return data * 1000.0, "mm/mes"

        if unit in ["mm/month", "mm/mes"]:

            return data, "mm/mes"

    # HUMEDAD ESPECIFICA

    if variable in ["q", "sh"]:

        if unit in [
            "kg/kg",
            "kgkg-1",
            "kgkg**-1",
            "kgkg^-1"
        ]:

            return data * 1000.0, "g/kg"

    # HUMEDAD RELATIVA

    if variable in ["rh", "r"]:

        if unit in ["1", "fraction"]:

            return data * 100.0, "%"

        if unit in ["%", "percent"]:

            return data, "%"

    # VIENTO

    if variable in [
        "u", "v",
        "u10", "v10",
        "ua10", "va10"
    ]:

        if unit in [
            "ms**-1",
            "ms^-1",
            "ms-1",
            "m/s"
        ]:

            return data, "m/s"

    return data, units


# ============================================================
# 5. ESTADISTICAS
# ============================================================

def estadisticas(data):

    valid = data[np.isfinite(data)]

    if valid.size == 0:

        return {
            "min": None,
            "max": None,
            "mean": None,
            "p02": None,
            "p98": None,
            "valid": 0
        }

    return {

        "min": float(np.min(valid)),
        "max": float(np.max(valid)),
        "mean": float(np.mean(valid, dtype=np.float64)),
        "p02": float(np.percentile(valid, 2)),
        "p98": float(np.percentile(valid, 98)),
        "valid": int(valid.size)

    }


# ============================================================
# 6. PROCESAR ARCHIVO JSON
# ============================================================

def procesar_archivo(archivo, familia, tipo):

    print("\n" + "-" * 70)
    print("ARCHIVO:", archivo.name)

    with archivo.open("r", encoding="utf-8") as f:
        ds = json.load(f)

    coords = ds["coords"]
    variables = ds["data_vars"]

    # --------------------------------------------------------
    # COORDENADAS
    # --------------------------------------------------------

    lat = np.asarray(
        coords["lat"]["data"],
        dtype=np.float64
    )

    lon = np.asarray(
        coords["lon"]["data"],
        dtype=np.float64
    )

    meses = np.asarray(
        coords["forecastMonth"]["data"],
        dtype=int
    )

    if sorted(meses.tolist()) != list(range(1, 7)):

        raise ValueError(
            f"Se requieren los seis horizontes L01-L06: {archivo.name}"
        )

    if "lev" in coords:

        niveles = np.asarray(
            coords["lev"]["data"],
            dtype=np.float64
        )

        level_units = str(
            coords["lev"].get("attrs", {}).get("units", "")
        ).lower()

        if level_units == "pa":
            niveles = niveles / 100.0

        if len(np.unique(niveles)) != len(niveles):
            raise ValueError("Niveles duplicados")

    else:

        niveles = np.array([])

    # --------------------------------------------------------
    # LATITUD NORTE -> SUR
    # --------------------------------------------------------

    iy = np.argsort(lat)[::-1]
    lat = lat[iy]

    # --------------------------------------------------------
    # LONGITUD 0 -> 360
    # --------------------------------------------------------

    lon = lon % 360.0

    ix = np.argsort(lon)
    lon = lon[ix]

    nx = len(lon)
    ny = len(lat)

    if nx < 2 or ny < 2:
        raise ValueError("Malla insuficiente")

    if not np.all(np.diff(lon) > 0):
        raise ValueError("Longitudes duplicadas")

    if not np.all(np.diff(lat) < 0):
        raise ValueError("Latitudes duplicadas")

    if not np.allclose(np.diff(lon), np.diff(lon)[0]):
        raise ValueError("Longitud no regular")

    if not np.allclose(np.diff(lat), np.diff(lat)[0]):
        raise ValueError("Latitud no regular")

    print("MALLA:", nx, "x", ny)
    print("MESES:", meses.tolist())
    print("NIVELES:", niveles.tolist())

    datasets = []

    # --------------------------------------------------------
    # VARIABLES
    # --------------------------------------------------------

    for variable, contenido in variables.items():

        if variable not in NOMBRES:

            print("OMITIDO:", variable)
            continue

        dims = list(contenido["dims"])
        attrs = contenido.get("attrs", {})

        units_original = attrs.get("units", "")

        has_level = "lev" in dims

        expected_dims = ["forecastMonth"]

        if has_level:
            expected_dims.append("lev")

        expected_dims.extend(["lat", "lon"])

        if set(dims) != set(expected_dims):

            raise ValueError(
                f"Dimensiones incompatibles: {variable}: {dims}"
            )

        if has_level and len(niveles) == 0:

            raise ValueError(
                f"No existen niveles para {variable}"
            )

        print("\nVARIABLE:", variable)

        data = np.asarray(
            contenido["data"],
            dtype=np.float32
        )

        # Valores faltantes

        for key in ["_FillValue", "missing_value"]:

            if key in attrs:

                for fill in np.atleast_1d(attrs[key]):

                    try:
                        data[data == float(fill)] = np.nan

                    except (TypeError, ValueError):
                        pass

        data[~np.isfinite(data)] = np.nan

        # Ordenar dimensiones

        axes = [
            dims.index(d)
            for d in expected_dims
        ]

        data = np.transpose(data, axes)

        data = np.take(data, iy, axis=-2)
        data = np.take(data, ix, axis=-1)

        expected_shape = (
            (len(meses), len(niveles), ny, nx)
            if has_level
            else (len(meses), ny, nx)
        )

        if data.shape != expected_shape:

            raise ValueError(
                f"Forma incorrecta: {variable}: {data.shape}"
            )

        # Conversion de unidades

        data, units = convertir_unidades(
            data,
            variable,
            units_original,
            tipo
        )

        data[~np.isfinite(data)] = np.nan

        print("UNIDADES:", units_original, "->", units)

        # Carpeta de salida

        destino = (
            TEMP
            / MODELO
            / familia
            / tipo
            / variable
        )

        destino.mkdir(
            parents=True,
            exist_ok=True
        )

        dataset = {

            "model": MODELO,
            "family": familia,
            "type": tipo,

            "variable": variable,
            "name": NOMBRES[variable],

            "units": units,
            "originalUnits": units_original,

            "months": meses.tolist(),

            "levels": (
                niveles.tolist()
                if has_level
                else []
            ),

            "grid": {

                "nx": nx,
                "ny": ny,

                "lat": lat.tolist(),
                "lon": lon.tolist(),

                "latitudeOrder": "north-to-south",
                "longitudeOrder": "0-to-360"

            },

            "files": []

        }

        # ----------------------------------------------------
        # GENERAR BINARIOS
        # ----------------------------------------------------

        for im, mes in enumerate(meses):

            iter_levels = (
                enumerate(niveles)
                if has_level
                else [(None, None)]
            )

            for il, nivel in iter_levels:

                if has_level:

                    campo = data[im, il, :, :]

                    nombre = (
                        f"L{mes:02d}_{nivel:g}hPa.bin"
                    )

                else:

                    campo = data[im, :, :]

                    nombre = f"L{mes:02d}.bin"

                campo = np.ascontiguousarray(
                    campo,
                    dtype="<f4"
                )

                ruta = destino / nombre

                campo.tofile(ruta)

                relative_path = (
                    Path("binary")
                    / MODELO
                    / familia
                    / tipo
                    / variable
                    / nombre
                )

                dataset["files"].append({

                    "month": int(mes),

                    "level": (
                        float(nivel)
                        if nivel is not None
                        else None
                    ),

                    "path": relative_path.as_posix(),

                    "bytes": int(campo.nbytes),

                    "statistics": estadisticas(campo)

                })

        datasets.append(dataset)

        print("BINARIOS:", len(dataset["files"]))

    if not datasets:

        raise RuntimeError(
            f"No se procesaron variables: {archivo.name}"
        )

    return datasets


# ============================================================
# 7. VALIDAR BINARIOS
# ============================================================

def validar_binarios(manifest):

    total = 0

    rutas = set()

    for dataset in manifest["datasets"]:

        grid = dataset["grid"]

        expected_bytes = (
            grid["nx"] * grid["ny"] * 4
        )

        for archivo in dataset["files"]:

            relative = Path(archivo["path"])

            ruta = TEMP / Path(*relative.parts[1:])

            if ruta in rutas:
                raise ValueError(f"Archivo duplicado: {ruta}")

            rutas.add(ruta)

            if not ruta.is_file():
                raise FileNotFoundError(ruta)

            if ruta.stat().st_size != expected_bytes:

                raise ValueError(
                    f"Binario incompleto: {ruta}"
                )

            if archivo["bytes"] != expected_bytes:

                raise ValueError(
                    f"Bytes incorrectos: {ruta}"
                )

            total += 1

    if total == 0 or total != manifest["totalFiles"]:

        raise ValueError("Cantidad incorrecta de binarios")

    print("\nARCHIVOS VALIDADOS:", total)


# ============================================================
# 8. ESCRIBIR JSON
# ============================================================

def escribir_json(ruta, contenido):

    temporal = ruta.with_suffix(".tmp")

    temporal.write_text(

        json.dumps(
            contenido,
            ensure_ascii=False,
            indent=2,
            allow_nan=False
        ),

        encoding="utf-8"

    )

    temporal.replace(ruta)


# ============================================================
# 9. PROGRAMA PRINCIPAL
# ============================================================

def main():

    print("=" * 70)
    print("WAYRA 2.0 - CONVERSION OPERATIVA MME")
    print("=" * 70)

    print("PERIODO:", PERIODO)
    print("MODELO:", MODELO.upper())
    print("ENTRADA:", INPUT)
    print("SALIDA:", OUTPUT)

    # --------------------------------------------------------
    # VERIFICAR LOS CUATRO JSON MME
    # --------------------------------------------------------

    faltantes = [

        nombre

        for nombre in ARCHIVOS

        if not (INPUT / nombre).is_file()

    ]

    if faltantes:

        print("\nARCHIVOS FALTANTES:")

        for nombre in faltantes:
            print("  -", nombre)

        raise RuntimeError(
            "Periodo incompleto. No se activara."
        )

    print("\nARCHIVOS JSON DISPONIBLES: 4")

    for nombre in ARCHIVOS:
        print("  -", nombre)

    # --------------------------------------------------------
    # CARPETA TEMPORAL
    # --------------------------------------------------------

    if TEMP.exists():
        shutil.rmtree(TEMP)

    TEMP.mkdir(parents=True)

    datasets = []
    peso_json = 0

    # --------------------------------------------------------
    # PROCESAR MME
    # --------------------------------------------------------

    for i, (nombre, info) in enumerate(
        ARCHIVOS.items(), 1
    ):

        familia, tipo = info

        archivo = INPUT / nombre

        peso_json += archivo.stat().st_size

        print(f"\n[{i}/4]")

        resultado = procesar_archivo(
            archivo,
            familia,
            tipo
        )

        datasets.extend(resultado)

    # --------------------------------------------------------
    # GENERAR MANIFEST
    # --------------------------------------------------------

    total_files = sum(
        len(d["files"])
        for d in datasets
    )

    total_bytes = sum(

        f["bytes"]

        for d in datasets

        for f in d["files"]

    )

    manifest = {

        "project": "WAYRA",
        "version": "2.0",

        "period": PERIODO,

        "dtype": "float32",
        "byteOrder": "little-endian",
        "missingValue": "NaN",

        "gridOrder": "lat-lon",

        "precipitationDays": DIAS_MES,

        "models": [MODELO],

        "datasets": datasets,

        "totalFiles": total_files,
        "totalBytes": total_bytes

    }

    # --------------------------------------------------------
    # VALIDAR ANTES DE ACTIVAR
    # --------------------------------------------------------

    validar_binarios(manifest)

    manifest_temp = INPUT / "manifest_new.json"

    escribir_json(manifest_temp, manifest)

    # --------------------------------------------------------
    # SUSTITUIR BINARIOS ANTERIORES
    # --------------------------------------------------------

    backup = INPUT / "binary_backup"

    if backup.exists():

        raise RuntimeError(
            f"Existe un respaldo pendiente: {backup}"
        )

    if OUTPUT.exists():
        OUTPUT.rename(backup)

    try:

        TEMP.rename(OUTPUT)

        manifest_temp.replace(MANIFEST)

    except Exception:

        if OUTPUT.exists():
            shutil.rmtree(OUTPUT)

        if backup.exists():
            backup.rename(OUTPUT)

        raise

    if backup.exists():
        shutil.rmtree(backup)

    # --------------------------------------------------------
    # ACTIVAR PERIODO OPERATIVO
    # --------------------------------------------------------

    escribir_json(

        CONFIG,

        {"period": PERIODO}

    )

    # --------------------------------------------------------
    # RESUMEN FINAL
    # --------------------------------------------------------

    reduccion = (
        1 - total_bytes / peso_json
    ) * 100

    print("\n" + "=" * 70)
    print("WAYRA - CONVERSION FINALIZADA")
    print("=" * 70)

    print("PERIODO:", PERIODO)
    print("MODELOS:", [MODELO])
    print("DATASETS:", len(datasets))
    print("ARCHIVOS BINARIOS:", total_files)

    print(f"PESO JSON: {peso_json / 1e6:.2f} MB")
    print(f"PESO BINARIO: {total_bytes / 1e6:.2f} MB")
    print(f"REDUCCION: {reduccion:.2f} %")

    print("MANIFEST:", MANIFEST)
    print("CONFIG:", CONFIG)
    print("SALIDA:", OUTPUT)

    print("ESTADO: ACTIVADO")

    print("=" * 70)


if __name__ == "__main__":

    main()