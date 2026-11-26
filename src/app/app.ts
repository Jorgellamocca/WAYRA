import {
  Component,
  AfterViewInit,
  OnDestroy,
  ElementRef,
  ViewChild,
  NgZone,
  inject,
  signal,
  computed
} from '@angular/core';

import { DecimalPipe } from '@angular/common';

import * as THREE from 'three';

import {
  OrbitControls
} from 'three/addons/controls/OrbitControls.js';

import { mesh } from 'topojson-client';
import { geoPath, geoEquirectangular } from 'd3-geo';

import {
  ClimateDataService,
  ClimateDataset,
  ClimateField
} from './services/climate-data.service';

import {
  PaletteService
} from './services/palette.service';

import {
  WindEngine,
  WindConfig
} from './engines/wind-engine';


@Component({
  selector: 'app-root',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})

export class App implements AfterViewInit, OnDestroy {

  @ViewChild('viewer', { static: true })
  viewer!: ElementRef<HTMLDivElement>;

  private zone = inject(NgZone);
  private climate = inject(ClimateDataService);
  private palettes = inject(PaletteService);

  // ==================================================
  // THREE.JS
  // ==================================================

  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private controls!: OrbitControls;

  private earth = new THREE.Group();

  private surface!: THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >;

  private texture?: THREE.CanvasTexture;
  private observer!: ResizeObserver;

  private borders: number[][][] = [];

  private frame = 0;
  private destroyed = false;
  private requestId = 0;
  private lastTime = 0;

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private currentField?: ClimateField;

  private customRanges = new Map<
    string,
    { min: number; max: number }
  >();

  // ==================================================
  // PERIODO OPERATIVO
  // ==================================================

  period = signal('');

  private readonly monthNames = [
    'ENE', 'FEB', 'MAR', 'ABR',
    'MAY', 'JUN', 'JUL', 'AGO',
    'SEP', 'OCT', 'NOV', 'DIC'
  ];

  // ==================================================
  // MOTOR DE VIENTO
  // ==================================================

  private windEngine = new WindEngine();

  windEnabled = signal(true);
  windAutoDensity = signal(true);

  windDensity = signal(2500);
  windSpacing = signal(25);
  windWidth = signal(2.2);
  windTail = signal(12);
  windSpeed = signal(0.5);
  windLength = signal(28);
  windOpacity = signal(1);

  particleCount = signal(0);

  private lastCountUpdate = 0;

  // ==================================================
  // ESTADO GENERAL
  // ==================================================

  mode = signal<'2D' | '3D'>('3D');

  status = signal('Inicializando WAYRA...');

  loading = signal(false);

  models = signal<string[]>([]);
  datasets = signal<ClimateDataset[]>([]);

  model = signal('mme');

  family = signal('flx');
  type = signal('forecast');

  variable = signal('wind_speed');

  month = signal(1);
  level = signal<number | null>(null);

  opacity = signal(0.95);

  minimum = signal(0);
  maximum = signal(30);

  colors = signal<string[]>([]);

  showBorders = signal(true);

  cursorText = signal('');

  fieldName = signal('Magnitud del viento');
  units = signal('m/s');

  fieldStats = signal('');

  playing = signal(false);

  private playTimer?: ReturnType<typeof setInterval>;

  // ==================================================
  // FECHAS DINÁMICAS DEL PRONÓSTICO
  // ==================================================

  forecastDate(lead: number): Date {

    const period = this.period();

    if (!/^\d{4}(0[1-9]|1[0-2])$/.test(period)) {
      return new Date(NaN);
    }

    const year = Number(period.substring(0, 4));
    const month = Number(period.substring(4, 6));

    return new Date(year, month - 1 + lead, 1);

  }

  forecastMonth(lead: number): string {

    if (!this.period()) return '';

    const date = this.forecastDate(lead);

    return this.monthNames[date.getMonth()] ?? '';

  }

  forecastYear(lead: number): number | string {

    if (!this.period()) return '';

    return this.forecastDate(lead).getFullYear();

  }

  forecastLabel(lead: number): string {

    if (!this.period()) return '';

    const label = this.forecastDate(lead)
      .toLocaleDateString('es-PE', {
        month: 'long',
        year: 'numeric'
      });

    return label.charAt(0).toUpperCase() +
           label.slice(1);

  }

  initializationLabel(): string {

    if (!this.period()) return 'Cargando...';

    return this.forecastLabel(0);

  }

  // ==================================================
  // VARIABLES DISPONIBLES
  // ==================================================

