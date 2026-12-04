
// ============================================================
// WAYRA 2.0 - SENAMHI
// ARCHIVO: enso-data.service.ts
// LECTURA OPERATIVA DE DATOS ENSO
// ============================================================

import { Injectable } from '@angular/core';

import {
  EnsoData,
  EnsoManifest,
  EnsoRegion,
  EnsoRegionId,
  EnsoRegionData,
  EnsoModel,
  EnsoModelData,
  EnsoObservation,
  EnsoMonthlyMembers,
  EnsoRawRecord
} from './enso.types';


@Injectable({
  providedIn: 'root'
})

export class EnsoDataService {

  // ==========================================================
  // CONFIGURACION
  // ==========================================================

  private readonly basePath = 'data';

  private readonly regions: EnsoRegionId[] = [
    'N12',
    'N34'
  ];

  private cache = new Map<string, EnsoData>();

  private pending = new Map<string, Promise<EnsoData>>();


  // ==========================================================
  // 1. VALIDAR CONDICION INICIAL
  // ==========================================================

  private validatePeriod(period: string): void {

    if (!/^\d{4}(0[1-9]|1[0-2])$/.test(period)) {

      throw new Error(
        `Condición inicial ENSO incorrecta: ${period}`
      );

    }

  }


  // ==========================================================
  // 2. CONSTRUIR RUTA OPERATIVA
  // ==========================================================

  private getBaseUrl(period: string): string {

    this.validatePeriod(period);

    return `${this.basePath}/${period}/enso`;

  }


  // ==========================================================
  // 3. LEER ARCHIVOS JSON
  // ==========================================================

  private async readJson<T>(path: string): Promise<T> {

    const response = await fetch(path, {
      cache: 'no-cache'
    });

    if (!response.ok) {

      throw new Error(
        `No se pudo cargar ${path}. HTTP ${response.status}`
      );

    }

    const text = await response.text();

    try {

      return JSON.parse(
        text.replace(/^\uFEFF/, '')
      ) as T;

    } catch {

      throw new Error(
        `Archivo JSON incorrecto: ${path}`
      );

    }

  }


  // ==========================================================
  // 4. NORMALIZAR FECHAS AL DIA 15
  // ==========================================================

  private normalizeDate(value: unknown): string | null {

    if (typeof value !== 'string') {
      return null;
    }

    const text = value.trim();

    const match = text.match(
      /^(\d{4})[-/]?(0[1-9]|1[0-2])(?:[-/]\d{2}(?:[T ].*)?)?$/
    );

    if (!match) {
      return null;
    }

    return `${match[1]}-${match[2]}-15`;

  }


  // ==========================================================
  // 5. VALIDAR VALORES NUMERICOS
  // ==========================================================

  private numericValue(value: unknown): number | null {

    if (typeof value === 'number') {

      return Number.isFinite(value)
        ? value
        : null;

    }

    if (
      typeof value === 'string' &&
      value.trim() !== ''
    ) {

      const number = Number(value);

      return Number.isFinite(number)
        ? number
        : null;

    }

    return null;

  }


  // ==========================================================
  // 6. CALCULAR PROMEDIO
  // ==========================================================

  private mean(values: number[]): number {

    return values.reduce(
      (sum, value) => sum + value,
      0
    ) / values.length;

  }


  // ==========================================================
  // 7. CARGAR MANIFEST ENSO
  // ==========================================================

  async loadManifest(
    period: string
  ): Promise<EnsoManifest> {

    const base = this.getBaseUrl(period);

    const manifest = await this.readJson<EnsoManifest>(
      `${base}/manifest.json`
    );

    if (manifest.version !== 2) {

      throw new Error(
        `Versión de manifest ENSO no compatible: ${manifest.version}`
      );

    }

    if (manifest.period !== period) {

      throw new Error(
        'La condición inicial del manifest ENSO no coincide'
      );

    }

    if (
      !manifest.regions?.N12 ||
      !manifest.regions?.N34
    ) {

      throw new Error(
        'No se encontraron las dos regiones ENSO'
      );

    }

    if (
      !Array.isArray(manifest.historicalDates) ||
      !manifest.historicalDates.length ||
      !Array.isArray(manifest.forecastDates) ||
      !manifest.forecastDates.length
    ) {

      throw new Error(
        'Fechas históricas o de pronóstico no disponibles'
      );

    }

    return manifest;

  }


  // ==========================================================
  // 8. CARGAR OBSERVACIONES
  // ==========================================================

  private async loadObservations(

    period: string,

    region: EnsoRegion,

    manifest: EnsoManifest

  ): Promise<EnsoObservation[]> {

    const base = this.getBaseUrl(period);

    const info = region.observations;

    const path =
      `${base}/${region.directory}/${info.file}`;

    const records =
      await this.readJson<EnsoRawRecord[]>(path);

    if (!Array.isArray(records)) {

      throw new Error(
        `Observaciones ENSO incorrectas: ${path}`
      );

    }

    const grouped = new Map<string, number[]>();

    const historicalDates = new Set(
      manifest.historicalDates
    );

    for (const record of records) {

      const date = this.normalizeDate(
        record[info.dateColumn]
      );

      const value = this.numericValue(
        record[info.valueColumn]
      );

      if (
        date === null ||
        value === null ||
        !historicalDates.has(date)
      ) {
        continue;
      }

      if (!grouped.has(date)) {
        grouped.set(date, []);
      }

      grouped.get(date)!.push(value);

    }

    // Mantener todos los meses históricos.
    // Los meses sin información permanecen como null.

    return manifest.historicalDates.map(date => {

      const values = grouped.get(date);

      return {

        date,

        value: values?.length
          ? this.mean(values)
          : null

      };

    });

  }


