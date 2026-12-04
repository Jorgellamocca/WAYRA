
# ============================================================
# WAYRA 2.0 - SENAMHI
# ARCHIVO: prepare_enso.py
# PREPARACION OPERATIVA DE DATOS ENSO
# ============================================================

import json
import math
import shutil
import sys

from datetime import datetime

from config_wayra import (
    obtener_rutas,
    ultima_ci,
    validar_ci
)


# ============================================================
# 1. CONFIGURACION
# ============================================================

REGIONES = {
    "N12": "Niño 1+2",
    "N34": "Niño 3.4"
}

MESES_HISTORICOS = 18

ORDEN_MODELOS = [
    "BOM",
    "ECMWF",
    "CMCC",
    "UKMO",
    "DWD",
    "JMA",
    "METEO_FRANCE",
    "NCEP",
    "ECCC",
    "GEM5",
    "CanESM5",
    "NCAR_CESM1",
    "NCAR_CCSM4",
    "CFSv2",
    "JAPAN",
    "APCC_SCOPS",
    "KMA_GLOSEA6GC3.2",
    "MGO_MGOAM2.4",
    "PNU-RDA_CGCMv2.0",
    "NASA_GEOS5v2"
]

COLORES_MODELOS = {
    "BOM": "#480080",
    "ECMWF": "#000080",
    "CMCC": "#0000FF",
    "UKMO": "#2389DA",
    "DWD": "#69A9E5",
    "JMA": "#91BDE5",
    "METEO_FRANCE": "#C4DFF2",
    "NCEP": "#E5EFF5",
    "ECCC": "#D0D0D0",
    "GEM5": "#A00000",
    "CanESM5": "#FF0000",
    "NCAR_CESM1": "#FF4242",
    "NCAR_CCSM4": "#FFB6C1",
    "CFSv2": "#90EE90",
    "JAPAN": "#008000",
    "APCC_SCOPS": "#FFD700",
    "KMA_GLOSEA6GC3.2": "#FF9900",
    "MGO_MGOAM2.4": "#A0522D",
    "PNU-RDA_CGCMv2.0": "#8B4513",
    "NASA_GEOS5v2": "#008B8B"
}

COLORES_ADICIONALES = [
    "#9467BD",
    "#17BECF",
    "#BCBD22",
    "#E377C2",
    "#7F7F7F",
    "#FF7F0E"
]


# ============================================================
# 2. UMBRALES ENSO
# ============================================================

UMBRALES = {

    "N12": [
        -3.5,
        -1.3,
        -1.1,
        -0.7,
         0.5,
         1.3,
         2.1,
         3.5,
         5.5
    ],

    "N34": [
        -3.0,
        -1.5,
        -1.0,
        -0.5,
         0.5,
         1.0,
         1.5,
         2.0,
         5.5
    ]

}

COLORES_FONDO = [
    "#999BC8",
    "#A6A7E9",
    "#CDD1E4",
    "#E2E5E9",
    "#F0E5CE",
    "#EDD3B7",
    "#EDB9AB",
    "#DF949E"
]


# ============================================================
# 3. CONFIGURACION DE GRAFICOS
# ============================================================

CONFIG_GRAFICOS = {

    "historicalFraction": 0.20,

    "forecastFraction": 0.80,

    "monthlyOccupation": 0.94,

    "relativeBoxWidth": 0.85,

    "whiskerIQR": 1.5,

    "showOutliers": True,

    "observedColor": "#000000",

    "multimodelColor": "#000000",

    "multimodelMethod": "equal_model_weight"

}


# ============================================================
# 4. LEER JSON
# ============================================================

def leer_json(archivo):

    with archivo.open(
        "r",
        encoding="utf-8-sig"
    ) as f:

        datos = json.load(f)

    if not isinstance(datos, list):

        raise ValueError(
            f"El JSON no contiene una lista: {archivo}"
        )

    if not datos:

        raise ValueError(
            f"JSON vacio: {archivo}"
        )

    if not all(
        isinstance(fila, dict)
        for fila in datos
    ):

        raise ValueError(
            f"Registros incorrectos: {archivo}"
        )

    return datos