  availableVariables = computed(() => {

    const fields = this.datasets().filter(d =>

      d.model === this.model() &&
      d.family === this.family() &&
      d.type === this.type()

    );

    const [uName, vName] = this.windVariables();

    const u = fields.find(d => d.variable === uName);
    const v = fields.find(d => d.variable === vName);

    const result: ClimateDataset[] = [];

    // Magnitud del viento calculada desde U y V.

    if (u && v) {

      const commonFiles = u.files.filter(f =>

        v.files.some(g =>
          g.month === f.month &&
          g.level === f.level
        )

      );

      if (commonFiles.length > 0) {

        const wind: ClimateDataset = {

          ...u,

          variable: 'wind_speed',

          name: this.type() === 'anom'
            ? 'Magnitud de anomalía vectorial'
            : 'Magnitud del viento',

          units: 'm/s',

          months: [...new Set(
            commonFiles.map(f => f.month)
          )],

          levels: [...new Set(
            commonFiles
              .map(f => f.level)
              .filter((l): l is number => l !== null)
          )],

          files: commonFiles

        };

        result.push(wind);

        result.push(...fields);

        result.push({

          ...wind,

          variable: 'none',

          name: 'Solo estelas de viento',

          units: ''

        });

      } else {

        result.push(...fields);

      }

    } else {

      result.push(...fields);

    }

    // Orden meteorológico de los botones.

    const order = [

      'wind_speed',

      'u10', 'ua10', 'u',

      'v10', 'va10', 'v',

      'sst', 'ssta',

      't', 't2m',

      'mx2t24', 'mx2t24a',

      'mn2t24', 'mn2t24a',

      'rh', 'r',

      'q', 'sh',

      'msl', 'msla',

      'tp', 'tprate', 'tpara',

      'none'

    ];

    const rank = (name: string): number => {

      const index = order.indexOf(name);

      return index < 0
        ? order.length - 1
        : index;

    };

    return result.sort(
      (a, b) => rank(a.variable) - rank(b.variable)
    );

  });

  selectedDataset = computed(() =>

    this.availableVariables().find(
      d => d.variable === this.variable()
    )

  );

  availableLevels = computed(() =>

    [...(this.selectedDataset()?.levels ?? [])]
      .sort((a, b) => b - a)

  );

  availableMonths = computed(() => {

    const dataset = this.selectedDataset();

    if (!dataset) return [];

    return [...new Set(

      dataset.files

        .filter(f => f.level === this.level())

        .map(f => f.month)

    )].sort((a, b) => a - b);

  });

  legendGradient = computed(() =>

    `linear-gradient(to right, ${
      this.colors().join(',')
    })`

  );

  legendTicks = computed(() => {

    const min = this.minimum();
    const max = this.maximum();

    return Array.from(

      { length: 5 },

      (_, i) => Number(
        (min + (max - min) * i / 4).toFixed(2)
      )

    );

  });

  // ==================================================
  // INICIALIZACIÓN
  // ==================================================

  ngAfterViewInit(): void {

    this.zone.runOutsideAngular(() => {

      this.initialize();

      this.frame = requestAnimationFrame(
        this.animate
      );

    });

    void this.loadInitialData();

  }

