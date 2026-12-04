// ============================================================
// WAYRA 2.0 - SENAMHI
// ARCHIVO: enso-statistics.ts
// ESTADISTICAS DE PRONOSTICOS ENSO
// ============================================================

import {
  mean,
  quantileSorted
} from 'd3';

import {
  EnsoData,
  EnsoManifest,
  EnsoRegionData,
  EnsoRegionId,
  EnsoRegionStatistics,
  EnsoBoxplot,
  EnsoMultimodelPoint
} from './enso.types';


// ============================================================
// 1. CALCULAR ESTADISTICAS DE UN BOXPLOT
// ============================================================

export function calculateBoxplot(

  model: string,

  date: string,

  color: string,

  values: number[],

  whiskerIQR = 1.5

): EnsoBoxplot | null {

  // Eliminar valores no validos.
  // No modificar los datos originales.

  const sorted = values

    .filter(value => Number.isFinite(value))

    .sort((a, b) => a - b);

  if (!sorted.length) {

    return null;

  }

  // Cuartiles mediante interpolacion lineal.

  const q1 = quantileSorted(sorted, 0.25)!;

  const median = quantileSorted(sorted, 0.50)!;

  const q3 = quantileSorted(sorted, 0.75)!;

  const average = mean(sorted)!;

  const iqr = q3 - q1;


  // ==========================================================
  // LIMITES TEORICOS DE LOS BIGOTES
  // ==========================================================

  const lowerLimit = q1 - whiskerIQR * iqr;

  const upperLimit = q3 + whiskerIQR * iqr;


  // ==========================================================
  // BIGOTES REALES
  // ==========================================================

  const inside = sorted.filter(value =>

    value >= lowerLimit &&

    value <= upperLimit

  );

  const lowerWhisker = Math.min(

    q1,

    inside[0] ?? q1

  );

  const upperWhisker = Math.max(

    q3,

    inside[inside.length - 1] ?? q3

  );


  // ==========================================================
  // VALORES ATIPICOS
  // ==========================================================

  const outliers = sorted.filter(value =>

    value < lowerWhisker ||

    value > upperWhisker

  );


  // ==========================================================
  // RESULTADO
  // ==========================================================

  return {

    model,

    date,

    color,

    count: sorted.length,

    min: sorted[0],

    max: sorted[sorted.length - 1],

    mean: average,

    q1,

    median,

    q3,

    iqr,

    lowerWhisker,

    upperWhisker,

    outliers

  };

}


// ============================================================
// 2. CALCULAR BOXPLOTS DE UNA REGION
// ============================================================

export function calculateRegionBoxplots(

  region: EnsoRegionData,

  manifest: EnsoManifest

): EnsoBoxplot[] {

  const boxplots: EnsoBoxplot[] = [];

  const whiskerIQR =

    manifest.chartConfig.whiskerIQR ?? 1.5;


  // Recorrer las fechas del pronostico.

  for (const date of manifest.forecastDates) {

    // Recorrer los modelos disponibles.

    for (const model of region.models) {

      const monthly = model.monthly.find(

        item => item.date === date

      );

      if (!monthly?.values.length) {

        continue;

      }

      const boxplot = calculateBoxplot(

        model.id,

        date,

        model.color,

        monthly.values,

        whiskerIQR

      );

      if (boxplot) {

        boxplots.push(boxplot);

      }

    }

  }

  return boxplots;

}


// ============================================================
// 3. CALCULAR PROMEDIO MULTIMODELO
// ============================================================

export function calculateMultimodel(

  boxplots: EnsoBoxplot[],

  forecastDates: string[],

  selectedModels?: ReadonlySet<string>

): EnsoMultimodelPoint[] {

  return forecastDates.map(date => {

    const available = boxplots.filter(

      box => box.date === date &&
        (selectedModels === undefined || selectedModels.has(box.model))

    );

    if (!available.length) {

      return {

        date,

        mean: null,

        modelCount: 0,

        memberCount: 0

      };

    }


    // ========================================================
    // TODOS LOS MODELOS TIENEN EL MISMO PESO
    // ========================================================

    const modelMeans = available.map(

      box => box.mean

    );

    const multimodelMean = mean(modelMeans)!;


    // Numero total de miembros disponibles.

    const memberCount = available.reduce(

      (total, box) => total + box.count,

      0

    );

    return {

      date,

      mean: multimodelMean,

      modelCount: available.length,

      memberCount

    };

  });

}


