
// ============================================================
// WAYRA 2.0 - SENAMHI
// ARCHIVO: enso.types.ts
// ESTRUCTURAS DE DATOS ENSO
// ============================================================

export type EnsoRegionId = 'N12' | 'N34';


// ============================================================
// 1. MODELOS DE PRONOSTICO
// ============================================================

export interface EnsoModel {

  id: string;

  file: string;

  dateColumn: string;

  memberColumns: string[];

  members: number;

  membersByDate: Record<string, number>;

  months: number;

  dates: string[];

  firstDate: string;

  lastDate: string;

  min: number;

  max: number;

}


// ============================================================
// 2. OBSERVACIONES
// ============================================================

export interface EnsoObservationInfo {

  file: string;

  dateColumn: string;

  valueColumn: string;

  records: number;

  firstDate: string;

  lastDate: string;

  historicalMonthsAvailable: number;

  missingHistoricalDates: string[];

  min: number;

  max: number;

}


// ============================================================
// 3. CONFIGURACION DE REGIONES
// ============================================================

export interface EnsoRegion {

  id: EnsoRegionId;

  name: string;

  directory: string;

  observations: EnsoObservationInfo;

  models: EnsoModel[];

  forecastDates: string[];

  thresholds: number[];

  backgroundColors: string[];

}


// ============================================================
// 4. CONFIGURACION GRAFICA
// ============================================================

export interface EnsoChartConfig {

  historicalFraction: number;

  forecastFraction: number;

  monthlyOccupation: number;

  relativeBoxWidth: number;

  whiskerIQR: number;

  showOutliers: boolean;

  observedColor: string;

  multimodelColor: string;

  multimodelMethod: string;

}


// ============================================================
// 5. MANIFEST ENSO
// ============================================================

export interface EnsoManifest {

  version: number;

  period: string;

  variable: string;

  units: string;

  historicalMonths: number;

  historicalDates: string[];

  forecastDates: string[];

  availableForecastDates: string[];

  forecastMonths: number;

  firstForecastDate: string;

  lastForecastDate: string;

  observationDateColumn: string;

  observationValueColumn: string;

  modelOrder: string[];

  maxModels: number;

  modelColors: Record<string, string>;

  chartConfig: EnsoChartConfig;

  regions: Record<EnsoRegionId, EnsoRegion>;

}


// ============================================================
// 6. REGISTROS JSON ORIGINALES
// ============================================================

export type EnsoRawRecord = Record<string, unknown>;


// ============================================================
// 7. OBSERVACION MENSUAL
// ============================================================

export interface EnsoObservation {

  date: string;

  value: number | null;

}


// ============================================================
// 8. MIEMBROS DE UN MODELO POR MES
// ============================================================

export interface EnsoMonthlyMembers {

  date: string;

  values: number[];

}


// ============================================================
// 9. PRONOSTICO DE UN MODELO
// ============================================================

export interface EnsoModelData {

  id: string;

  color: string;

  members: number;

  monthly: EnsoMonthlyMembers[];

}


// ============================================================
// 10. ESTADISTICAS PARA BOXPLOTS
// ============================================================

export interface EnsoBoxplot {

  model: string;

  date: string;

  color: string;

  count: number;

  min: number;

  max: number;

  mean: number;

  q1: number;

  median: number;

  q3: number;

  iqr: number;

  lowerWhisker: number;

  upperWhisker: number;

  outliers: number[];

}


// ============================================================
// 11. PROMEDIO MULTIMODELO
// ============================================================

export interface EnsoMultimodelPoint {

  date: string;

  mean: number | null;

  modelCount: number;

  memberCount: number;

}


// ============================================================
// 12. DATOS COMPLETOS DE UNA REGION
// ============================================================

export interface EnsoRegionData {

  id: EnsoRegionId;

  name: string;

  observations: EnsoObservation[];

  models: EnsoModelData[];

  thresholds: number[];

  backgroundColors: string[];

}


// ============================================================
// 13. RESULTADOS ESTADISTICOS DE UNA REGION
// ============================================================

export interface EnsoRegionStatistics {

  id: EnsoRegionId;

  name: string;

  observations: EnsoObservation[];

  boxplots: EnsoBoxplot[];

  multimodel: EnsoMultimodelPoint[];

  thresholds: number[];

  backgroundColors: string[];

  yMin: number;

  yMax: number;

}


// ============================================================
// 14. CONJUNTO COMPLETO DE DATOS ENSO
// ============================================================

export interface EnsoData {

  manifest: EnsoManifest;

  regions: Record<EnsoRegionId, EnsoRegionData>;

}
