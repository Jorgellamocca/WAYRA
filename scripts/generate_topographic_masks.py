from pathlib import Path

import numpy as np
import rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds
from PIL import Image

# ==========================================================
# CONFIGURACIÓN
# ==========================================================

ROOT = Path(r"C:\Users\USER\PycharmProjects\PythonProject\wayra")

DEM = ROOT / "data_source/topography/ETOPO_2022_v1_30s_N90W180_surface.tif"

OUT = ROOT / "public/maps/masks"

OUT.mkdir(parents=True, exist_ok=True)

# Resolución espacial: 0.1 grados
RES = 0.1

NX = int(360 / RES)
NY = int(180 / RES)

NIVELES = [1000, 925, 850]

print("=" * 70)
print("WAYRA | GENERACIÓN DE MÁSCARAS TOPOGRÁFICAS")
print("=" * 70)

if not DEM.exists():
    raise FileNotFoundError(DEM)

# ==========================================================
# LEER Y REMUESTREAR DEM
# ==========================================================

print("\nLeyendo ETOPO 2022...")

elevation = np.full((NY, NX), np.nan, dtype=np.float32)

transform = from_bounds(
    -180, -90, 180, 90, NX, NY
)

with rasterio.open(DEM) as src:

    print(f"Dimensiones originales: {src.width} x {src.height}")
    print(f"Resolución original   : {src.res}")
    print(f"CRS                   : {src.crs}")

    reproject(
        source=rasterio.band(src, 1),
        destination=elevation,
        src_transform=src.transform,
        src_crs=src.crs,
        src_nodata=src.nodata,
        dst_transform=transform,
        dst_crs="EPSG:4326",
        dst_nodata=np.nan,
        resampling=Resampling.average,
        num_threads=4,
        warp_mem_limit=128
    )

print(f"\nNueva resolución: {RES} grados")
print(f"Dimensiones     : {NX} x {NY}")

if not np.isfinite(elevation).any():
    raise ValueError("No se obtuvieron elevaciones válidas")

print(f"Elevación mínima: {np.nanmin(elevation):.2f} m")
print(f"Elevación máxima: {np.nanmax(elevation):.2f} m")

# ==========================================================
# CAMBIAR LONGITUDES DE -180/180 A 0/360
# ==========================================================

elevation = np.roll(elevation, NX // 2, axis=1)

# ==========================================================
# ESTIMAR PRESIÓN SUPERFICIAL
# ==========================================================

# Evitar utilizar profundidades oceánicas como elevación.
z = np.maximum(elevation, 0)

pressure = 1013.25 * (
    1 - 2.25577e-5 * z
) ** 5.25588

# ==========================================================
# GENERAR MÁSCARAS PNG
# ==========================================================

print("\nGENERANDO MÁSCARAS")
print("-" * 70)

total_bytes = 0

for level in NIVELES:

    # Nivel de presión por debajo de la superficie
    blocked = (
        np.isfinite(pressure) &
        (level > pressure)
    )

    # Blanco: campo meteorológico visible
    # Negro : campo meteorológico oculto

    mask = np.where(
        blocked, 0, 255
    ).astype(np.uint8)

    output = OUT / f"mask_{level}.png"

    Image.fromarray(mask).save(
        output,
        optimize=True
    )

    size = output.stat().st_size
    total_bytes += size

    altitude = (
        1 - (level / 1013.25) ** (1 / 5.25588)
    ) / 2.25577e-5

    print(f"\nNivel            : {level} hPa")
    print(f"Altitud umbral   : {altitude:.2f} m")
    print(f"Celdas ocultas   : {blocked.sum():,}")
    print(f"Porcentaje celdas: {blocked.mean() * 100:.2f} %")
    print(f"Tamaño PNG       : {size / 1024:.2f} KB")
    print(f"Archivo          : {output.name}")

# ==========================================================
# RESUMEN
# ==========================================================

print("\n" + "=" * 70)
print("PROCESAMIENTO FINALIZADO")
print("=" * 70)

print(f"Total máscaras : {len(NIVELES)}")
print(f"Tamaño total   : {total_bytes / 1024:.2f} KB")
print(f"Directorio     : {OUT}")