// Recalcular solamente el promedio, conservando cajas y escalas.
// Sin seleccion explicita se utilizan todos los modelos.
export function selectMultimodelStatistics(
  statistics: Record<EnsoRegionId, EnsoRegionStatistics>,
  forecastDates: string[],
  selectedModels?: ReadonlySet<string>
): Record<EnsoRegionId, EnsoRegionStatistics> {
  const update = (region: EnsoRegionStatistics): EnsoRegionStatistics => ({
    ...region,
    multimodel: calculateMultimodel(region.boxplots, forecastDates, selectedModels)
  });
  return { N12: update(statistics.N12), N34: update(statistics.N34) };
}


// ============================================================
// 4. CALCULAR LIMITES DEL EJE VERTICAL
// ============================================================

export function calculateYDomain(

  region: EnsoRegionData,

  boxplots: EnsoBoxplot[]

): { min: number; max: number } {

  const values: number[] = [];


  // Incluir umbrales originales.

  for (const threshold of region.thresholds) {

    if (Number.isFinite(threshold)) {

      values.push(threshold);

    }

  }


  // Incluir observaciones historicas.

  for (const observation of region.observations) {

    if (

      observation.value !== null &&

      Number.isFinite(observation.value)

    ) {

      values.push(observation.value);

    }

  }


  // Incluir extremos de todos los modelos.
  // No recortar valores atipicos.

  for (const box of boxplots) {

    values.push(box.min);

    values.push(box.max);

  }


  if (!values.length) {

    return {

      min: -3,

      max: 6

    };

  }

  const thresholdMin = region.thresholds[0];

  const thresholdMax =

    region.thresholds[region.thresholds.length - 1];

  const dataMin = Math.min(...values);

  const dataMax = Math.max(...values);


  // Mantener los limites originales si los datos
  // se encuentran dentro de ellos.

  let min = Number.isFinite(thresholdMin)

    ? Math.min(thresholdMin, dataMin < thresholdMin
        ? Math.floor(dataMin) : thresholdMin)

    : Math.floor(dataMin);

  let max = Number.isFinite(thresholdMax)

    ? Math.max(thresholdMax, dataMax > thresholdMax
        ? Math.ceil(dataMax) : thresholdMax)

    : Math.ceil(dataMax);


  // Evitar un eje sin amplitud.

  if (min === max) {

    min -= 1;

    max += 1;

  }

  return {

    min,

    max

  };

}


// ============================================================
// 5. CALCULAR ESTADISTICAS COMPLETAS DE UNA REGION
// ============================================================

export function calculateRegionStatistics(

  region: EnsoRegionData,

  manifest: EnsoManifest

): EnsoRegionStatistics {

  const boxplots = calculateRegionBoxplots(

    region,

    manifest

  );

  const multimodel = calculateMultimodel(

    boxplots,

    manifest.forecastDates

  );

  const domain = calculateYDomain(

    region,

    boxplots

  );

  return {

    id: region.id,

    name: region.name,

    observations: region.observations,

    boxplots,

    multimodel,

    thresholds: region.thresholds,

    backgroundColors: region.backgroundColors,

    yMin: domain.min,

    yMax: domain.max

  };

}


// ============================================================
// 6. PROCESAR LAS DOS REGIONES ENSO
// ============================================================

