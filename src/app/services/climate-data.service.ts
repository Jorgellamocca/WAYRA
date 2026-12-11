import { Injectable } from '@angular/core';


// ============================================================
// 1. INTERFACES
// ============================================================

export interface OperationalConfig {

  period: string;

}


export interface Statistics {

  min: number | null;
  max: number | null;
  mean: number | null;
  p02: number | null;
  p98: number | null;
  valid: number;

}


export interface ClimateFile {

  month: number;
  level: number | null;
  path: string;
  bytes: number;
  statistics: Statistics;

}


export interface ClimateGrid {

  nx: number;
  ny: number;

  lat: number[];
  lon: number[];

  latitudeOrder: string;
  longitudeOrder: string;

}


export interface ClimateDataset {

  model: string;
  family: string;
  type: string;

  variable: string;
  name: string;

  units: string;
  originalUnits: string;

  months: number[];
  levels: number[];

  grid: ClimateGrid;

  files: ClimateFile[];

}


export interface ClimateManifest {

  project: string;
  version: string;

  period: string;

  dtype: string;
  byteOrder: string;
  missingValue: string;

  gridOrder: string;

  precipitationDays: number;

  models: string[];

  datasets: ClimateDataset[];

  totalFiles: number;
  totalBytes: number;

}


export interface ClimateField {

  dataset: ClimateDataset;

  file: ClimateFile;

  values: Float32Array;

}


// ============================================================
// 2. SERVICIO DE DATOS CLIMATICOS
// ============================================================

@Injectable({
  providedIn: 'root'
})

export class ClimateDataService {

  // Ruta relativa compatible con GitHub Pages.

  private readonly rootUrl = 'data/';

  private baseUrl = '';

  private period = '';

  private manifest?: ClimateManifest;

  private manifestPromise?: Promise<ClimateManifest>;


  // ==========================================================
  // CACHE DE CAMPOS METEOROLOGICOS
  // ==========================================================

  private cache = new Map<string, Float32Array>();

  private pending = new Map<string, Promise<Float32Array>>();

  private readonly maxCache = 128;


  // ==========================================================
  // 3. LEER CONFIGURACION OPERATIVA
  // ==========================================================

  private async loadConfig(): Promise<void> {

    const response = await fetch(

      this.rootUrl + 'config.json',

      {
        cache: 'no-store'
      }

    );

    if (!response.ok) {

      throw new Error(
        'No se pudo leer data/config.json'
      );

    }

    const config: OperationalConfig = await response.json();

    if (

      typeof config.period !== 'string' ||

      !/^\d{4}(0[1-9]|1[0-2])$/.test(config.period)

    ) {

      throw new Error(
        'Periodo incorrecto. Utilizar YYYYMM'
      );

    }

    this.period = config.period;

    this.baseUrl = `${this.rootUrl}${this.period}/`;

    console.log(
      'WAYRA - Periodo operativo:',
      this.period
    );

    console.log(
      'WAYRA - Ruta de datos:',
      this.baseUrl
    );

  }


  // ==========================================================
  // 4. CARGAR MANIFEST
  // ==========================================================

  async loadManifest(): Promise<ClimateManifest> {

    if (this.manifest) {

      return this.manifest;

    }

    // Evitar solicitudes simultaneas del mismo manifest.

    if (!this.manifestPromise) {

      this.manifestPromise = this.fetchManifest();

    }

    try {

      return await this.manifestPromise;

    } finally {

      this.manifestPromise = undefined;

    }

  }


  private async fetchManifest(): Promise<ClimateManifest> {

    await this.loadConfig();

    const response = await fetch(

      this.baseUrl + 'manifest.json',

      {
        cache: 'no-store'
      }

    );

    if (!response.ok) {

      throw new Error(
        `No se pudo leer ${this.baseUrl}manifest.json`
      );

    }

    const manifest: ClimateManifest = await response.json();


    // Validar formato binario.

    if (

      manifest.dtype !== 'float32' ||

      manifest.byteOrder !== 'little-endian'

    ) {

      throw new Error(
        'Formato binario incompatible'
      );

    }


    // Validar periodo operativo.

    if (manifest.period !== this.period) {

      throw new Error(
        'El periodo del manifest no coincide con config.json'
      );

    }


    // Validar disponibilidad de datos.

    if (

      !Array.isArray(manifest.datasets) ||

      manifest.datasets.length === 0

    ) {

      throw new Error(
        'El manifest no contiene datasets'
      );

    }

    this.manifest = manifest;

    console.log('========================================');

    console.log('WAYRA - MANIFEST CARGADO');

    console.log('Periodo:', manifest.period);

    console.log('Modelos:', manifest.models);

    console.log('Datasets:', manifest.datasets.length);

    console.log('Binarios:', manifest.totalFiles);

    console.log(
      'Peso total:',
      (manifest.totalBytes / 1e6).toFixed(2),
      'MB'
    );

    console.log('========================================');

    return manifest;

  }


  // ==========================================================
  // 5. OBTENER PERIODO OPERATIVO
  // ==========================================================

  async getPeriod(): Promise<string> {

    const manifest = await this.loadManifest();

    return manifest.period;

  }


  // ==========================================================
  // 6. OBTENER MODELOS DISPONIBLES
  // ==========================================================

  async getModels(): Promise<string[]> {

    const manifest = await this.loadManifest();

    return manifest.models;

  }


  // ==========================================================
  // 7. OBTENER DATASETS
  // ==========================================================

