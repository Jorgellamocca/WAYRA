# ============================================================
# WAYRA 2.0 - SENAMHI
# OPTIMIZACION DE CAPAS GEOGRAFICAS
# GeoJSON -> TopoJSON
# ============================================================

$ErrorActionPreference = "Stop"

$ROOT = Split-Path -Parent $PSScriptRoot

$ORIGEN = "C:\Users\USER\PycharmProjects\PythonProject\WINDY\SHAPE\JSON"

$DESTINO = Join-Path $ROOT "public\maps\peru"

New-Item -ItemType Directory -Force $DESTINO | Out-Null

$CAPAS = @(

    @{
        entrada = "Departamentos.json"
        salida = "departamentos.json"
        nombre = "departamentos"
        simplificar = "10%"
    },

    @{
        entrada = "Provincias.json"
        salida = "provincias.json"
        nombre = "provincias"
        simplificar = "8%"
    },

    @{
        entrada = "Distritos.json"
        salida = "distritos.json"
        nombre = "distritos"
        simplificar = "10%"
    },

    @{
        entrada = "cuencas_hidrograficas.json"
        salida = "cuencas.json"
        nombre = "cuencas"
        simplificar = "8%"
    },

    @{
        entrada = "DIRECCIONES_ZONALES.json"
        salida = "direcciones_zonales.json"
        nombre = "direcciones_zonales"
        simplificar = "10%"
    }

)

$TOTAL_ORIGINAL = 0
$TOTAL_FINAL = 0

Push-Location $ROOT

try {

    Write-Host "============================================================"
    Write-Host "WAYRA - OPTIMIZACION DE CAPAS GEOGRAFICAS"
    Write-Host "============================================================"

    foreach ($CAPA in $CAPAS) {

        $INPUT_FILE = Join-Path $ORIGEN $CAPA.entrada
        $OUTPUT_FILE = Join-Path $DESTINO $CAPA.salida

        if (!(Test-Path $INPUT_FILE)) {
            throw "No existe: $INPUT_FILE"
        }

        Write-Host ""
        Write-Host "------------------------------------------------------------"
        Write-Host "CAPA: $($CAPA.nombre)"
        Write-Host "SIMPLIFICACION: $($CAPA.simplificar)"
        Write-Host "------------------------------------------------------------"

        npx.cmd mapshaper `
            -i "$INPUT_FILE" `
            -rename-layers "$($CAPA.nombre)" `
            -simplify weighted "$($CAPA.simplificar)" keep-shapes `
            -o force format=topojson quantization=100000 "$OUTPUT_FILE"

        if ($LASTEXITCODE -ne 0) {
            throw "Error procesando $($CAPA.nombre)"
        }

        if (!(Test-Path $OUTPUT_FILE)) {
            throw "No se genero $OUTPUT_FILE"
        }

        $ORIGINAL = (Get-Item $INPUT_FILE).Length
        $FINAL = (Get-Item $OUTPUT_FILE).Length

        $REDUCCION = 100 * (1 - $FINAL / $ORIGINAL)

        $TOTAL_ORIGINAL += $ORIGINAL
        $TOTAL_FINAL += $FINAL

        Write-Host ("Original  : {0:N2} MB" -f ($ORIGINAL / 1000000))
        Write-Host ("Optimizado: {0:N2} MB" -f ($FINAL / 1000000))
        Write-Host ("Reduccion : {0:N2} %" -f $REDUCCION)

    }

    Write-Host ""
    Write-Host "============================================================"
    Write-Host "RESUMEN FINAL"
    Write-Host "============================================================"

    Write-Host ("Peso original   : {0:N2} MB" -f ($TOTAL_ORIGINAL / 1000000))
    Write-Host ("Peso optimizado : {0:N2} MB" -f ($TOTAL_FINAL / 1000000))

    Write-Host ("Reduccion total : {0:N2} %" -f (
        100 * (1 - $TOTAL_FINAL / $TOTAL_ORIGINAL)
    ))

    Write-Host "Destino: $DESTINO"
    Write-Host "ESTADO: FINALIZADO"

}
finally {
    Pop-Location
}