export function calculateEnsoStatistics(

  data: EnsoData

): Record<EnsoRegionId, EnsoRegionStatistics> {

  const N12 = calculateRegionStatistics(

    data.regions.N12,

    data.manifest

  );

  const N34 = calculateRegionStatistics(

    data.regions.N34,

    data.manifest

  );


  // ==========================================================
  // DIAGNOSTICO
  // ==========================================================

  console.log(

    'WAYRA ENSO - Boxplots Niño 1+2:',

    N12.boxplots.length

  );

  console.log(

    'WAYRA ENSO - Boxplots Niño 3.4:',

    N34.boxplots.length

  );

  console.log(

    'WAYRA ENSO - Escala Niño 1+2:',

    N12.yMin,

    N12.yMax

  );

  console.log(

    'WAYRA ENSO - Escala Niño 3.4:',

    N34.yMin,

    N34.yMax

  );

  console.table(

    N12.multimodel.map(item => ({

      region: 'N12',

      date: item.date,

      models: item.modelCount,

      members: item.memberCount,

      mean: item.mean

    }))

  );

  console.table(

    N34.multimodel.map(item => ({

      region: 'N34',

      date: item.date,

      models: item.modelCount,

      members: item.memberCount,

      mean: item.mean

    }))

  );

  return {

    N12,

    N34

  };

}


// ============================================================
// 7. POSICIONES DE LOS MESES HISTORICOS
// ============================================================

export function historicalPosition(

  index: number,

  manifest: EnsoManifest

): number {

  const count = manifest.historicalDates.length;

  if (!count) return 0;

  const fraction =

    manifest.chartConfig.historicalFraction;

  return (index + 0.5) * fraction / count;

}


// ============================================================
// 8. POSICIONES DE LOS MESES DE PRONOSTICO
// ============================================================

export function forecastPosition(

  index: number,

  manifest: EnsoManifest

): number {

  const count = manifest.forecastDates.length;

  if (!count) return 0;

  const historicalFraction =

    manifest.chartConfig.historicalFraction;

  const forecastFraction =

    manifest.chartConfig.forecastFraction;

  return historicalFraction +

    (index + 0.5) * forecastFraction / count;

}


// ============================================================
// 9. CALCULAR ESPACIADO ENTRE BOXPLOTS
// ============================================================

export function boxSpacing(

  manifest: EnsoManifest

): number {

  const forecastFraction =

    manifest.chartConfig.forecastFraction;

  const occupation =

    manifest.chartConfig.monthlyOccupation;

  const months = Math.max(

    manifest.forecastDates.length,

    1

  );

  const maxModels = Math.max(

    manifest.maxModels,

    1

  );

  return (

    forecastFraction /

    months

  ) * occupation / maxModels;

}


// ============================================================
// 10. ANCHO UNIFORME DE LOS BOXPLOTS
// ============================================================

export function boxWidth(

  manifest: EnsoManifest

): number {

  return boxSpacing(manifest) *

    manifest.chartConfig.relativeBoxWidth;

}


// ============================================================
// 11. POSICIONES DE LOS MODELOS POR MES
// ============================================================

export interface EnsoPositionedBoxplot

  extends EnsoBoxplot {

  x: number;

  width: number;

}


export function positionBoxplots(

  statistics: EnsoRegionStatistics,

  manifest: EnsoManifest,

  visibleModels?: ReadonlySet<string>

): EnsoPositionedBoxplot[] {

  const result: EnsoPositionedBoxplot[] = [];

  const spacing = boxSpacing(manifest);

  const width = boxWidth(manifest);

  const order = new Map(

    manifest.modelOrder.map(

      (model, index) => [model, index]

    )

  );


  manifest.forecastDates.forEach((date, monthIndex) => {

    const available = statistics.boxplots

      .filter(box =>

        box.date === date &&

        (!visibleModels || visibleModels.has(box.model))

      )

      .sort((a, b) =>

        (order.get(a.model) ?? Infinity) -

        (order.get(b.model) ?? Infinity)

      );


    const center = forecastPosition(

      monthIndex,

      manifest

    );

    const count = available.length;


    available.forEach((box, modelIndex) => {

      // Centrar los modelos disponibles en cada mes.
      // Mantener el mismo ancho en las dos regiones.

      const offset = (

        modelIndex - (count - 1) / 2

      ) * spacing;

      result.push({

        ...box,

        x: center + offset,

        width

      });

    });

  });

  return result;

}


// ============================================================
// 12. ETIQUETAS DE FECHAS EN ESPANOL
// ============================================================