# ============================================================
# 5. VALIDAR VALORES NUMERICOS
# ============================================================

def valor_valido(valor):

    return (
        isinstance(valor, (int, float))
        and not isinstance(valor, bool)
        and math.isfinite(valor)
    )


# ============================================================
# 6. NORMALIZAR FECHAS
# ============================================================

def normalizar_fecha(valor):

    if not isinstance(valor, str):

        raise ValueError(
            f"Fecha no valida: {valor}"
        )

    valor = valor.strip()

    formatos = [
        "%Y-%m-%d",
        "%Y/%m/%d",
        "%Y-%m",
        "%Y%m",
        "%Y-%m-%d %H:%M:%S"
    ]

    for formato in formatos:

        try:

            fecha = datetime.strptime(
                valor,
                formato
            )

            return fecha.replace(
                day=15
            ).strftime("%Y-%m-%d")

        except ValueError:

            continue

    # Intentar formato ISO

    try:

        fecha = datetime.fromisoformat(
            valor.replace("Z", "+00:00")
        )

        return fecha.replace(
            day=15
        ).strftime("%Y-%m-%d")

    except ValueError:

        raise ValueError(
            f"Formato de fecha no reconocido: {valor}"
        )


# ============================================================
# 7. DETECTAR COLUMNA TEMPORAL
# ============================================================

def detectar_columna_fecha(datos, archivo):

    posibles_columnas = [
        "Unnamed: 0",
        "time",
        "date",
        "Date",
        "Time",
        "fecha",
        "Fecha",
        "datetime",
        "index"
    ]

    # --------------------------------------------------------
    # Buscar nombres conocidos
    # --------------------------------------------------------

    for columna in posibles_columnas:

        if not all(
            columna in fila
            for fila in datos
        ):

            continue

        try:

            for fila in datos:

                normalizar_fecha(
                    fila[columna]
                )

            return columna

        except (ValueError, TypeError):

            continue

    # --------------------------------------------------------
    # Buscar automaticamente otras columnas temporales
    # --------------------------------------------------------

    candidatas = []

    for columna in datos[0]:

        try:

            for fila in datos:

                normalizar_fecha(
                    fila[columna]
                )

            candidatas.append(columna)

        except (
            ValueError,
            TypeError,
            KeyError
        ):

            continue

    if len(candidatas) == 1:

        return candidatas[0]

    if len(candidatas) > 1:

        raise ValueError(
            f"Multiples columnas temporales posibles: "
            f"{archivo} | {candidatas}"
        )

    raise ValueError(
        f"No se encontro columna temporal: {archivo}"
    )


# ============================================================
# 8. ORDENAR MODELOS
# ============================================================

def ordenar_modelos(modelos):

    modelos = set(modelos)

    conocidos = [
        modelo
        for modelo in ORDEN_MODELOS
        if modelo in modelos
    ]

    adicionales = sorted(
        modelos - set(conocidos)
    )

    return conocidos + adicionales


# ============================================================
# 9. GENERAR SECUENCIA MENSUAL
# ============================================================

def secuencia_mensual(inicio, fin):

    fecha = datetime.strptime(
        inicio,
        "%Y-%m-%d"
    ).replace(day=15)

    ultima = datetime.strptime(
        fin,
        "%Y-%m-%d"
    ).replace(day=15)

    fechas = []

    while fecha <= ultima:

        fechas.append(
            fecha.strftime("%Y-%m-%d")
        )

        if fecha.month == 12:

            fecha = fecha.replace(
                year=fecha.year + 1,
                month=1
            )

        else:

            fecha = fecha.replace(
                month=fecha.month + 1
            )

    return fechas


# ============================================================
# 10. GENERAR FECHAS HISTORICAS
# ============================================================

