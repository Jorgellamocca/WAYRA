import { Injectable } from '@angular/core';

export interface Palette {
  min: number;
  max: number;
  colors: string[];
}

@Injectable({
  providedIn: 'root'
})
export class PaletteService {

  // ==================================================
  // PALETAS METEOROLÓGICAS
  // ==================================================

  private readonly WIND = [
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

  private readonly PRECIPITATION = [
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

  private readonly TEMPERATURE = [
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

  private readonly HUMIDITY = [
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

  private readonly PRESSURE = [
    '#542788',
    '#2c7bb6',
    '#abd9e9',
    '#e0f3f8',
    '#ffffbf',
    '#fee090',
    '#fdae61',
    '#f46d43',
    '#d73027'
  ];

  private readonly ANOMALY = [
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

  private readonly PP_ANOMALY = [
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

  // ==================================================
  // SELECCIÓN DE PALETA
  // ==================================================

  getPalette(
    variable: string,
    type: string = 'forecast',
    level: number | null = null
  ): Palette {

    const anomaly = type === 'anom';

    // ------------------------------------------------
    // MAGNITUD DEL VIENTO
    // ------------------------------------------------

    if (
      ['wind', 'wind_speed', 'ws'].includes(variable)
    ) {

      let max = 30;

      if (level !== null) {

        if (level <= 300) {
          max = 75;
        } else if (level <= 700) {
          max = 45;
        }

      }

      return {
        min: 0,
        max: anomaly ? 15 : max,
        colors: this.WIND
      };

    }

    // ------------------------------------------------
    // PRECIPITACIÓN
    // ------------------------------------------------

    if (
      ['tp', 'tprate', 'tpara'].includes(variable)
    ) {

      if (anomaly || variable === 'tpara') {

        return {
          min: -200,
          max: 200,
          colors: this.PP_ANOMALY
        };

      }

      return {
        min: 0,
        max: 500,
        colors: this.PRECIPITATION
      };

    }

    // ------------------------------------------------
    // TEMPERATURA SUPERFICIAL DEL MAR
    // ------------------------------------------------

    if (['sst', 'ssta'].includes(variable)) {

      if (anomaly || variable === 'ssta') {

        return {
          min: -4,
          max: 4,
          colors: this.ANOMALY
        };

      }

      return {
        min: -2,
        max: 32,
        colors: this.TEMPERATURE
      };

    }

    // ------------------------------------------------
    // TEMPERATURA DEL AIRE
    // ------------------------------------------------

    if (
      [
        't',
        't2m',
        'mx2t24',
        'mn2t24',
        'mx2t24a',
        'mn2t24a'
      ].includes(variable)
    ) {

      if (
        anomaly ||
        variable.endsWith('a')
      ) {

        return {
          min: -5,
          max: 5,
          colors: this.ANOMALY
        };

      }

      return {
        min: -40,
        max: 45,
        colors: this.TEMPERATURE
      };

    }

    // ------------------------------------------------
    // HUMEDAD RELATIVA
    // ------------------------------------------------

    if (['rh', 'r'].includes(variable)) {

      if (anomaly) {

        return {
          min: -30,
          max: 30,
          colors: this.ANOMALY
        };

      }

      return {
        min: 0,
        max: 100,
        colors: this.HUMIDITY
      };

    }

    // ------------------------------------------------
    // HUMEDAD ESPECÍFICA
    // ------------------------------------------------

    if (['q', 'sh'].includes(variable)) {

      if (anomaly) {

        return {
          min: -5,
          max: 5,
          colors: this.ANOMALY
        };

      }

      return {
        min: 0,
        max: 20,
        colors: this.HUMIDITY
      };

    }

    // ------------------------------------------------
    // PRESIÓN A NIVEL DEL MAR
    // ------------------------------------------------

    if (['msl', 'msla'].includes(variable)) {

      if (anomaly || variable === 'msla') {

        return {
          min: -10,
          max: 10,
          colors: this.ANOMALY
        };

      }

      return {
        min: 980,
        max: 1040,
        colors: this.PRESSURE
      };

    }

    // ------------------------------------------------
    // COMPONENTES U Y V
    // ------------------------------------------------

    if (
      [
        'u',
        'v',
        'u10',
        'v10',
        'ua10',
        'va10'
      ].includes(variable)
    ) {

      let max = 30;

      if (level !== null) {

        if (level <= 300) {
          max = 75;
        } else if (level <= 700) {
          max = 45;
        }

      }

      if (
        anomaly ||
        variable === 'ua10' ||
        variable === 'va10'
      ) {
        max = 15;
      }

      return {
        min: -max,
        max: max,
        colors: this.ANOMALY
      };

    }

    // ------------------------------------------------
    // PALETA GENERAL
    // ------------------------------------------------

    return {
      min: anomaly ? -10 : 0,
      max: anomaly ? 10 : 100,
      colors: anomaly
        ? this.ANOMALY
        : this.WIND
    };

  }

  // ==================================================
  // CONVERTIR HEXADECIMAL A RGB
  // ==================================================

  private colorCache = new Map<
    string,
    [number, number, number]
  >();

  private hexToRgb(
    hex: string
  ): [number, number, number] {

    const cached = this.colorCache.get(hex);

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

    this.colorCache.set(hex, rgb);

    return rgb;

  }

  // ==================================================
  // INTERPOLACIÓN DE COLORES
  // ==================================================

  getColor(
    value: number,
    palette: Palette
  ): [number, number, number, number] {

    if (!Number.isFinite(value)) {

      return [0, 0, 0, 0];

    }

    const { min, max, colors } = palette;

    if (max <= min || colors.length < 2) {

      return [0, 0, 0, 0];

    }

    const t = Math.max(

      0,

      Math.min(
        1,
        (value - min) / (max - min)
      )

    );

    const position = t * (colors.length - 1);

    const i = Math.floor(position);

    const j = Math.min(
      i + 1,
      colors.length - 1
    );

    const fraction = position - i;

    const a = this.hexToRgb(colors[i]);

    const b = this.hexToRgb(colors[j]);

    return [

      Math.round(
        a[0] + (b[0] - a[0]) * fraction
      ),

      Math.round(
        a[1] + (b[1] - a[1]) * fraction
      ),

      Math.round(
        a[2] + (b[2] - a[2]) * fraction
      ),

      255

    ];

  }

}