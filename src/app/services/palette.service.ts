import { Injectable } from '@angular/core';

export interface Palette {
  min: number;
  max: number;
  colors: string[];
}

// ============================================================
// WAYRA 2.0 - PALETAS METEOROLOGICAS
// ============================================================

const WIND = [
  '#244b89',
  '#246eaa',
  '#138eb0',
  '#0ba6a3',
  '#2ab478',
  '#65bf3c',
  '#afd02e',
  '#e4d42a',
  '#f5ae20',
  '#f17c19',
  '#e74c26',
  '#d52d35',
  '#b62458'
];

const PRECIPITATION = [
  '#ffffff',
  '#e8f5d0',
  '#b8e186',
  '#7fbc41',
  '#41ab5d',
  '#238b8e',
  '#225ea8',
  '#253494',
  '#54278f',
  '#980043'
];

const TEMPERATURE = [
  '#542788',
  '#2c7bb6',
  '#00a6ca',
  '#00ccbc',
  '#90eb9d',
  '#ffff8c',
  '#f9d057',
  '#f29e2e',
  '#e76818',
  '#d7191c',
  '#8b0000'
];

const HUMIDITY = [
  '#8c510a',
  '#bf812d',
  '#dfc27d',
  '#f6e8c3',
  '#f5f5f5',
  '#c7eae5',
  '#80cdc1',
  '#35978f',
  '#01665e',
  '#003c30'
];

// Presion atmosferica - visualizacion del APS

const PRESSURE = [
  '#08058a',
  '#2854c6',
  '#319de3',
  '#30d6f3',
  '#a0f6fa',
  '#effcf2',
  '#fffcc0',
  '#ffdc55',
  '#ffad00',
  '#ff4800',
  '#bd201d',
  '#bb5a9b',
  '#d89ddc',
  '#e7def5'
];

const ANOMALY = [
  '#053061',
  '#2166ac',
  '#4393c3',
  '#92c5de',
  '#d1e5f0',
  '#ffffff',
  '#fddbc7',
  '#f4a582',
  '#d6604d',
  '#b2182b',
  '#67001f'
];

const HUMIDITY_ANOMALY = [...ANOMALY].reverse();

const PP_ANOMALY = [
  '#8c2d04',
  '#cc4c02',
  '#ec7014',
  '#fe9929',
  '#fed98e',
  '#ffffff',
  '#c7e9c0',
  '#74c476',
  '#31a354',
  '#006d2c',
  '#00441b'
];

// ============================================================
// SERVICIO DE PALETAS
// ============================================================

@Injectable({
  providedIn: 'root'
})
export class PaletteService {

  private rgbCache = new Map<
    string,
    [number, number, number]
  >();

  // ==========================================================
  // DEFINICION DE RANGOS
  // ==========================================================

  getPalette(
    variable: string,
    type: string = 'forecast',
    level: number | null = null
  ): Palette {

    const name = variable.toLowerCase();

    const anomaly = type === 'anom';

    const surface = level === null;

    // --------------------------------------------------------
    // MAGNITUD DEL VIENTO
    // --------------------------------------------------------

    if (['wind_speed', 'wind', 'ws'].includes(name)) {

      if (surface) {

        return this.palette(
          0,
          anomaly ? 10 : 12,
          WIND
        );

      }

      return this.palette(
        0,
        anomaly ? 15 : this.windLimit(level),
        WIND
      );

    }

    // --------------------------------------------------------
    // VIENTO ZONAL
    // --------------------------------------------------------

    if (['u', 'u10', 'ua10'].includes(name)) {

      let limit: number;

      if (surface) {

        limit = anomaly ? 5 : 10;

      } else {

        limit = anomaly ? 15 : this.windLimit(level);

      }

      return this.palette(
        -limit,
        limit,
        ANOMALY
      );

    }

    // --------------------------------------------------------
    // VIENTO MERIDIONAL
    // --------------------------------------------------------

    if (['v', 'v10', 'va10'].includes(name)) {

      let limit: number;

      if (surface) {

        limit = anomaly ? 5 : 10;

      } else {

        limit = anomaly ? 5 : 12;

      }

      return this.palette(
        -limit,
        limit,
        ANOMALY
      );

    }

    // --------------------------------------------------------
    // TEMPERATURA SUPERFICIAL DEL MAR
    // --------------------------------------------------------

    if (['sst', 'ssta'].includes(name)) {

      return anomaly || name === 'ssta'
        ? this.palette(-4, 4, ANOMALY)
        : this.palette(-2, 32, TEMPERATURE);

    }

    // --------------------------------------------------------
    // TEMPERATURA DEL AIRE
    // --------------------------------------------------------

    if (['t', 't2m', 'temperature'].includes(name)) {

      return anomaly
        ? this.palette(-5, 5, ANOMALY)
        : this.palette(-40, 45, TEMPERATURE);

    }

    // --------------------------------------------------------
    // TEMPERATURA MAXIMA
    // --------------------------------------------------------

    if (['mx2t24', 'mx2t24a', 'tmax'].includes(name)) {

      return anomaly || name === 'mx2t24a'
        ? this.palette(-5, 5, ANOMALY)
        : this.palette(-10, 45, TEMPERATURE);

    }

    // --------------------------------------------------------
    // TEMPERATURA MINIMA
    // --------------------------------------------------------

    if (['mn2t24', 'mn2t24a', 'tmin'].includes(name)) {

      return anomaly || name === 'mn2t24a'
        ? this.palette(-5, 5, ANOMALY)
        : this.palette(-30, 35, TEMPERATURE);

    }

    // --------------------------------------------------------
    // HUMEDAD RELATIVA
    // --------------------------------------------------------

    if (['rh', 'r', 'relative_humidity'].includes(name)) {

      return anomaly
        ? this.palette(-30, 30, HUMIDITY_ANOMALY)
        : this.palette(0, 100, HUMIDITY);

    }

    // --------------------------------------------------------
    // HUMEDAD ESPECIFICA
    // --------------------------------------------------------

    if (['q', 'sh', 'specific_humidity'].includes(name)) {

      return anomaly
        ? this.palette(-5, 5, PP_ANOMALY)
        : this.palette(0, 20, HUMIDITY);

    }

    // --------------------------------------------------------
    // PRESION A NIVEL DEL MAR
    // --------------------------------------------------------

    if (['msl', 'msla', 'mslp', 'prmsl'].includes(name)) {

      return anomaly || name === 'msla'
        ? this.palette(-4, 4, ANOMALY)
        : this.palette(1004, 1028, PRESSURE);

    }

    // --------------------------------------------------------
    // PRECIPITACION
    // --------------------------------------------------------

    if (
      [
        'tp',
        'tprate',
        'tpara',
        'pr',
        'precipitation'
      ].includes(name)
    ) {

      return anomaly || name === 'tpara'
        ? this.palette(-200, 200, PP_ANOMALY)
        : this.palette(0, 500, PRECIPITATION);

    }

    // --------------------------------------------------------
    // PALETA POR DEFECTO
    // --------------------------------------------------------

    return anomaly
      ? this.palette(-5, 5, ANOMALY)
      : this.palette(0, 100, WIND);

  }