def fechas_historicas(ci):

    fecha = datetime.strptime(
        ci,
        "%Y%m"
    ).replace(day=15)

    fechas = []

    for _ in range(MESES_HISTORICOS):

        if fecha.month == 1:

            fecha = fecha.replace(
                year=fecha.year - 1,
                month=12
            )

        else:

            fecha = fecha.replace(
                month=fecha.month - 1
            )

        fechas.append(
            fecha.strftime("%Y-%m-%d")
        )

    return sorted(fechas)


# ============================================================
# 11. VALIDAR OBSERVACIONES
# ============================================================

def validar_observaciones(archivo, ci):

    datos = leer_json(archivo)

    fecha_ci = datetime.strptime(
        ci,
        "%Y%m"
    ).strftime("%Y-%m-%d")

    fechas = set()

    valores = []

    for fila in datos:

        if (
            "time" not in fila
            or "Obs" not in fila
        ):

            raise ValueError(
                f"Columnas incorrectas: {archivo}"
            )

        fecha = normalizar_fecha(
            fila["time"]
        )

        if (
            fecha < fecha_ci
            and valor_valido(fila["Obs"])
        ):

            fechas.add(fecha)

            valores.append(
                fila["Obs"]
            )

    if not fechas:

        raise ValueError(
            f"Sin observaciones validas: {archivo}"
        )

    fechas = sorted(fechas)

    esperadas = fechas_historicas(ci)

    faltantes = [
        fecha
        for fecha in esperadas
        if fecha not in fechas
    ]

    if faltantes:

        print(
            "ADVERTENCIA: Observaciones faltantes:",
            ", ".join(faltantes)
        )

    return {

        "file": archivo.name,

        "dateColumn": "time",

        "valueColumn": "Obs",

        "records": len(fechas),

        "firstDate": fechas[0],

        "lastDate": fechas[-1],

        "historicalMonthsAvailable": (
            MESES_HISTORICOS - len(faltantes)
        ),

        "missingHistoricalDates": faltantes,

        "min": round(min(valores), 4),

        "max": round(max(valores), 4)

    }


# ============================================================
# 12. VALIDAR MODELOS DE PRONOSTICO
# ============================================================

def validar_modelo(archivo, ci):

    datos = leer_json(archivo)

    modelo = archivo.stem[
        len("member_"): -len(f"_{ci}")
    ]

    if not modelo:

        raise ValueError(
            f"Nombre de modelo incorrecto: {archivo}"
        )

    fecha_ci = datetime.strptime(
        ci,
        "%Y%m"
    ).strftime("%Y-%m-%d")

    # --------------------------------------------------------
    # Detectar columna temporal
    #
    # ECMWF y otros: Unnamed: 0
    # JAPAN: time
    # Otros: deteccion automatica
    # --------------------------------------------------------

    columna_fecha = detectar_columna_fecha(
        datos,
        archivo
    )

    columnas = set()

    fechas = set()

    valores = []

    miembros_por_fecha = {}

    # --------------------------------------------------------
    # Validar registros
    # --------------------------------------------------------

    for fila in datos:

        fecha = normalizar_fecha(
            fila[columna_fecha]
        )

        if fecha < fecha_ci:

            continue

        miembros_validos = {

            clave: valor

            for clave, valor in fila.items()

            if clave != columna_fecha

            and valor_valido(valor)

        }

        if not miembros_validos:

            continue

        fechas.add(fecha)

        columnas.update(
            miembros_validos.keys()
        )

        valores.extend(
            miembros_validos.values()
        )

        miembros_por_fecha.setdefault(
            fecha,
            set()
        ).update(
            miembros_validos.keys()
        )

    if not columnas or not fechas:

        raise ValueError(
            f"Modelo sin datos validos: {modelo}"
        )

    fechas = sorted(fechas)

    conteo_mensual = {

        fecha: len(miembros_por_fecha[fecha])

        for fecha in fechas

    }

    return {

        "id": modelo,

        "file": archivo.name,

        "dateColumn": columna_fecha,

        "memberColumns": sorted(columnas),

        "members": len(columnas),

        "membersByDate": conteo_mensual,

        "months": len(fechas),

        "dates": fechas,

        "firstDate": fechas[0],

        "lastDate": fechas[-1],

        "min": round(min(valores), 4),

        "max": round(max(valores), 4)

    }