  // ==========================================================
  // 9. CARGAR PRONOSTICO DE UN MODELO
  // ==========================================================

  private async loadModel(

    period: string,

    region: EnsoRegion,

    model: EnsoModel,

    manifest: EnsoManifest

  ): Promise<EnsoModelData> {

    const base = this.getBaseUrl(period);

    const path =
      `${base}/${region.directory}/${model.file}`;

    const records =
      await this.readJson<EnsoRawRecord[]>(path);

    if (!Array.isArray(records)) {

      throw new Error(
        `Pronóstico ENSO incorrecto: ${path}`
      );

    }

    // Agrupar por fecha y miembro.
    // Permite manejar registros mensuales duplicados.

    const grouped = new Map<
      string,
      Map<string, number[]>
    >();

    const forecastDates = new Set(
      manifest.forecastDates
    );

    for (const record of records) {

      const date = this.normalizeDate(
        record[model.dateColumn]
      );

      if (
        date === null ||
        !forecastDates.has(date)
      ) {
        continue;
      }

      if (!grouped.has(date)) {

        grouped.set(
          date,
          new Map<string, number[]>()
        );

      }

      const members = grouped.get(date)!;

      for (const column of model.memberColumns) {

        const value = this.numericValue(
          record[column]
        );

        if (value === null) {
          continue;
        }

        if (!members.has(column)) {
          members.set(column, []);
        }

        members.get(column)!.push(value);

      }

    }


    // ========================================================
    // ORGANIZAR MIEMBROS POR MES
    // ========================================================

    const monthly: EnsoMonthlyMembers[] = [];

    for (const date of manifest.forecastDates) {

      const members = grouped.get(date);

      if (!members) {
        continue;
      }

      const values = Array.from(
        members.values()
      ).map(items => this.mean(items));

      if (!values.length) {
        continue;
      }

      monthly.push({

        date,

        values

      });

    }

    if (!monthly.length) {

      throw new Error(
        `Modelo sin datos válidos: ${region.id}/${model.id}`
      );

    }

    return {

      id: model.id,

      color: manifest.modelColors[model.id]
        ?? '#808080',

      members: model.members,

      monthly

    };

  }


  // ==========================================================
  // 10. CARGAR UNA REGION ENSO
  // ==========================================================

  private async loadRegion(

    period: string,

    regionId: EnsoRegionId,

    manifest: EnsoManifest

  ): Promise<EnsoRegionData> {

    const region = manifest.regions[regionId];

    if (!region) {

      throw new Error(
        `Región ENSO no disponible: ${regionId}`
      );

    }

    const [observations, models] = await Promise.all([

      this.loadObservations(
        period,
        region,
        manifest
      ),

      Promise.all(

        region.models.map(model =>

          this.loadModel(
            period,
            region,
            model,
            manifest
          )

        )

      )

    ]);


    // Ordenar modelos según el manifest.

    const order = new Map(

      manifest.modelOrder.map(
        (id, index) => [id, index]
      )

    );

    models.sort((a, b) =>

      (order.get(a.id) ?? Infinity) -
      (order.get(b.id) ?? Infinity)

    );

    return {

      id: region.id,

      name: region.name,

      observations,

      models,

      thresholds: region.thresholds,

      backgroundColors: region.backgroundColors

    };

  }


  // ==========================================================
  // 11. CARGAR AMBAS REGIONES
  // ==========================================================

  private async loadAll(
    period: string
  ): Promise<EnsoData> {

    console.log(
      'WAYRA ENSO - Cargando periodo:',
      period
    );

    const manifest = await this.loadManifest(period);

    const results = await Promise.all(

      this.regions.map(region =>

        this.loadRegion(
          period,
          region,
          manifest
        )

      )

    );

    const data: EnsoData = {

      manifest,

      regions: {

        N12: results[0],

        N34: results[1]

      }

    };


    // ========================================================
    // DIAGNOSTICO EN CONSOLA
    // ========================================================

    console.log(
      'WAYRA ENSO - Periodo:',
      manifest.period
    );

    console.log(
      'WAYRA ENSO - Modelos Niño 1+2:',
      data.regions.N12.models.length
    );

    console.log(
      'WAYRA ENSO - Modelos Niño 3.4:',
      data.regions.N34.models.length
    );

    console.log(
      'WAYRA ENSO - Meses históricos:',
      manifest.historicalDates.length
    );

    console.log(
      'WAYRA ENSO - Meses de pronóstico:',
      manifest.forecastDates.length
    );

    console.log(
      'WAYRA ENSO - Datos cargados correctamente'
    );

    return data;

  }


  // ==========================================================
  // 12. SERVICIO PUBLICO DE CARGA
  // ==========================================================

  async load(
    period: string
  ): Promise<EnsoData> {

    this.validatePeriod(period);

    const cached = this.cache.get(period);

    if (cached) {
      return cached;
    }

    const existing = this.pending.get(period);

    if (existing) {
      return existing;
    }

    const request = this.loadAll(period)
      .then(data => {

        // Mantener hasta tres condiciones iniciales
        // en memoria.

        this.cache.set(period, data);

        while (this.cache.size > 3) {

          const oldest = this.cache.keys().next().value;

          if (oldest === undefined) {
            break;
          }

          this.cache.delete(oldest);

        }

        return data;

      })
      .finally(() => {

        this.pending.delete(period);

      });

    this.pending.set(period, request);

    return request;

  }


  // ==========================================================
  // 13. LIMPIAR CACHE
  // ==========================================================

  clearCache(): void {

    this.cache.clear();

  }

}