  // ==========================================================
  // LIMITE DEL VIENTO SEGUN NIVEL DE PRESION
  // ==========================================================

  private windLimit(level: number | null): number {

    if (level === null) return 12;

    if (level <= 300) return 75;

    if (level <= 700) return 45;

    return 30;

  }

  // ==========================================================
  // CREAR PALETA
  // ==========================================================

  private palette(
    min: number,
    max: number,
    colors: string[]
  ): Palette {

    return {
      min,
      max,
      colors: [...colors]
    };

  }

  // ==========================================================
  // CONVERTIR HEXADECIMAL A RGB
  // ==========================================================

  private hexToRgb(
    hex: string
  ): [number, number, number] {

    const cached = this.rgbCache.get(hex);

    if (cached) return cached;

    const value = parseInt(
      hex.replace('#', ''),
      16
    );

    const rgb: [number, number, number] = [
      (value >> 16) & 255,
      (value >> 8) & 255,
      value & 255
    ];

    this.rgbCache.set(hex, rgb);

    return rgb;

  }

  // ==========================================================
  // INTERPOLACION DE COLORES
  // ==========================================================

  fillColors(values: Float32Array, palette: Palette, out: Uint8ClampedArray): void {
    const {min,max,colors} = palette;
    const rgb = colors.map(c => this.hexToRgb(c));
    if (rgb.length < 2 || max <= min) { out.fill(0); return; }
    for (let i=0; i<values.length; i++) {
      const k=i*4, value=values[i];
      if (!Number.isFinite(value)) { out[k]=out[k+1]=out[k+2]=out[k+3]=0; continue; }
      const pos=Math.max(0,Math.min(1,(value-min)/(max-min)))*(rgb.length-1);
      const j=Math.floor(pos), f=pos-j, c=rgb[j], d=rgb[Math.min(j+1,rgb.length-1)];
      out[k]=Math.round(c[0]+(d[0]-c[0])*f);
      out[k+1]=Math.round(c[1]+(d[1]-c[1])*f);
      out[k+2]=Math.round(c[2]+(d[2]-c[2])*f);
      out[k+3]=255;
    }
  }

  getColor(
    value: number,
    palette: Palette
  ): [number, number, number, number] {

    if (!Number.isFinite(value)) {

      return [0, 0, 0, 0];

    }

    const { min, max, colors } = palette;

    if (colors.length < 2 || max <= min) {

      return [0, 0, 0, 0];

    }

    // Los valores fuera del rango conservan el color extremo.
    // No se eliminan ni se modifican los datos originales.

    const normalized = Math.max(
      0,
      Math.min(
        1,
        (value - min) / (max - min)
      )
    );

    const position = normalized * (colors.length - 1);

    const i = Math.floor(position);

    const j = Math.min(
      i + 1,
      colors.length - 1
    );

    const fraction = position - i;

    const c1 = this.hexToRgb(colors[i]);

    const c2 = this.hexToRgb(colors[j]);

    return [

      Math.round(
        c1[0] + (c2[0] - c1[0]) * fraction
      ),

      Math.round(
        c1[1] + (c2[1] - c1[1]) * fraction
      ),

      Math.round(
        c1[2] + (c2[2] - c1[2]) * fraction
      ),

      255

    ];

  }

}