  async getDatasets(

    model: string,

    family: string,

    type: string

  ): Promise<ClimateDataset[]> {

    const manifest = await this.loadManifest();

    return manifest.datasets.filter(

      dataset =>

        dataset.model === model &&

        dataset.family === family &&

        dataset.type === type

    );

  }


  // ==========================================================
  // 8. CARGAR CAMPO METEOROLOGICO
  // ==========================================================

  async loadField(

    model: string,

    family: string,

    type: string,

    variable: string,

    month: number,

    level: number | null = null

  ): Promise<ClimateField> {

    const manifest = await this.loadManifest();


    // Buscar dataset.

    const dataset = manifest.datasets.find(

      item =>

        item.model === model &&

        item.family === family &&

        item.type === type &&

        item.variable === variable

    );

    if (!dataset) {

      throw new Error(
        `Variable no disponible: ${variable}`
      );

    }


    // Buscar archivo correspondiente al mes y nivel.

    const file = dataset.files.find(

      item =>

        item.month === month &&

        item.level === level

    );

    if (!file) {

      throw new Error(

        `Archivo no disponible: ${variable}, ` +

        `L${String(month).padStart(2, '0')}, ` +

        `nivel ${level ?? 'superficie'}`

      );

    }


    // Identificador unico del archivo.

    const key = `${this.period}/${file.path}`;


    // ========================================================
    // CONSULTAR CACHE
    // ========================================================

    let values = this.cache.get(key);

    if (values) {

      // Actualizar orden de uso de la cache.

      this.cache.delete(key);

      this.cache.set(key, values);

      return {

        dataset,

        file,

        values

      };

    }


    // ========================================================
    // CARGAR BINARIO
    // ========================================================

    // Reutilizar solicitudes que ya estan en ejecucion.

    let request = this.pending.get(key);

    if (!request) {

      request = this.fetchBinary(dataset, file);

      this.pending.set(key, request);

    }

    try {

      values = await request;

      this.cache.set(key, values);


      // Limitar cantidad de campos en memoria.

      while (this.cache.size > this.maxCache) {

        const oldest = this.cache.keys().next().value;

        if (oldest === undefined) {

          break;

        }

        this.cache.delete(oldest);

      }

      return {

        dataset,

        file,

        values

      };

    } finally {

      this.pending.delete(key);

    }

  }


  // ==========================================================
  // 9. DESCARGAR ARCHIVO BINARIO
  // ==========================================================

  private async fetchBinary(

    dataset: ClimateDataset,

    file: ClimateFile

  ): Promise<Float32Array> {

    const url = this.baseUrl + file.path;

    const response = await fetch(url);

    if (!response.ok) {

      throw new Error(
        `No se pudo cargar ${url}`
      );

    }

    const buffer = await response.arrayBuffer();


    // Cada Float32 ocupa 4 bytes.

    const expectedBytes =

      dataset.grid.nx *

      dataset.grid.ny *

      4;


    // Validar integridad estructural.

    if (

      buffer.byteLength !== expectedBytes ||

      buffer.byteLength !== file.bytes

    ) {

      throw new Error(

        `Tamano incorrecto del binario: ${file.path}`

      );

    }

    const values = new Float32Array(buffer);

    console.log(

      'WAYRA - Campo cargado:',

      file.path,

      `${(buffer.byteLength / 1000).toFixed(2)} KB`

    );

    return values;

  }


  // ==========================================================
  // 10. OBTENER VALOR EN UNA COORDENADA
  // ==========================================================

  getValue(

    field: ClimateField,

    lon: number,

    lat: number

  ): number | null {

    const grid = field.dataset.grid;

    if (

      !Number.isFinite(lon) ||

      !Number.isFinite(lat) ||

      lat < -90 ||

      lat > 90

    ) {

      return null;

    }


    // Convertir longitud al intervalo 0-360.

    lon = ((lon % 360) + 360) % 360;


    // Resolucion espacial de la malla regular.

    const dx = grid.lon[1] - grid.lon[0];

    const dy = grid.lat[1] - grid.lat[0];

    if (

      !Number.isFinite(dx) ||

      !Number.isFinite(dy) ||

      dx === 0 ||

      dy === 0

    ) {

      return null;

    }


    // Indice de longitud.

    let ix = Math.round(

      (lon - grid.lon[0]) / dx

    );


    // Longitud periodica.

    ix = ((ix % grid.nx) + grid.nx) % grid.nx;


    // Indice de latitud.

    let iy = Math.round(

      (lat - grid.lat[0]) / dy

    );


    // Limitar al dominio de la malla.

    iy = Math.max(

      0,

      Math.min(grid.ny - 1, iy)

    );


    // Posicion dentro del arreglo Float32.

    const index = iy * grid.nx + ix;

    const value = field.values[index];

    return Number.isFinite(value)

      ? value

      : null;

  }


  // ==========================================================
  // 11. INFORMACION DE CACHE
  // ==========================================================

  getCacheInfo(): {

    fields: number;

    bytes: number;

    megabytes: number;

  } {

    let bytes = 0;

    for (const values of this.cache.values()) {

      bytes += values.byteLength;

    }

    return {

      fields: this.cache.size,

      bytes,

      megabytes: bytes / 1e6

    };

  }


  // ==========================================================
  // 12. LIMPIAR CACHE
  // ==========================================================

  clearCache(): void {

    this.cache.clear();

    console.log('WAYRA - Cache limpiada');

  }

}