# ============================================================
# 13. VALIDAR REGION ENSO
# ============================================================

def validar_region(ci, region, rutas):

    origen = rutas[
        region.lower()
    ]

    destino = rutas[
        f"salida_{region.lower()}"
    ]

    print("\n" + "=" * 100)

    print(
        "REGION:",
        REGIONES[region]
    )

    print("ORIGEN:", origen)

    print("DESTINO:", destino)

    print("=" * 100)

    if not origen.is_dir():

        raise FileNotFoundError(
            origen
        )

    archivos = sorted(
        origen.glob(f"member_*_{ci}.json")
    )

    if not archivos:

        raise RuntimeError(
            f"No existen modelos en {origen}"
        )

    # --------------------------------------------------------
    # Validar observaciones
    # --------------------------------------------------------

    obs = origen / "obs_data.json"

    if not obs.is_file():

        raise FileNotFoundError(obs)

    info_obs = validar_observaciones(
        obs,
        ci
    )

    # --------------------------------------------------------
    # Validar todos los modelos
    # --------------------------------------------------------

    modelos = {}

    for archivo in archivos:

        info = validar_modelo(
            archivo,
            ci
        )

        modelos[info["id"]] = info

        print(

            f'{info["id"]:25s} | '

            f'Miembros: {info["members"]:3d} | '

            f'Meses: {info["months"]:2d} | '

            f'Min: {info["min"]:7.2f} | '

            f'Max: {info["max"]:7.2f} | '

            f'Fecha: {info["dateColumn"]}'

        )

        # Advertencia informativa.
        # No modifica ni elimina valores.

        if (
            info["min"] < UMBRALES[region][0]
            or info["max"] > UMBRALES[region][-1]
        ):

            print(
                "  ADVERTENCIA: Valores fuera "
                "de los umbrales graficos."
            )

    orden = ordenar_modelos(
        modelos.keys()
    )

    lista_modelos = [
        modelos[modelo]
        for modelo in orden
    ]

    fechas = sorted({

        fecha

        for modelo in lista_modelos

        for fecha in modelo["dates"]

    })

    peso = sum(
        archivo.stat().st_size
        for archivo in archivos
    )

    peso += obs.stat().st_size

    print("-" * 100)

    print(
        "MODELOS:",
        len(lista_modelos)
    )

    print(
        "OBSERVACIONES:",
        info_obs["records"]
    )

    print(

        "COBERTURA HISTORICA:",

        f'{info_obs["historicalMonthsAvailable"]}'
        f'/{MESES_HISTORICOS}'

    )

    print(
        "PRIMER PRONOSTICO:",
        fechas[0]
    )

    print(
        "ULTIMO PRONOSTICO:",
        fechas[-1]
    )

    print(
        f"PESO TOTAL: {peso / 1024:.2f} KB"
    )

    print("ESTADO: VALIDADO")

    informacion = {

        "id": region,

        "name": REGIONES[region],

        "directory": region,

        "observations": info_obs,

        "models": lista_modelos,

        "forecastDates": fechas,

        "thresholds": UMBRALES[region],

        "backgroundColors": COLORES_FONDO

    }

    return informacion, [obs] + archivos


# ============================================================
# 14. COPIAR JSON ORIGINALES
# ============================================================