export function formatEnsoDate(

  date: string

): string {

  const months = [

    'Ene', 'Feb', 'Mar', 'Abr',

    'May', 'Jun', 'Jul', 'Ago',

    'Sep', 'Oct', 'Nov', 'Dic'

  ];

  const year = date.substring(0, 4);

  const month = Number(date.substring(5, 7));

  if (month < 1 || month > 12) {

    return date;

  }

  return `${months[month - 1]}-${year.substring(2)}`;

}


// ============================================================
// 13. GENERAR RESUMEN CSV DEL MULTIMODELO
// ============================================================

export function generateMultimodelCSV(

  statistics: Record<EnsoRegionId, EnsoRegionStatistics>,

  period: string

): string {

  const lines: string[] = [

    'CI,REGION,FECHA,MODELOS,MIEMBROS,ANOMALIA_MME_C'

  ];

  const regions: EnsoRegionId[] = [

    'N12',

    'N34'

  ];

  for (const region of regions) {

    for (const point of statistics[region].multimodel) {

      lines.push([

        period,

        region,

        point.date,

        point.modelCount,

        point.memberCount,

        point.mean === null

          ? ''

          : point.mean.toFixed(4)

      ].join(','));

    }

  }

  return lines.join('\n');

}

// Bandas de incertidumbre: cada modelo disponible aporta peso 1/M.
export interface EnsoPlumePoint extends EnsoMultimodelPoint {
  min: number | null;
  p10: number | null;
  p25: number | null;
  p75: number | null;
  p90: number | null;
  max: number | null;
}

export function calculatePlume(
  region: EnsoRegionData,
  forecastDates: string[],
  selectedModels?: ReadonlySet<string>
): EnsoPlumePoint[] {
  return forecastDates.map(date => {
    const groups = region.models
      .filter(model => selectedModels === undefined || selectedModels.has(model.id))
      .map(model => (model.monthly.find(month => month.date === date)?.values ?? [])
        .filter(value => Number.isFinite(value)))
      .filter(values => values.length > 0);

    if (!groups.length) return {
      date, mean: null, modelCount: 0, memberCount: 0,
      min: null, p10: null, p25: null, p75: null, p90: null, max: null
    };

    // Distribución empírica ponderada: cada miembro pesa 1/(M*n_modelo).
    const weighted = groups.flatMap(values => values.map(value => ({
      value, weight: 1 / (groups.length * values.length)
    }))).sort((a, b) => a.value - b.value);

    const quantile = (p: number): number => {
      let cumulative = 0;
      for (const item of weighted) {
        cumulative += item.weight;
        if (cumulative + 1e-12 >= p) return item.value;
      }
      return weighted[weighted.length - 1].value;
    };

    return {
      date,
      mean: mean(groups.map(values => mean(values)!))!,
      modelCount: groups.length,
      memberCount: weighted.length,
      min: weighted[0].value,
      p10: quantile(0.10), p25: quantile(0.25),
      p75: quantile(0.75), p90: quantile(0.90),
      max: weighted[weighted.length - 1].value
    };
  });
}

export function generatePlumeCSV(
  data: EnsoData,
  selectedModels: ReadonlySet<string>,
  statistics: Record<EnsoRegionId, EnsoRegionStatistics>,
  averageMode: 'total' | 'selected'
): string {
  const rows = ['CI,REGION,FECHA,MODELOS_BANDAS,MIEMBROS_BANDAS,MIN,P10,P25,P75,P90,MAX,MME,MODELOS_MME,MIEMBROS_MME,TIPO_MME'];
  const format = (value: number | null): string => value === null ? '' : value.toFixed(4);
  for (const id of ['N12', 'N34'] as const) {
    const points = calculatePlume(data.regions[id], data.manifest.forecastDates, selectedModels);
    for (const point of points) {
      const average = statistics[id].multimodel.find(item => item.date === point.date);
      rows.push([data.manifest.period, id, point.date, point.modelCount, point.memberCount,
        ...[point.min, point.p10, point.p25, point.p75, point.p90, point.max, average?.mean ?? null].map(format),
        average?.modelCount ?? 0, average?.memberCount ?? 0, averageMode].join(','));
    }
  }
  return rows.join('\n');
}
