import json
from pathlib import Path

ROOT = Path("public/data/202610")

for archivo in sorted(ROOT.glob("*.json")):

    print("\n" + "=" * 80)
    print("ARCHIVO:", archivo.name)
    print(f"PESO: {archivo.stat().st_size / 1e6:.2f} MB")
    print("=" * 80)

    with open(archivo, encoding="utf-8") as f:
        ds = json.load(f)

    print("\nDIMENSIONES:")
    print(ds.get("dims", {}))

    print("\nCOORDENADAS:")

    for nombre, info in ds.get("coords", {}).items():

        datos = info.get("data", [])

        print(f"\n  {nombre}")
        print("    Dimensiones:", info.get("dims"))
        print("    Atributos:", info.get("attrs"))

        if isinstance(datos, list) and datos:
            print("    Cantidad:", len(datos))
            print("    Primer valor:", datos[0])
            print("    Último valor:", datos[-1])

        else:
            print("    Valor:", datos)

    print("\nVARIABLES:")

    for nombre, info in ds.get("data_vars", {}).items():

        attrs = info.get("attrs", {})

        print(f"\n  VARIABLE: {nombre}")
        print("    Dimensiones:", info.get("dims"))
        print("    Unidad:", attrs.get("units", "Sin unidad"))
        print("    Nombre:", attrs.get("long_name", ""))
        print("    Atributos:", attrs)

    del ds

print("\nINSPECCIÓN FINALIZADA")