def copiar_region(region, archivos, rutas):

    destino = rutas[
        f"salida_{region.lower()}"
    ]

    destino.mkdir(
        parents=True,
        exist_ok=True
    )

    total = 0

    for archivo in archivos:

        salida = destino / archivo.name

        temporal = salida.with_suffix(
            ".json.tmp"
        )

        shutil.copy2(
            archivo,
            temporal
        )

        temporal.replace(salida)

        if (
            archivo.stat().st_size
            != salida.stat().st_size
        ):

            raise RuntimeError(
                f"Copia incompleta: {salida}"
            )

        total += 1

    print(
        f"{region}: {total} JSON copiados correctamente"
    )

    return total


# ============================================================
# 15. GENERAR MANIFEST ENSO
# ============================================================

def generar_manifest(ci, regiones, rutas):

    # --------------------------------------------------------
    # Union de modelos
    # --------------------------------------------------------

    modelos = {

        modelo["id"]

        for region in regiones.values()

        for modelo in region["models"]

    }

    orden = ordenar_modelos(modelos)

    # --------------------------------------------------------
    # Colores de modelos
    # --------------------------------------------------------

    colores = dict(
        COLORES_MODELOS
    )

    contador = 0

    for modelo in orden:

        if modelo not in colores:

            colores[modelo] = COLORES_ADICIONALES[

                contador % len(COLORES_ADICIONALES)

            ]

            contador += 1

    # --------------------------------------------------------
    # Fechas de pronostico
    # --------------------------------------------------------

    fechas_disponibles = sorted({

        fecha

        for region in regiones.values()

        for fecha in region["forecastDates"]

    })

    inicio = datetime.strptime(
        ci,
        "%Y%m"
    ).replace(
        day=15
    ).strftime("%Y-%m-%d")

    fin = fechas_disponibles[-1]

    # Secuencia mensual continua.
    # Permite representar meses sin datos.

    fechas_pronostico = secuencia_mensual(
        inicio,
        fin
    )

    # --------------------------------------------------------
    # Construir manifest
    # --------------------------------------------------------

    manifest = {

        "version": 2,

        "period": ci,

        "variable": "ssta",

        "units": "°C",

        "historicalMonths": MESES_HISTORICOS,

        "historicalDates": fechas_historicas(ci),

        "forecastDates": fechas_pronostico,

        "availableForecastDates": fechas_disponibles,

        "forecastMonths": len(fechas_pronostico),

        "firstForecastDate": inicio,

        "lastForecastDate": fin,

        "observationDateColumn": "time",

        "observationValueColumn": "Obs",

        "modelOrder": orden,

        "maxModels": len(orden),

        "modelColors": {

            modelo: colores[modelo]

            for modelo in orden

        },

        "chartConfig": CONFIG_GRAFICOS,

        "regions": regiones

    }

    salida = rutas["enso"] / "manifest.json"

    salida.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    temporal = salida.with_suffix(".tmp")

    temporal.write_text(

        json.dumps(

            manifest,

            ensure_ascii=False,

            allow_nan=False,

            indent=2

        ),

        encoding="utf-8"

    )

    temporal.replace(salida)

    return manifest, salida


# ============================================================
# 16. VERIFICAR ARCHIVOS FINALES
# ============================================================

def verificar_salida(manifest, rutas):

    total = 0

    peso = 0

    for region, info in manifest["regions"].items():

        destino = rutas[
            f"salida_{region.lower()}"
        ]

        archivos = [

            info["observations"]["file"]

        ]

        archivos.extend(

            modelo["file"]

            for modelo in info["models"]

        )

        for nombre in archivos:

            archivo = destino / nombre

            if not archivo.is_file():

                raise FileNotFoundError(
                    archivo
                )

            if archivo.stat().st_size == 0:

                raise RuntimeError(
                    f"Archivo vacio: {archivo}"
                )

            total += 1

            peso += archivo.stat().st_size

    return total, peso


# ============================================================
# 17. PROGRAMA PRINCIPAL
# ============================================================