  private initialize(): void {

    const container = this.viewer.nativeElement;

    this.scene = new THREE.Scene();

    this.scene.background =
      new THREE.Color('#07111f');

    this.camera = new THREE.PerspectiveCamera(

      42,

      container.clientWidth /
      Math.max(container.clientHeight, 1),

      0.01,

      100

    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: true
    });

    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, 2)
    );

    this.renderer.setSize(
      container.clientWidth,
      container.clientHeight
    );

    this.renderer.domElement.style.display = 'block';

    container.appendChild(
      this.renderer.domElement
    );

    this.controls = new OrbitControls(

      this.camera,

      this.renderer.domElement

    );

    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;

    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 20;

    this.scene.add(this.earth);

    this.scene.add(this.windEngine.mesh);

    this.createGeometry();

    this.resetView();

    this.updateWindProjection();

    this.observer = new ResizeObserver(
      () => this.resize()
    );

    this.observer.observe(container);

    this.renderer.domElement.addEventListener(
      'pointermove',
      this.onPointerMove
    );

    this.renderer.domElement.addEventListener(
      'pointerleave',
      this.onPointerLeave
    );

  }

  // ==================================================
  // CARGAR DATOS OPERATIVOS
  // ==================================================

  private async loadInitialData(): Promise<void> {

    try {

      this.status.set('Cargando cartografía...');

      const response = await fetch(
        'maps/countries.json'
      );

      if (!response.ok) {

        throw new Error(
          'No se encontró countries.json'
        );

      }

      const topology = await response.json();

      if (this.destroyed) return;

      this.borders = mesh(

        topology,

        topology.objects.countries

      ).coordinates;

      this.updateTexture();

      this.status.set(
        'Cargando pronóstico operativo...'
      );

      // El servicio determina el periodo disponible.

      const manifest =
        await this.climate.loadManifest();

      if (this.destroyed) return;

      // Fecha dinámica desde manifest.json.

      if (
        !/^\d{4}(0[1-9]|1[0-2])$/.test(
          manifest.period
        )
      ) {

        throw new Error(
          'Periodo incorrecto en manifest.json'
        );

      }

      this.period.set(manifest.period);

      // Orden de presentación de modelos.

      const modelOrder = [

        'bom',

        'cmcc',

        'dwd',

        'eccc',

        'ecmwf',

        'meteo-france',

        'ukmo',

        'mme'

      ];

      const availableModels = modelOrder.filter(

        m => manifest.models.includes(m)

      );

      // Incorporar únicamente modelos disponibles.

      if (!availableModels.length) {

        throw new Error(
          'No hay modelos disponibles'
        );

      }

      this.models.set(availableModels);

      this.datasets.set(manifest.datasets);

      // Priorizar el ensamble multimodelo.

      this.model.set(

        availableModels.includes('mme')

          ? 'mme'

          : availableModels[0]

      );

      console.log(
        'WAYRA - Periodo operativo:',
        this.period()
      );

      console.log(
        'WAYRA - Modelos:',
        this.models()
      );

      console.log(
        'WAYRA - Inicialización:',
        this.initializationLabel()
      );

      for (let lead = 1; lead <= 6; lead++) {

        console.log(

          `L0${lead}:`,

          this.forecastLabel(lead)

        );

      }

      await this.updateSelection();

    } catch (error) {

      if (this.destroyed) return;

      this.status.set(String(error));

      console.error(error);

    }

  }

  // ==================================================
  // COORDENADAS GEOGRÁFICAS
  // ==================================================

  private lonLatToVector(

    lon: number,

    lat: number,

    radius = 1

  ): THREE.Vector3 {

    const phi = lat * Math.PI / 180;
    const theta = lon * Math.PI / 180;

    return new THREE.Vector3(

      radius * Math.cos(phi) * Math.cos(theta),

      radius * Math.sin(phi),

      -radius * Math.cos(phi) * Math.sin(theta)

    );

  }

  // ==================================================
  // PROYECCIÓN GEOGRÁFICA A PANTALLA
  // ==================================================

  private projectPoint(

    lon: number,

    lat: number

  ): { x: number; y: number } | null {

    const width =
      this.viewer.nativeElement.clientWidth;

    const height =
      this.viewer.nativeElement.clientHeight;

    let point: THREE.Vector3;

    if (this.mode() === '3D') {

      point = this.lonLatToVector(lon, lat);

      const towardCamera = this.camera.position

        .clone()

        .sub(point);

      if (point.dot(towardCamera) <= 0) {

        return null;

      }

    } else {

      lon = ((lon % 360) + 360) % 360;

      point = new THREE.Vector3(

        lon / 360 * 4 - 2,

        lat / 90,

        0

      );

    }

    point.project(this.camera);

    if (point.z < -1 || point.z > 1) {

      return null;

    }

    return {

      x: (point.x + 1) * width / 2,

      y: (1 - point.y) * height / 2

    };

  }

  // ==================================================
  // PANTALLA A COORDENADAS GEOGRÁFICAS
  // ==================================================

  private inversePoint(

    x: number,

    y: number

  ): { lon: number; lat: number } | null {

    const width =
      this.viewer.nativeElement.clientWidth;

    const height =
      this.viewer.nativeElement.clientHeight;

    if (!width || !height || !this.surface) {

      return null;

    }

    this.pointer.set(

      x / width * 2 - 1,

      1 - y / height * 2

    );

    this.raycaster.setFromCamera(

      this.pointer,

      this.camera

    );

    const point = new THREE.Vector3();

    if (this.mode() === '3D') {

      const sphere = new THREE.Sphere(

        new THREE.Vector3(0, 0, 0),

        1

      );

      const hit = this.raycaster.ray.intersectSphere(

        sphere,

        point

      );

      if (!hit) return null;

      const lat = Math.asin(

        THREE.MathUtils.clamp(

          point.y / point.length(),

          -1,

          1

        )

      ) * 180 / Math.PI;

      const lon = Math.atan2(

        -point.z,

        point.x

      ) * 180 / Math.PI;

      return {

        lon: ((lon % 360) + 360) % 360,

        lat

      };

    }

    const plane = new THREE.Plane(

      new THREE.Vector3(0, 0, 1),

      0

    );

    const hit = this.raycaster.ray.intersectPlane(

      plane,

      point

    );

    if (!hit) return null;

    if (

      Math.abs(point.x) > 2 ||

      Math.abs(point.y) > 1

    ) return null;

    return {

      lon: (point.x / 4 + 0.5) * 360,

      lat: point.y * 90

    };

  }

  // ==================================================
  // PROYECCIÓN DEL MOTOR DE VIENTO
  // ==================================================

  private updateWindProjection(): void {

    const width =
      this.viewer.nativeElement.clientWidth;

    const height =
      this.viewer.nativeElement.clientHeight;

    if (!width || !height) return;

    let visibleArea = 0;

    const samples = 10;

    for (let j = 0; j < samples; j++) {

      for (let i = 0; i < samples; i++) {

        const x = (i + 0.5) * width / samples;

        const y = (j + 0.5) * height / samples;

        if (this.inversePoint(x, y)) {

          visibleArea++;

        }

      }

    }

    visibleArea =

      visibleArea /

      (samples * samples) *

      width * height;

    this.windEngine.setProjection({

      width,

      height,

      visibleArea,

      project: (lon, lat) =>

        this.projectPoint(lon, lat),

      inverse: (x, y) =>

        this.inversePoint(x, y)

    });

  }

  // ==================================================
  // GLOBO 3D Y MAPA 2D
  // ==================================================

  private createGeometry(): void {

    this.clearEarth();

    let geometry: THREE.BufferGeometry;

    if (this.mode() === '3D') {

      geometry = new THREE.SphereGeometry(

        1,

        128,

        64

      );

      const uv = geometry.getAttribute('uv');

      for (let i = 0; i < uv.count; i++) {

        uv.setX(i, uv.getX(i) + 0.5);

      }

      uv.needsUpdate = true;

    } else {

      geometry = new THREE.PlaneGeometry(4, 2);

    }

    this.surface = new THREE.Mesh(

      geometry,

      new THREE.MeshBasicMaterial({

        color: '#ffffff'

      })

    );

    this.earth.add(this.surface);

    this.updateTexture();

  }

  // ==================================================
  // TEXTURA METEOROLÓGICA
  // ==================================================

  private updateTexture(): void {

    if (!this.surface) return;

    const width = 2048;
    const height = 1024;

    const canvas = document.createElement('canvas');

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#16374b';

    ctx.fillRect(0, 0, width, height);

    // ------------------------------------------------
    // CAMPO METEOROLÓGICO
    // ------------------------------------------------

    if (

      this.currentField &&

      this.variable() !== 'none' &&

      this.colors().length >= 2

    ) {

      const field = this.currentField;

      const nx = field.dataset.grid.nx;
      const ny = field.dataset.grid.ny;

      const raster = document.createElement('canvas');

      raster.width = nx;
      raster.height = ny;

      const rasterCtx = raster.getContext('2d')!;

      const image = rasterCtx.createImageData(nx, ny);

      const palette = {

        min: this.minimum(),

        max: this.maximum(),

        colors: this.colors()

      };

      for (let i = 0; i < field.values.length; i++) {

        const rgba = this.palettes.getColor(

          field.values[i],

          palette

        );

        image.data.set(rgba, i * 4);

      }

      rasterCtx.putImageData(image, 0, 0);

      ctx.globalAlpha = this.opacity();

      ctx.imageSmoothingEnabled = true;

      ctx.imageSmoothingQuality = 'high';

      ctx.drawImage(

        raster,

        0, 0,

        width, height

      );

      ctx.globalAlpha = 1;

    }

    // ------------------------------------------------
    // CUADRÍCULA GEOGRÁFICA
    // ------------------------------------------------

    ctx.strokeStyle = 'rgba(220,235,245,0.15)';

    ctx.lineWidth = 0.8;

    for (let x = 0; x <= width; x += width / 12) {

      ctx.beginPath();

      ctx.moveTo(x, 0);

      ctx.lineTo(x, height);

      ctx.stroke();

    }

    for (let y = 0; y <= height; y += height / 6) {

      ctx.beginPath();

      ctx.moveTo(0, y);

      ctx.lineTo(width, y);

      ctx.stroke();

    }

    // ------------------------------------------------
    // FRONTERAS Y COSTAS
    // ------------------------------------------------

    if (this.showBorders()) {

      const projection = geoEquirectangular()

        .rotate([-180, 0])

        .scale(width / (2 * Math.PI))

        .translate([width / 2, height / 2])

        .precision(0.1);

      const path = geoPath(projection, ctx);

      ctx.beginPath();

      path({

        type: 'MultiLineString',

        coordinates: this.borders

      });

      ctx.strokeStyle = 'rgba(15,25,35,0.85)';

      ctx.lineWidth = 1.5;

      ctx.stroke();

      ctx.strokeStyle = 'rgba(235,245,250,0.8)';

      ctx.lineWidth = 0.6;

      ctx.stroke();

    }

    // ------------------------------------------------
    // TEXTURA THREE.JS
    // ------------------------------------------------

    const texture = new THREE.CanvasTexture(canvas);

    texture.colorSpace = THREE.SRGBColorSpace;

    texture.wrapS = THREE.RepeatWrapping;

    texture.minFilter = THREE.LinearFilter;

    texture.magFilter = THREE.LinearFilter;

    texture.generateMipmaps = false;

    const old = this.texture;

    this.texture = texture;

    this.surface.material.map = texture;

    this.surface.material.needsUpdate = true;

    old?.dispose();

  }

  // ==================================================
  // SELECCIÓN DE VARIABLES
  // ==================================================

  private async updateSelection(): Promise<void> {

    const variables = this.availableVariables();

    if (!variables.length) {

      ++this.requestId;

      this.currentField = undefined;

      this.windEngine.clearData();

      this.loading.set(false);

      this.fieldStats.set('');

      this.cursorText.set('');

      this.status.set('No hay variables disponibles');

      this.updateTexture();

      return;

    }

    if (!variables.some(

      d => d.variable === this.variable()

    )) {

      this.variable.set(

        variables.find(

          d => d.variable === 'wind_speed'

        )?.variable ?? variables[0].variable

      );

    }

    const dataset = this.selectedDataset();

    if (!dataset) return;

    // Seleccionar nivel atmosférico.

    if (dataset.levels.length) {

      if (

        this.level() === null ||

        !dataset.levels.includes(this.level()!)

      ) {

        this.level.set(

          dataset.levels.includes(850)

            ? 850

            : dataset.levels[0]

        );

      }

    } else {

      this.level.set(null);

    }

    // Seleccionar horizonte disponible.

    const months = this.availableMonths();

    if (!months.length) {

      ++this.requestId;

      this.currentField = undefined;

      this.windEngine.clearData();

      this.loading.set(false);

      this.fieldStats.set('');

      this.cursorText.set('');

      this.status.set(
        'No hay meses disponibles para este nivel'
      );

      this.updateTexture();

      return;

    }

    if (!months.includes(this.month())) {

      this.month.set(months[0]);

    }

    this.configurePalette();

    await this.loadField();

  }

  // ==================================================
  // PALETAS POR VARIABLE Y NIVEL
  // ==================================================

  private rangeKey(): string {

    return [

      this.family(),

      this.type(),

      this.variable(),

      this.level() ?? 'surface'

    ].join('/');

  }

  private configurePalette(): void {

    const palette = this.palettes.getPalette(

      this.variable(),

      this.type(),

      this.level()

    );

    const saved = this.customRanges.get(

      this.rangeKey()

    );

    this.colors.set(palette.colors);

    this.minimum.set(saved?.min ?? palette.min);

    this.maximum.set(saved?.max ?? palette.max);

  }

  // ==================================================
  // COMPONENTES U Y V
  // ==================================================

  private windVariables(): [string, string] {

    if (this.family() === 'pgb') {

      return ['u', 'v'];

    }

    return this.type() === 'anom'

      ? ['ua10', 'va10']

      : ['u10', 'v10'];

  }

  private async loadWindFields():

    Promise<[ClimateField, ClimateField] | null> {

    const [uName, vName] = this.windVariables();

    const fields = this.datasets().filter(d =>

      d.model === this.model() &&

      d.family === this.family() &&

      d.type === this.type()

    );

    const hasField = (name: string): boolean =>

      fields.some(d =>

        d.variable === name &&

        d.files.some(f =>

          f.month === this.month() &&

          f.level === this.level()

        )

      );

    if (!hasField(uName) || !hasField(vName)) {

      return null;

    }

    return Promise.all([

      this.climate.loadField(

        this.model(),

        this.family(),

        this.type(),

        uName,

        this.month(),

        this.level()

      ),

      this.climate.loadField(

        this.model(),

        this.family(),

        this.type(),

        vName,

        this.month(),

        this.level()

      )

    ]);

  }

  // ==================================================
  // MAGNITUD DEL VIENTO
  // ==================================================

  private createWindMagnitude(

    u: ClimateField,

    v: ClimateField

  ): ClimateField {

    const values = new Float32Array(

      u.values.length

    );

    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let valid = 0;

    for (let i = 0; i < values.length; i++) {

      const a = u.values[i];

      const b = v.values[i];

      const value =

        Number.isFinite(a) && Number.isFinite(b)

          ? Math.hypot(a, b)

          : NaN;

      values[i] = value;

      if (Number.isFinite(value)) {

        min = Math.min(min, value);

        max = Math.max(max, value);

        sum += value;

        valid++;

      }

    }

    return {

      dataset: {

        ...u.dataset,

        variable: 'wind_speed',

        name: this.type() === 'anom'

          ? 'Magnitud de anomalía vectorial'

          : 'Magnitud del viento',

        units: 'm/s'

      },

      file: {

        ...u.file,

        bytes: values.byteLength,

        statistics: {

          min: valid ? min : null,

          max: valid ? max : null,

          mean: valid ? sum / valid : null,

          p02: null,

          p98: null,

          valid

        }

      },

      values

    };

  }

  // ==================================================
  // CARGAR CAMPO METEOROLÓGICO Y VIENTO
  // ==================================================

  private async loadField(): Promise<void> {

    const id = ++this.requestId;

    this.loading.set(true);

    this.status.set(

      `Cargando ${this.forecastLabel(this.month())}...`

    );

    this.currentField = undefined;

    this.windEngine.clearData();

    this.fieldStats.set('');

    this.cursorText.set('');

    this.updateTexture();

    try {

      const variable = this.variable();

      const windPromise = this.loadWindFields();

      const scalarPromise =

        variable === 'wind_speed' ||

        variable === 'none'

          ? Promise.resolve(undefined)

          : this.climate.loadField(

              this.model(),

              this.family(),

              this.type(),

              variable,

              this.month(),

              this.level()

            );

      const [windFields, scalar] = await Promise.all([

        windPromise,

        scalarPromise

      ]);

      if (

        this.destroyed ||

        id !== this.requestId

      ) return;

      // ------------------------------------------------
      // CONECTAR VIENTO
      // ------------------------------------------------

      if (windFields) {

        const [u, v] = windFields;

        const grid = u.dataset.grid;

        const vg = v.dataset.grid;

        if (

          grid.nx !== vg.nx ||

          grid.ny !== vg.ny ||

          grid.lat.some((x, i) => x !== vg.lat[i]) ||

          grid.lon.some((x, i) => x !== vg.lon[i])

        ) {

          throw new Error(
            'Las mallas U/V no coinciden'
          );

        }

        this.camera.updateMatrixWorld();

        this.updateWindProjection();

        this.windEngine.setData({

          nx: grid.nx,

          ny: grid.ny,

          lon0: grid.lon[0],

          lat0: grid.lat[0],

          dx: grid.lon[1] - grid.lon[0],

          dy: grid.lat[1] - grid.lat[0],

          u: u.values,

          v: v.values

        });

        this.applyWindConfig();

        if (variable === 'wind_speed') {

          this.currentField = this.createWindMagnitude(

            u,

            v

          );

        } else {

          this.currentField = scalar;

        }

      } else {

        this.windEngine.clearData();

        if (

          variable === 'wind_speed' ||

          variable === 'none'

        ) {

          throw new Error(
            'Componentes de viento no disponibles'
          );

        }

        this.currentField = scalar;

      }

      // ------------------------------------------------
      // INFORMACIÓN DEL CAMPO
      // ------------------------------------------------

      const field = this.currentField;

      if (field) {

        this.fieldName.set(field.dataset.name);

        this.units.set(field.dataset.units);

        const stats = field.file.statistics;

        if (

          stats.min !== null &&

          stats.max !== null

        ) {

          this.fieldStats.set(

            `Mín: ${stats.min.toFixed(2)} | ` +

            `Máx: ${stats.max.toFixed(2)}`

          );

        } else {

          this.fieldStats.set('Sin valores válidos');

        }

      } else {

        this.fieldName.set('Solo estelas de viento');

        this.units.set('');

      }

      this.updateTexture();

      this.status.set(

        `${this.model().toUpperCase()} · ` +

        `${this.forecastLabel(this.month())} · ` +

        (windFields

          ? 'Datos disponibles'

          : 'Campo disponible, sin viento')

      );

    } catch (error) {

      if (

        this.destroyed ||

        id !== this.requestId

      ) return;

      this.status.set(String(error));

      console.error(error);

    } finally {

      if (

        !this.destroyed &&

        id === this.requestId

      ) {

        this.loading.set(false);

      }

    }

  }

  // ==================================================
  // CONFIGURACIÓN DEL VIENTO
  // ==================================================

  private applyWindConfig(): void {

    this.windEngine.configure({

      enabled: this.windEnabled(),

      autoDensity: this.windAutoDensity(),

      density: this.windDensity(),

      spacing: this.windSpacing(),

      width: this.windWidth(),

      tail: this.windTail(),

      speed: this.windSpeed(),

      maxTrailPixels: this.windLength(),

      opacity: this.windOpacity()

    });

  }

  toggleWind(): void {

    this.windEnabled.update(v => !v);

    this.applyWindConfig();

  }

  toggleAutoDensity(): void {

    this.windAutoDensity.update(v => !v);

    this.applyWindConfig();

  }

  changeWindParameter(

    parameter: keyof WindConfig,

    value: string | number

  ): void {

    const n = Number(value);

    if (!Number.isFinite(n)) return;

    switch (parameter) {

      case 'density':

        this.windDensity.set(n);
        break;

      case 'spacing':

        this.windSpacing.set(n);
        break;

      case 'width':

        this.windWidth.set(n);
        break;

      case 'tail':

        this.windTail.set(n);
        break;

      case 'speed':

        this.windSpeed.set(n);
        break;

      case 'maxTrailPixels':

        this.windLength.set(n);
        break;

      case 'opacity':

        this.windOpacity.set(n);
        break;

    }

    this.applyWindConfig();

  }

  resetWind(): void {

    this.windEnabled.set(true);

    this.windAutoDensity.set(true);

    this.windDensity.set(2500);

    this.windSpacing.set(25);

    this.windWidth.set(2.2);

    this.windTail.set(12);

    this.windSpeed.set(0.5);

    this.windLength.set(28);

    this.windOpacity.set(1);

    this.applyWindConfig();

    this.windEngine.reset();

  }

  // ==================================================
  // SELECTORES DEL TABLERO
  // ==================================================

  changeModel(value: string): void {

    this.model.set(value);

    void this.updateSelection();

  }

  changeFamily(value: string): void {

    this.family.set(value);

    void this.updateSelection();

  }

  changeType(value: string): void {

    this.type.set(value);

    void this.updateSelection();

  }

  changeVariable(value: string): void {

    this.variable.set(value);

    void this.updateSelection();

  }

  changeMonth(value: number): void {

    if (!this.availableMonths().includes(value)) {

      return;

    }

    this.month.set(value);

    void this.loadField();

  }

  changeLevel(value: string): void {

    this.level.set(Number(value));

    void this.updateSelection();

  }

  changeOpacity(value: string): void {

    this.opacity.set(

      THREE.MathUtils.clamp(Number(value), 0, 1)

    );

    this.updateTexture();

  }

  // ==================================================
  // REPRODUCCIÓN TEMPORAL
  // ==================================================

  togglePlay(): void {

    if (this.playing()) {

      this.stopPlay();

      return;

    }

    if (!this.availableMonths().length) return;

    this.playing.set(true);

    this.playTimer = setInterval(() => {

      if (this.loading()) return;

      const months = this.availableMonths();

      if (!months.length) return;

      const index = months.indexOf(this.month());

      const next = months[

        (index + 1) % months.length

      ];

      this.changeMonth(next);

    }, 1800);

  }

  stopPlay(): void {

    this.playing.set(false);

    if (this.playTimer !== undefined) {

      clearInterval(this.playTimer);

      this.playTimer = undefined;

    }

  }

  // ==================================================
  // ESCALAS PERSONALIZADAS
  // ==================================================

  changeRange(

    minValue: string,

    maxValue: string

  ): void {

    if (!minValue.trim() || !maxValue.trim()) return;

    const min = Number(minValue);

    const max = Number(maxValue);

    if (

      !Number.isFinite(min) ||

      !Number.isFinite(max) ||

      min >= max

    ) {

      this.status.set('Rango de colores incorrecto');

      return;

    }

    this.minimum.set(min);

    this.maximum.set(max);

    this.customRanges.set(

      this.rangeKey(),

      { min, max }

    );

    this.updateTexture();

  }

  resetPalette(): void {

    this.customRanges.delete(this.rangeKey());

    this.configurePalette();

    this.updateTexture();

  }

  toggleBorders(): void {

    this.showBorders.update(v => !v);

    this.updateTexture();

  }

  // ==================================================
  // LECTURA METEOROLÓGICA
  // ==================================================

  private onPointerMove = (

    event: PointerEvent

  ): void => {

    const rect = this.renderer.domElement

      .getBoundingClientRect();

    const point = this.inversePoint(

      event.clientX - rect.left,

      event.clientY - rect.top

    );

    if (!point) {

      this.cursorText.set('');

      return;

    }

    const lon = point.lon > 180

      ? point.lon - 360

      : point.lon;

    let text =

      `${Math.abs(point.lat).toFixed(2)}°` +

      `${point.lat < 0 ? 'S' : 'N'} | ` +

      `${Math.abs(lon).toFixed(2)}°` +

      `${lon < 0 ? 'W' : 'E'}`;

    if (this.currentField) {

      const value = this.climate.getValue(

        this.currentField,

        point.lon,

        point.lat

      );

      if (value !== null) {

        text +=

          ` | ${value.toFixed(2)} ${this.units()}`;

      } else {

        text += ' | Sin datos';

      }

    }

    const wind = this.windEngine.windAt(

      point.lon,

      point.lat

    );

    if (wind) {

      text +=

        ` | U: ${wind.u.toFixed(1)}` +

        ` | V: ${wind.v.toFixed(1)}`;

      if (this.type() === 'anom') {

        text +=

          ` | Magnitud anomalía: ` +

          `${wind.speed.toFixed(1)} m/s`;

      } else {

        text +=

          ` | Viento: ${wind.speed.toFixed(1)} m/s`;

      }

      // Dirección meteorológica: desde donde procede.

      if (wind.speed > 0.01) {

        const direction = (

          Math.atan2(-wind.u, -wind.v) *

          180 / Math.PI +

          360

        ) % 360;

        text +=

          ` | Dirección: ${direction.toFixed(1)}°`;

      }

    }

    this.cursorText.set(text);

  };

  private onPointerLeave = (): void => {

    this.cursorText.set('');

  };

  // ==================================================
  // CAMBIO DE PROYECCIÓN
  // ==================================================

  setMode(mode: '2D' | '3D'): void {

    if (this.mode() === mode) return;

    this.mode.set(mode);

    this.createGeometry();

    this.resetView();

    this.camera.updateMatrixWorld();

    this.updateWindProjection();

    this.windEngine.reset();

  }

  // ==================================================
  // VISTA PACÍFICO
  // ==================================================

  focusPacific(): void {

    if (this.mode() === '3D') {

      this.camera.position.copy(

        this.lonLatToVector(-120, -10, 3.5)

      );

      this.controls.target.set(0, 0, 0);

    } else {

      this.focusFlat(240, -10, 3.5);

    }

    this.refreshView();

  }

  // ==================================================
  // VISTA PERÚ
  // ==================================================

  focusPeru(): void {

    if (this.mode() === '3D') {

      this.camera.position.copy(

        this.lonLatToVector(-75, -10, 1.65)

      );

      this.controls.target.set(0, 0, 0);

    } else {

      this.focusFlat(285, -10, 1.2);

    }

    this.refreshView();

  }

  private focusFlat(

    lon: number,

    lat: number,

    distance: number

  ): void {

    const x = lon / 360 * 4 - 2;

    const y = lat / 90;

    this.controls.target.set(x, y, 0);

    this.camera.position.set(x, y, distance);

  }

  private refreshView(): void {

    this.controls.update();

    this.camera.updateMatrixWorld();

    this.updateWindProjection();

  }

  // ==================================================
  // VISTA GLOBAL
  // ==================================================

  resetView(): void {

    this.controls.target.set(0, 0, 0);

    if (this.mode() === '3D') {

      this.controls.enableRotate = true;

      this.controls.enablePan = false;

      this.controls.minDistance = 1.2;

      this.controls.mouseButtons.LEFT =

        THREE.MOUSE.ROTATE;

      this.focusPacific();

    } else {

      this.controls.enableRotate = false;

      this.controls.enablePan = true;

      this.controls.minDistance = 0.3;

      this.controls.mouseButtons.LEFT =

        THREE.MOUSE.PAN;

      const fov = Math.tan(

        THREE.MathUtils.degToRad(21)

      );

      const distance = Math.max(

        1.05 / fov,

        2.1 / (this.camera.aspect * fov)

      );

      this.camera.position.set(0, 0, distance);

      this.refreshView();

    }

  }

  // ==================================================
  // ZOOM
  // ==================================================

  zoom(factor: number): void {

    const offset = this.camera.position

      .clone()

      .sub(this.controls.target);

    const distance = THREE.MathUtils.clamp(

      offset.length() * factor,

      this.controls.minDistance,

      this.controls.maxDistance

    );

    offset.setLength(distance);

    this.camera.position.copy(

      this.controls.target.clone().add(offset)

    );

    this.refreshView();

  }

  // ==================================================
  // REDIMENSIONAMIENTO
  // ==================================================

  private resize(): void {

    const width =
      this.viewer.nativeElement.clientWidth;

    const height =
      this.viewer.nativeElement.clientHeight;

    if (!width || !height) return;

    this.camera.aspect = width / height;

    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);

    this.camera.updateMatrixWorld();

    this.updateWindProjection();

  }

  // ==================================================
  // BUCLE ÚNICO DE RENDERIZADO
  // ==================================================

  private animate = (time: number): void => {

    if (this.destroyed) return;

    this.frame = requestAnimationFrame(

      this.animate

    );

    const dt = this.lastTime

      ? Math.min((time - this.lastTime) / 1000, 0.08)

      : 1 / 60;

    this.lastTime = time;

    this.controls.update();

    this.camera.updateMatrixWorld();

    // Actualizar y dibujar las partículas.

    this.windEngine.update(dt);

    this.windEngine.draw();

    // Actualizar densidad y contador.

    if (time - this.lastCountUpdate > 1000) {

      this.lastCountUpdate = time;

      this.updateWindProjection();

      this.particleCount.set(

        this.windEngine.particleCount

      );

    }

    // Renderizar mapa y viento.

    this.renderer.render(

      this.scene,

      this.camera

    );

  };

  // ==================================================
  // LIBERAR MEMORIA
  // ==================================================

  private clearEarth(): void {

    this.texture?.dispose();

    this.texture = undefined;

    if (this.surface) {

      this.surface.geometry.dispose();

      this.surface.material.dispose();

    }

    this.earth.clear();

  }

  ngOnDestroy(): void {

    this.destroyed = true;

    ++this.requestId;

    this.stopPlay();

    cancelAnimationFrame(this.frame);

    this.observer?.disconnect();

    this.controls?.dispose();

    this.windEngine.dispose();

    this.renderer?.domElement.removeEventListener(

      'pointermove',

      this.onPointerMove

    );

    this.renderer?.domElement.removeEventListener(

      'pointerleave',

      this.onPointerLeave

    );

    this.clearEarth();

    this.renderer?.dispose();

    this.renderer?.domElement.remove();

  }

}