def main():

    # --------------------------------------------------------
    # Determinar condicion inicial
    # --------------------------------------------------------

    if len(sys.argv) > 1:

        ci = validar_ci(
            sys.argv[1]
        )

    else:

        ci = ultima_ci()

    rutas = obtener_rutas(ci)

    print("=" * 100)

    print(
        "WAYRA 2.0 - PREPARACION OPERATIVA ENSO"
    )

    print("=" * 100)

    print(
        "CONDICION INICIAL:",
        ci
    )

    print(
        "SALIDA:",
        rutas["enso"]
    )

    # --------------------------------------------------------
    # PASO 1: VALIDAR AMBAS REGIONES
    #
    # No copiar archivos hasta que ambas regiones
    # hayan sido validadas correctamente.
    # --------------------------------------------------------

    regiones = {}

    archivos_regiones = {}

    for region in REGIONES:

        informacion, archivos = validar_region(

            ci,

            region,

            rutas

        )

        regiones[region] = informacion

        archivos_regiones[region] = archivos

    # --------------------------------------------------------
    # PASO 2: COPIAR JSON
    # --------------------------------------------------------

    print("\n" + "=" * 100)

    print("COPIANDO ARCHIVOS JSON")

    print("=" * 100)

    total_copiados = 0

    for region in REGIONES:

        total_copiados += copiar_region(

            region,

            archivos_regiones[region],

            rutas

        )

    # --------------------------------------------------------
    # PASO 3: GENERAR MANIFEST
    # --------------------------------------------------------

    manifest, salida = generar_manifest(

        ci,

        regiones,

        rutas

    )

    # --------------------------------------------------------
    # PASO 4: VERIFICAR RESULTADOS
    # --------------------------------------------------------

    total_verificados, peso = verificar_salida(

        manifest,

        rutas

    )

    if total_verificados != total_copiados:

        raise RuntimeError(
            "La cantidad de archivos copiados "
            "no coincide con la cantidad verificada."
        )

    peso += salida.stat().st_size

    total_modelos = sum(

        len(region["models"])

        for region in regiones.values()

    )

    # --------------------------------------------------------
    # RESUMEN FINAL
    # --------------------------------------------------------

    print("\n" + "=" * 100)

    print("RESUMEN FINAL")

    print("=" * 100)

    print(
        "CI:",
        ci
    )

    print(
        "REGIONES:",
        len(regiones)
    )

    print(

        "MODELOS N12:",

        len(regiones["N12"]["models"])

    )

    print(

        "MODELOS N34:",

        len(regiones["N34"]["models"])

    )

    print(

        "MODELOS DIFERENTES:",

        len(manifest["modelOrder"])

    )

    print(

        "PRIMER MES HISTORICO:",

        manifest["historicalDates"][0]

    )

    print(

        "ULTIMO MES HISTORICO:",

        manifest["historicalDates"][-1]

    )

    print(

        "PRIMER PRONOSTICO:",

        manifest["firstForecastDate"]

    )

    print(

        "ULTIMO PRONOSTICO:",

        manifest["lastForecastDate"]

    )

    print(

        "MESES DE PRONOSTICO:",

        manifest["forecastMonths"]

    )

    print(
        "JSON DE PRONOSTICO:",
        total_modelos
    )

    print(
        "JSON DE OBSERVACIONES:",
        len(regiones)
    )

    print(
        "JSON COPIADOS:",
        total_copiados
    )

    print(
        "JSON VERIFICADOS:",
        total_verificados
    )

    print(
        "TOTAL ARCHIVOS ENSO:",
        total_verificados + 1
    )

    print(
        f"PESO TOTAL: {peso / 1024:.2f} KB"
    )

    print(
        "MANIFEST:",
        salida
    )

    print(
        "CONFIG.JSON: SIN CAMBIOS"
    )

    print(
        "ESTADO: FINALIZADO"
    )

    print("=" * 100)


# ============================================================
# 18. EJECUCION
# ============================================================

if __name__ == "__main__":

    try:

        main()

    except Exception as error:

        print("\n" + "=" * 100)

        print("ERROR:", error)

        print("ESTADO: INCOMPLETO")

        print("=" * 100)

        sys.exit(1)
