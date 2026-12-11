import { ThemeService } from '../services/theme.service';
// ============================================================
// SORIAN 2.0 - SENAMHI
// ARCHIVO: enso.component.ts
// VISUALIZACION INTERACTIVA DE PRONOSTICOS ENSO
// ============================================================

import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnDestroy,
  Input,
  Output,
  EventEmitter,
  inject,
  signal,
  computed,
  HostListener
} from '@angular/core';

import * as d3 from 'd3';

import { EnsoDataService } from './enso-data.service';

import {
  EnsoData,
  EnsoRegionId,
  EnsoRegionStatistics
} from './enso.types';

import {
  calculateEnsoStatistics,
  historicalPosition,
  forecastPosition,
  positionBoxplots,
  formatEnsoDate,
  generateMultimodelCSV,
  selectMultimodelStatistics,
  calculatePlume,
  generatePlumeCSV,
  EnsoPlumePoint
} from './enso-statistics';


// ============================================================
// TIPOS AUXILIARES
// ============================================================

type RegionView = 'ALL' | EnsoRegionId;


// ============================================================
// COMPONENTE ENSO
// ============================================================

@Component({
  selector: 'app-enso',
  standalone: true,
  templateUrl: './enso.component.html',
  styleUrl: './enso.component.scss'
})

export class EnsoComponent
  implements AfterViewInit, OnDestroy {
  readonly theme = inject(ThemeService);


  // ==========================================================
  // 1. COMUNICACION CON SORIAN
  // ==========================================================

  @Input({ required: true })
  period!: string;

  @Output()
  closed = new EventEmitter<void>();

  @ViewChild('chartN12', { static: true })
  chartN12!: ElementRef<HTMLDivElement>;

  @ViewChild('chartN34', { static: true })
  chartN34!: ElementRef<HTMLDivElement>;

  @ViewChild('chartContainer', { static: true })
  chartContainer!: ElementRef<HTMLDivElement>;


  // ==========================================================
  // 2. SERVICIOS
  // ==========================================================

  private readonly ensoService =
    inject(EnsoDataService);


  // ==========================================================
  // 3. ESTADO DEL COMPONENTE
  // ==========================================================

  loading = signal(true);

  error = signal('');

  data = signal<EnsoData | null>(null);

  statistics = signal<
    Record<EnsoRegionId, EnsoRegionStatistics> | null
  >(null);

  regionView = signal<RegionView>('ALL');
  chartView = signal<'boxplot' | 'plume'>('boxplot');
  changeChartView(view: 'boxplot' | 'plume'): void {
    this.chartView.set(view);
    this.scheduleRender();
  }


  selectedModels = signal<string[]>([]);

  showObserved = signal(true);

  showMultimodel = signal(true);

  multimodelMode = signal<'total' | 'selected'>('selected');

  activeStatistics = computed(() => {
    const statistics = this.statistics();
    const data = this.data();
    if (!statistics || !data) return null;
    if (this.multimodelMode() === 'total') return statistics;
    return selectMultimodelStatistics(
      statistics,
      data.manifest.forecastDates,
      new Set(this.selectedModels())
    );
  });

  multimodelLabel = computed(() => this.multimodelMode() === 'total'
    ? 'Promedio total' : 'Promedio seleccionado');

  changeMultimodelMode(mode: 'total' | 'selected'): void {
    this.multimodelMode.set(mode);
    this.scheduleRender();
  }

  showOutliers = signal(true);

  expanded = signal(false);
  settingsOpen = signal(!window.matchMedia("(max-width: 1023px)").matches);

  toggleSettings(): void {
    this.settingsOpen.update(value => !value);
    this.scheduleRender();
  }

  private destroyed = false;

  private resizeObserver?: ResizeObserver;

  private renderFrame = 0;

  private requestId = 0;


  // ==========================================================
  // 4. INFORMACION DINAMICA
  // ==========================================================

  modelOrder = computed(() =>

    this.data()?.manifest.modelOrder ?? []

  );

  modelColors = computed(() =>

    this.data()?.manifest.modelColors ?? {}

  );

  historicalMonths = computed(() =>

    this.data()?.manifest.historicalDates.length ?? 0

  );

  forecastMonths = computed(() =>

    this.data()?.manifest.forecastDates.length ?? 0

  );

  modelCountN12 = computed(() =>

    this.data()?.regions.N12.models.length ?? 0

  );

  modelCountN34 = computed(() =>

    this.data()?.regions.N34.models.length ?? 0

  );

  allModelsSelected = computed(() =>

    this.modelOrder().length > 0 &&

    this.selectedModels().length ===
      this.modelOrder().length

  );


  // ==========================================================
  // 5. ETIQUETA DE CONDICION INICIAL
  // ==========================================================

  initializationLabel(): string {

    if (!/^\d{4}(0[1-9]|1[0-2])$/.test(this.period)) {

      return this.period;

    }

    const year = Number(this.period.slice(0, 4));

    const month = Number(this.period.slice(4, 6));

    const date = new Date(year, month - 1, 15);

    const label = date.toLocaleDateString('es-PE', {

      month: 'long',

      year: 'numeric'

    });

    return label.charAt(0).toUpperCase() +
      label.slice(1);

  }


  // ==========================================================
  // 6. INICIALIZACION
  // ==========================================================

  ngAfterViewInit(): void {

    this.resizeObserver = new ResizeObserver(() => {

      this.scheduleRender();

    });

    this.resizeObserver.observe(
      this.chartContainer.nativeElement
    );

    void this.loadData();

  }


  // ==========================================================
  // 7. CARGAR DATOS ENSO
  // ==========================================================

  async loadData(): Promise<void> {

    const id = ++this.requestId;

    this.loading.set(true);

    this.error.set('');

    try {

      const data = await this.ensoService.load(
        this.period
      );

      if (
        this.destroyed ||
        id !== this.requestId
      ) return;

      const statistics =
        calculateEnsoStatistics(data);

      this.data.set(data);

      this.statistics.set(statistics);

      this.selectedModels.set([
        ...data.manifest.modelOrder
      ]);

      this.showOutliers.set(true);

    } catch (error) {

      if (
        this.destroyed ||
        id !== this.requestId
      ) return;

      this.data.set(null);

      this.statistics.set(null);

      this.error.set(
        error instanceof Error
          ? error.message
          : String(error)
      );

      console.error('SORIAN ENSO:', error);

    } finally {

      if (
        !this.destroyed &&
        id === this.requestId
      ) {

        this.loading.set(false);

        this.scheduleRender();

      }

    }

  }


  // ==========================================================
  // 8. PROGRAMAR RENDERIZADO
  // ==========================================================

  private scheduleRender(): void {

    if (this.destroyed) return;

    cancelAnimationFrame(this.renderFrame);

    this.renderFrame = requestAnimationFrame(() => {

      if (!this.destroyed) {

        this.renderCharts();

      }

    });

  }


  // ==========================================================
  // 9. CAMBIAR REGION VISIBLE
  // ==========================================================

  changeRegion(view: RegionView): void {

    this.regionView.set(view);

    this.scheduleRender();

  }


  // ==========================================================
  // 10. MOSTRAR U OCULTAR MODELOS
  // ==========================================================

  toggleModel(model: string): void {

    this.selectedModels.update(models =>

      models.includes(model)

        ? models.filter(item => item !== model)

        : [...models, model]

    );

    this.scheduleRender();

  }

  selectAllModels(): void {

    this.selectedModels.set([
      ...this.modelOrder()
    ]);

    this.scheduleRender();

  }

  clearModels(): void {

    this.selectedModels.set([]);

    this.scheduleRender();

  }

  isModelSelected(model: string): boolean {

    return this.selectedModels().includes(model);

  }


  // ==========================================================
  // 11. CONTROLES GRAFICOS
  // ==========================================================

  toggleObserved(): void {

    this.showObserved.update(value => !value);

    this.scheduleRender();

  }

  toggleMultimodel(): void {

    this.showMultimodel.update(value => !value);

    this.scheduleRender();

  }

  toggleOutliers(): void {

    this.showOutliers.update(value => !value);

    this.scheduleRender();

  }

  toggleExpanded(): void {

    this.expanded.update(value => !value);

    this.scheduleRender();

  }

  resetView(): void {

    this.regionView.set('ALL');
    this.chartView.set('boxplot');

    this.showObserved.set(true);

    this.showMultimodel.set(true);
    this.multimodelMode.set('selected');

    this.showOutliers.set(true);

    this.selectAllModels();

  }


  // ==========================================================
  // 12. NUMERO DE MIEMBROS POR MODELO
  // ==========================================================

  memberLabel(model: string): string {

    const data = this.data();

    if (!data) return '';

    const n12 = data.regions.N12.models.find(

      item => item.id === model

    )?.members;

    const n34 = data.regions.N34.models.find(

      item => item.id === model

    )?.members;

    if (n12 === undefined && n34 === undefined) {

      return '';

    }

    if (n12 === n34) {

      return `(${n12})`;

    }

    return `(${n12 ?? '—'}/${n34 ?? '—'})`;

  }


  // ==========================================================
  // 13. RENDERIZAR LAS REGIONES
  // ==========================================================

  private renderCharts(): void {

    const statistics = this.activeStatistics();

    if (!statistics || !this.data()) return;

    if (
      this.regionView() === 'ALL' ||
      this.regionView() === 'N12'
    ) {

      this.drawChart(
        this.chartN12.nativeElement,
        statistics.N12
      );

    }

    if (
      this.regionView() === 'ALL' ||
      this.regionView() === 'N34'
    ) {

      this.drawChart(
        this.chartN34.nativeElement,
        statistics.N34
      );

    }

  }


  // ==========================================================
  // 14. MOTOR GRAFICO D3.JS
  // ==========================================================

  private drawChart(

    container: HTMLDivElement,

    statistics: EnsoRegionStatistics

  ): void {

    const data = this.data();

    if (!data) return;

    const sourceManifest = data.manifest;
    const isPlume = this.chartView() === 'plume';
    const manifest = isPlume ? {...sourceManifest, chartConfig: {
      ...sourceManifest.chartConfig, historicalFraction: 0.35, forecastFraction: 0.65
    }} : sourceManifest;

    const config = manifest.chartConfig;
    const plume = this.chartView() === 'plume';
    const observedColor = plume ? '#064b78' : config.observedColor;
    const averageColor = plume ? '#850d37' : config.multimodelColor;

    const availableWidth = container.clientWidth;

    if (availableWidth <= 0) return;


    // --------------------------------------------------------
    // DIMENSIONES
    // --------------------------------------------------------

    const width = Math.max(
      availableWidth,
      window.matchMedia("(max-width: 1023px)").matches && plume ? 760 : 1100
    );

    const height = this.regionView() === 'ALL'
      ? 440
      : 640;

    const margin = {

      top: 40,

      right: 25,

      bottom: 76,

      left: 68

    };

    const plotWidth =
      width - margin.left - margin.right;

    const plotHeight =
      height - margin.top - margin.bottom;


    // --------------------------------------------------------
    // LIMPIAR GRAFICO ANTERIOR
    // --------------------------------------------------------

    d3.select(container)
      .selectAll('*')
      .remove();


    // --------------------------------------------------------
    // CREAR SVG
    // --------------------------------------------------------

    const svg = d3.select(container)

      .append('svg')

      .attr('xmlns', 'http://www.w3.org/2000/svg')

      .attr('width', width)

      .attr('height', height)

      .attr('viewBox', `0 0 ${width} ${height}`)

      .attr('font-family', 'Arial, sans-serif')

      .attr('role', 'img')

      .attr(
        'aria-label',
        `Predicción ENSO ${statistics.name}`
      )

      .style('display', 'block')

      .style('background', '#ffffff');


    svg.append('rect')

      .attr('width', width)

      .attr('height', height)

      .attr('fill', '#ffffff');


    const chart = svg.append('g')

      .attr(
        'transform',
        `translate(${margin.left},${margin.top})`
      );


    // --------------------------------------------------------
    // ESCALAS
    // --------------------------------------------------------

    const x = d3.scaleLinear()

      .domain([0, 1])

      .range([0, plotWidth]);


    const y = d3.scaleLinear()

      .domain([
        plume ? -3 : statistics.yMin,
        plume ? 6 : statistics.yMax
      ])

      .range([plotHeight, 0]);


    // --------------------------------------------------------
    // TITULO DE LA REGION
    // --------------------------------------------------------

    svg.append('text')

      .attr('x', margin.left)

      .attr('y', 24)

      .attr('font-size', 18)

      .attr('font-weight', 700)

      .attr('fill', '#172b40')

      .text(statistics.name);


    svg.append('text')

      .attr('x', width - margin.right)

      .attr('y', 24)

      .attr('text-anchor', 'end')

      .attr('font-size', 11)

      .attr('fill', '#526477')

      .text(`CI: ${this.initializationLabel()}`);


    // ========================================================
    // 15. BANDAS DE UMBRALES ENSO
    // ========================================================

    const thresholds = statistics.thresholds;

    const backgroundColors =
      ['#28279B', '#4F4FF5', '#C1C2E8', '#E0E0E0', '#FFDEAB', '#FFBA69', '#FF7E51', '#D52828'];

    if (!plume) for (let i = 0; i < thresholds.length - 1; i++) {

      const lower = i === 0

        ? statistics.yMin

        : thresholds[i];

      const upper = i === thresholds.length - 2

        ? statistics.yMax

        : thresholds[i + 1];

      chart.append('rect')

        .attr('x', 0)

        .attr('y', y(upper))

        .attr('width', plotWidth)

        .attr(
          'height',
          Math.max(0, y(lower) - y(upper))
        )

        .attr(
          'fill',
          backgroundColors[i] ?? '#eeeeee'
        )
        .attr('fill-opacity', 0.48);

    }


    // ========================================================
    // 16. CUADRICULA HORIZONTAL
    // ========================================================

    const span = statistics.yMax - statistics.yMin;

    const tickStep = span > 12 ? 2 : 1;

    const ticks = plume
      ? (statistics.id === 'N12'
        ? [-3, -1.3, -1.1, -0.7, 0, 0.5, 1.3, 2.1, 3.5, 6]
        : [-3, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 6])
      : d3.range(
      Math.ceil(statistics.yMin / tickStep) * tickStep,
      statistics.yMax + 0.0001, tickStep
    );



    for (const tick of ticks) {

      chart.append('line')

        .attr('x1', 0)

        .attr('x2', plotWidth)

        .attr('y1', y(tick))

        .attr('y2', y(tick))

        .attr('stroke', plume ? '#333333' : '#ffffff')
        .attr('stroke-dasharray', plume ? '2,3' : null)
        .attr('stroke-opacity', 0.75)

        .attr('stroke-width', 0.8);

    }


    // ========================================================
    // 17. LINEAS VERTICALES MENSUALES
    // ========================================================

    const historicalFraction =
      config.historicalFraction;

    const forecastFraction =
      config.forecastFraction;

    const nHistorical =
      manifest.historicalDates.length;

    const nForecast =
      manifest.forecastDates.length;

    if (!plume) for (let i = 0; i <= nHistorical; i++) {

      const position = x(
        i * historicalFraction / nHistorical
      );

      chart.append('line')

        .attr('x1', position)

        .attr('x2', position)

        .attr('y1', 0)

        .attr('y2', plotHeight)

        .attr('stroke', '#ffffff')

        .attr('stroke-opacity', 0.7)

        .attr('stroke-width', 0.7);

    }

    if (!plume) for (let i = 0; i <= nForecast; i++) {

      const position = x(

        historicalFraction +

        i * forecastFraction / nForecast

      );

      chart.append('line')

        .attr('x1', position)

        .attr('x2', position)

        .attr('y1', 0)

        .attr('y2', plotHeight)

        .attr('stroke', '#ffffff')

        .attr('stroke-width', 1.1);

    }


    // --------------------------------------------------------
    // LINEA DE ANOMALIA CERO
    // --------------------------------------------------------

    chart.append('line')

      .attr('x1', 0)

      .attr('x2', plotWidth)

      .attr('y1', y(0))

      .attr('y2', y(0))

      .attr('stroke', '#444444')

      .attr('stroke-width', 1)

      .attr('stroke-dasharray', '4,3');


    // --------------------------------------------------------
    // SEPARACION HISTORICO / PRONOSTICO
    // --------------------------------------------------------

    chart.append('line')

      .attr('x1', x(historicalFraction))

      .attr('x2', x(historicalFraction))

      .attr('y1', 0)

      .attr('y2', plotHeight)

      .attr('stroke', '#333333')

      .attr('stroke-width', 1.3)

      .attr('stroke-dasharray', '5,4');


    // ========================================================
    // 18. BOXPLOTS POR MODELO Y MES
    // ========================================================

    const clipId = `enso-plot-${statistics.id}`;
    if (plume) svg.append('defs').append('clipPath').attr('id', clipId)
      .append('rect').attr('width', plotWidth).attr('height', plotHeight);
    const dataLayer = chart.append('g');
    if (plume) dataLayer.attr('clip-path', `url(#${clipId})`);

    if (this.chartView() === 'boxplot') {
    const visibleModels = new Set(
      this.selectedModels()
    );

    const boxes = positionBoxplots(

      statistics,

      manifest,

      visibleModels

    );

    const boxLayer = dataLayer.append('g')

      .attr('class', 'enso-boxplots');

    for (const box of boxes) {

      const center = x(box.x);

      const widthPx = box.width * plotWidth;

      const half = widthPx / 2;

      const cap = widthPx * 0.35;

      const group = boxLayer.append('g')

        .attr('class', 'enso-boxplot');


      // ------------------------------------------------------
      // BIGOTE SUPERIOR
      // ------------------------------------------------------

      group.append('line')

        .attr('x1', center)

        .attr('x2', center)

        .attr('y1', y(box.upperWhisker))

        .attr('y2', y(box.q3))

        .attr('stroke', '#111111')

        .attr('stroke-width', 0.8);


      // ------------------------------------------------------
      // BIGOTE INFERIOR
      // ------------------------------------------------------

      group.append('line')

        .attr('x1', center)

        .attr('x2', center)

        .attr('y1', y(box.q1))

        .attr('y2', y(box.lowerWhisker))

        .attr('stroke', '#111111')

        .attr('stroke-width', 0.8);


      // ------------------------------------------------------
      // EXTREMOS DE LOS BIGOTES
      // ------------------------------------------------------

      for (const value of [

        box.lowerWhisker,

        box.upperWhisker

      ]) {

        group.append('line')

          .attr('x1', center - cap)

          .attr('x2', center + cap)

          .attr('y1', y(value))

          .attr('y2', y(value))

          .attr('stroke', '#111111')

          .attr('stroke-width', 0.8);

      }


      // ------------------------------------------------------
      // CAJA INTERCUARTILICA
      // ------------------------------------------------------

      group.append('rect')

        .attr('x', center - half)

        .attr('y', y(box.q3))

        .attr('width', widthPx)

        .attr(
          'height',
          Math.max(0.6, y(box.q1) - y(box.q3))
        )

        .attr('fill', box.color)

        .attr('stroke', '#111111')

        .attr('stroke-width', 0.7);


      // ------------------------------------------------------
      // MEDIANA
      // ------------------------------------------------------

      group.append('line')

        .attr('x1', center - half)

        .attr('x2', center + half)

        .attr('y1', y(box.median))

        .attr('y2', y(box.median))

        .attr('stroke', '#000000')

        .attr('stroke-width', 1.2);


      // ------------------------------------------------------
      // VALORES ATIPICOS
      // ------------------------------------------------------

      if (this.showOutliers()) {

        for (const value of box.outliers) {

          group.append('circle')

            .attr('cx', center)

            .attr('cy', y(value))

            .attr('r', 1.6)

            .attr('fill', 'none')

            .attr('stroke', box.color)

            .attr('stroke-width', 0.8);

        }

      }


      // ------------------------------------------------------
      // INFORMACION INTERACTIVA
      // ------------------------------------------------------


    }


    } else {
      const points = calculatePlume(data.regions[statistics.id], manifest.forecastDates,
        new Set(this.selectedModels())).map((point, index) => ({
          ...point, x: x(forecastPosition(index, manifest))
        }));
      type BandKey = 'min' | 'p10' | 'p25' | 'p75' | 'p90' | 'max';
      type Point = EnsoPlumePoint & { x: number };
      const bands: {lo: BandKey; hi: BandKey; color: string}[] = [
        {lo: 'min', hi: 'max', color: '#eddee1'},
        {lo: 'p10', hi: 'p90', color: '#dcb7c0'},
        {lo: 'p25', hi: 'p75', color: '#b87587'}
      ];
      for (const band of bands) {
        const area = d3.area<Point>().defined(p => p[band.lo] !== null && p[band.hi] !== null)
          .x(p => p.x).y0(p => y(p[band.lo]!)).y1(p => y(p[band.hi]!));
        dataLayer.append('path').datum(points).attr('d', area).attr('fill', band.color);
      }
      const last = statistics.observations.map((o,i)=>({...o,i})).filter(o=>o.value !== null).pop();
      const first = points[0];
      if (last && last.i === manifest.historicalDates.length - 1 && first && this.showObserved()) {
        for (const key of ['min','p10','p25','mean','p75','p90','max'] as const) {
          const value = first[key];
          if (value === null) continue;
          dataLayer.append('line').attr('x1',x(historicalPosition(last.i,manifest))).attr('y1',y(last.value!))
            .attr('x2',first.x).attr('y2',y(value)).attr('stroke','#850d37').attr('stroke-opacity',0.55)
            .attr('stroke-dasharray','4,4').attr('pointer-events','none');
        }
      }
      const labels: Record<BandKey, string> = {min:'Mínimo', max:'Máximo', p10:'P10', p25:'P25', p75:'P75', p90:'P90'};
      for (const key of Object.keys(labels) as BandKey[]) {
        const line = d3.line<Point>().defined(p => p[key] !== null).x(p => p.x).y(p => y(p[key]!));
        dataLayer.append('path').datum(points).attr('d', line).attr('fill','none').attr('stroke','#865568').attr('stroke-opacity',0.25).attr('stroke-width',0.6);

      }
    }

    // ========================================================
    // 19. SERIE HISTORICA OBSERVADA
    // ========================================================

    if (this.showObserved()) {

      const observations =

        statistics.observations.map((item, index) => ({

          ...item,

          x: x(
            historicalPosition(index, manifest)
          )

        }));

      const line = d3.line<
        typeof observations[number]
      >()

        .defined(item => item.value !== null)

        .x(item => item.x)

        .y(item => y(item.value!));


      dataLayer.append('path')

        .datum(observations)

        .attr('d', line)

        .attr('fill', 'none')

        .attr('stroke', observedColor)

        .attr('stroke-width', plume ? 2.8 : 1.8);


      for (const point of observations) {

        if (point.value === null) continue;

        dataLayer.append('circle')

          .attr('cx', point.x)

          .attr('cy', y(point.value))

          .attr('r', plume ? 3.4 : 2.3)

          .attr('fill', observedColor)

          .append('title')

          .text(

            `Observado\n` +

            `${formatEnsoDate(point.date)}\n` +

            `${point.value.toFixed(1)} °C`

          );

      }

    }


    // ========================================================
    // 20. PROMEDIO MULTIMODELO
    // ========================================================

    // El promedio activo depende del modo total o seleccionado.

    if (this.showMultimodel()) {

      const multimodel =

        statistics.multimodel.map((item, index) => ({

          ...item,

          x: x(
            forecastPosition(index, manifest)
          )

        }));

      const line = d3.line<
        typeof multimodel[number]
      >()

        .defined(item => item.mean !== null)

        .x(item => item.x)

        .y(item => y(item.mean!));


      dataLayer.append('path')

        .datum(multimodel)

        .attr('d', line)

        .attr('fill', 'none')

        .attr('stroke', averageColor)

        .attr('stroke-width', plume ? 3 : 2)

        .attr('stroke-dasharray', plume ? null : '6,4')

        .attr('pointer-events', 'none');


      for (const point of multimodel) {

        if (point.mean === null) continue;

        dataLayer.append('circle')

          .attr('cx', point.x)

          .attr('cy', y(point.mean))

          .attr('r', plume ? 4 : 2.8)

          .attr('fill', averageColor)

          .append('title')

          .text([

            this.multimodelLabel().toUpperCase(),

            formatEnsoDate(point.date),

            `Anomalía: ${point.mean.toFixed(1)} °C`,

            `Modelos: ${point.modelCount}`,

            `Miembros: ${point.memberCount}`

          ].join('\n'));

      }

    }


    // ========================================================
    // 21. EJE VERTICAL
    // ========================================================

    const yAxis = d3.axisLeft(y)

      .tickValues(ticks)

      .tickFormat(value => plume ? `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(1)}` : `${value}`)

      .tickSize(5);


    const axis = chart.append('g')

      .call(yAxis);

    axis.selectAll('text')

      .attr('font-size', 11)

      .attr('fill', '#222222');

    if (plume && statistics.id === 'N12') {
      // Separar etiquetas cercanas sin mover los umbrales reales.
      axis.selectAll<SVGGElement, number>('.tick').each(function(value) {
        if (value === -1.3 || value === -1.1) {
          const offset = Math.max(0, (14 - Math.abs(y(-1.3) - y(-1.1))) / 2);
          const dy = value === -1.3 ? offset : -offset;
          d3.select(this).select('text').attr('transform', `translate(0,${dy})`);
          d3.select(this).append('line').attr('x1', -5).attr('x2', -8)
            .attr('y1', 0).attr('y2', dy).attr('stroke', '#555');
        }
      });
    }

    axis.selectAll('path, line')

      .attr('stroke', '#333333');


    // Etiqueta vertical.

    svg.append('text')

      .attr(
        'transform',
        `translate(18,${margin.top + plotHeight / 2}) rotate(-90)`
      )

      .attr('text-anchor', 'middle')

      .attr('font-size', 12)

      .attr('font-weight', 600)

      .attr('fill', '#222222')

      .text('Anomalía de TSM (°C)');


    // ========================================================
    // 22. ETIQUETAS DEL EJE TEMPORAL
    // ========================================================

    const labels: {

      date: string;

      position: number;

    }[] = [];


    // Mostrar un mes cada tres meses en el historico.

    manifest.historicalDates.forEach((date, index) => {

      if (index % 3 === 0) {

        labels.push({

          date,

          position: x(
            historicalPosition(index, manifest)
          )

        });

      }

    });


    // Mostrar todos los meses del pronostico.

    manifest.forecastDates.forEach((date, index) => {

      labels.push({

        date,

        position: x(
          forecastPosition(index, manifest)
        )

      });

    });


    for (const label of labels) {

      chart.append('text')

        .attr(
          'transform',
          `translate(${label.position},${plotHeight + 15}) rotate(${plume && plotWidth * forecastFraction / Math.max(1,nForecast) >= 52 ? 0 : -30})`
        )

        .attr('text-anchor', plume && plotWidth * forecastFraction / Math.max(1,nForecast) >= 52 ? 'middle' : 'end')

        .attr('font-size', 10)

        .attr('fill', '#222222')

        .text(formatEnsoDate(label.date));

    }


    // ========================================================
    // 23. ETIQUETAS HISTORICO Y PRONOSTICO
    // ========================================================

    chart.append('text')

      .attr('x', x(historicalFraction / 2))

      .attr('y', plotHeight + 59)

      .attr('text-anchor', 'middle')

      .attr('font-size', 11)

      .attr('font-weight', 600)

      .attr('fill', '#34495e')

      .text('OBSERVADO');


    chart.append('text')

      .attr(
        'x',
        x(historicalFraction + forecastFraction / 2)
      )

      .attr('y', plotHeight + 59)

      .attr('text-anchor', 'middle')

      .attr('font-size', 11)

      .attr('font-weight', 600)

      .attr('fill', '#34495e')

      .text(this.multimodelLabel().toUpperCase());


    if (plume) {
      const selectedPoints = calculatePlume(data.regions[statistics.id], manifest.forecastDates,
        new Set(this.selectedModels()));
      const outside = selectedPoints.some(p => (p.min !== null && p.min < -3) || (p.max !== null && p.max > 6))
        || (this.showObserved() && statistics.observations.some(p => p.value !== null && (p.value < -3 || p.value > 6)));
      if (outside) chart.append('text').attr('x', plotWidth - 8).attr('y', 16)
        .attr('text-anchor', 'end').attr('font-size', 11).attr('fill', '#850d37')
        .attr('font-weight', 600).text('Valores fuera de escala (−3 a +6 °C)');
      const legend = chart.append('g').attr('transform','translate(10,8)');
      const entries = [['#064b78','Observado'],['#eddee1','Pmín – Pmáx'],['#dcb7c0','P10 – P90'],['#b87587','P25 – P75'],['#850d37','Promedio multimodelo']];
      legend.append('rect').attr('width',170).attr('height',94).attr('fill','#fff').attr('fill-opacity',0.92).attr('stroke','#777');
      entries.forEach(([color,label],i)=>{
        const yy=12+i*18;
        legend.append('rect').attr('x',8).attr('y',yy-4).attr('width',20).attr('height',i===0||i===4?3:9).attr('fill',color);
        legend.append('text').attr('x',34).attr('y',yy+3).attr('font-size',11).attr('fill','#222').text(label);
      });
      legend.attr('pointer-events','none');
    }

    // --------------------------------------------------------
    // MARCO DEL AREA GRAFICA
    // --------------------------------------------------------

    chart.append('rect')

      .attr('x', 0)

      .attr('y', 0)

      .attr('width', plotWidth)

      .attr('height', plotHeight)

      .attr('fill', 'none')

      .attr('stroke', '#333333')

      .attr('stroke-width', 0.8)

      .attr('pointer-events', 'none');


    // Interacción inmediata: un único receptor de eventos por gráfico.
    svg.selectAll('title').remove();
    type Hit = {x:number; y:number; lines:string[]};
    const hits: Hit[] = [];
    const fmt = (v:number|null) => v === null ? '—' : `${v.toFixed(1)} °C`;
    if (this.showObserved()) statistics.observations.forEach((p,i) => {
      if (p.value !== null) hits.push({x:x(historicalPosition(i,manifest)), y:y(p.value),
        lines:['Observado · '+formatEnsoDate(p.date),fmt(p.value)]});
    });
    if (plume) {
      calculatePlume(data.regions[statistics.id],manifest.forecastDates,new Set(this.selectedModels())).forEach((p,i)=>{
        if(p.mean === null) return;
        hits.push({x:x(forecastPosition(i,manifest)),y:y(p.mean),lines:[
          'Multimodelo · '+formatEnsoDate(p.date), 'Promedio: '+fmt(p.mean),
          'Mín – Máx: '+fmt(p.min)+' / '+fmt(p.max),
          'P10 – P90: '+fmt(p.p10)+' / '+fmt(p.p90),
          'P25 – P75: '+fmt(p.p25)+' / '+fmt(p.p75)]});
      });
    } else {
      for(const b of positionBoxplots(statistics,manifest,new Set(this.selectedModels()))) {
        const lines=[b.model.toUpperCase()+' · '+formatEnsoDate(b.date),
          'Mediana: '+fmt(b.median),'Q1 – Q3: '+fmt(b.q1)+' / '+fmt(b.q3),
          'Miembros: '+b.count];
        for(const v of [b.median,b.q1,b.q3,b.lowerWhisker,b.upperWhisker]) hits.push({x:x(b.x),y:y(v),lines});
        if(this.showOutliers()) for(const v of b.outliers) hits.push({x:x(b.x),y:y(v),lines:[...lines,'Atípico: '+fmt(v)]});
      }
      if(this.showMultimodel()) statistics.multimodel.forEach((p,i)=>{
        if(p.mean!==null) hits.push({x:x(forecastPosition(i,manifest)),y:y(p.mean),lines:[
          'Promedio · '+formatEnsoDate(p.date),fmt(p.mean),'Modelos: '+p.modelCount]});
      });
    }
    const tree=d3.quadtree<Hit>().x(p=>p.x).y(p=>p.y).addAll(hits);
    const byX=[...hits].sort((a,b)=>a.x-b.x);
    const hover=chart.append('g').attr('pointer-events','none').attr('visibility','hidden');
    const guide=hover.append('line').attr('y1',0).attr('y2',plotHeight).attr('stroke','#526477').attr('stroke-dasharray','4,4');
    const dot=hover.append('circle').attr('r',5).attr('fill','none').attr('stroke','#172b40').attr('stroke-width',1.5);
    const tip=hover.append('g');
    const bg=tip.append('rect').attr('rx',5).attr('fill','#122236').attr('fill-opacity',0.97);
    const txt=tip.append('text').attr('fill','#fff').attr('font-size',12);
    chart.append('rect').attr('width',plotWidth).attr('height',plotHeight).attr('fill','transparent')
      .on('pointermove',(event:PointerEvent)=>{
        const [px,py]=d3.pointer(event,chart.node());
        const hit=plume ? d3.least(byX,p=>Math.abs(p.x-px)) : tree.find(px,py,18);
        if(!hit){hover.attr('visibility','hidden');return;}
        hover.attr('visibility','visible');
        guide.attr('x1',hit.x).attr('x2',hit.x).attr('visibility',plume?'visible':'hidden');
        dot.attr('cx',hit.x).attr('cy',hit.y).attr('visibility',hit.y >= 0 && hit.y <= plotHeight ? 'visible' : 'hidden');
        txt.selectAll('tspan').data(hit.lines).join('tspan').attr('x',10).attr('y',(_,i)=>18+i*17).text(v=>v);
        const tw=txt.node()!.getBBox().width+20, th=hit.lines.length*17+10;
        bg.attr('width',tw).attr('height',th);
        tip.attr('transform',`translate(${Math.max(0,Math.min(plotWidth-tw,px+14))},${Math.max(0,Math.min(plotHeight-th,py+14))})`);
      }).on('pointerleave',()=>hover.attr('visibility','hidden'));

  }


  // ==========================================================
  // 24. DESCARGAR RESUMEN CSV
  // ==========================================================

  downloadCSV(): void {

    const statistics = this.activeStatistics();

    if (!statistics) return;

    const data = this.data();
    const csv = this.chartView() === 'plume' && data
      ? generatePlumeCSV(data, new Set(this.selectedModels()), statistics, this.multimodelMode())
      : generateMultimodelCSV(statistics, this.period);

    const blob = new Blob(

      ['\uFEFF', csv],

      { type: 'text/csv;charset=utf-8' }

    );

    this.downloadBlob(

      blob,

      `SORIAN_ENSO_${this.chartView()}_${this.multimodelMode()}_${this.period}.csv`

    );

  }


  // ==========================================================
  // 25. DESCARGAR GRAFICOS PNG
  // ==========================================================

  async downloadPNG(): Promise<void> {

    // Capturar la vista actual antes de cualquier espera asincrona.
    this.renderCharts();
    const chartView = this.chartView();
    const mode = this.multimodelMode();
    const view = this.regionView();
    const label = this.multimodelLabel();
    const observed = this.showObserved();
    const multimodel = this.showMultimodel();
    const legendModels = this.modelOrder().filter(model => this.isModelSelected(model));
    const containers: HTMLDivElement[] = [];

    if (
      this.regionView() === 'ALL' ||
      this.regionView() === 'N12'
    ) {

      containers.push(
        this.chartN12.nativeElement
      );

    }

    if (
      this.regionView() === 'ALL' ||
      this.regionView() === 'N34'
    ) {

      containers.push(
        this.chartN34.nativeElement
      );

    }

    const svgs = containers

      .map(container =>
        container.querySelector('svg')?.cloneNode(true) as SVGSVGElement | undefined
      )

      .filter(
        (svg): svg is SVGSVGElement => svg !== undefined
      );

    if (!svgs.length) return;

    try {

      const images: {

        image: HTMLImageElement;

        width: number;

        height: number;

      }[] = [];

      for (const svg of svgs) {

        const width = Number(
          svg.getAttribute('width')
        );

        const height = Number(
          svg.getAttribute('height')
        );

        const image = await this.svgToImage(svg);

        images.push({

          image,

          width,

          height

        });

      }


      // ------------------------------------------------------
      // DIMENSIONES DE EXPORTACION
      // ------------------------------------------------------

      const scale = 2;

      const width = Math.max(
        ...images.map(item => item.width)
      );

      const gap = 12;

      const legendWidth = 235;

      const legendHeight =

        this.modelOrder().length * 18 + 105;

      const chartsHeight = images.reduce(

        (total, item) => total + item.height,

        0

      ) + gap * (images.length - 1);

      const height = Math.max(
        chartsHeight,
        legendHeight
      );

      const canvas = document.createElement('canvas');

      canvas.width = (width + legendWidth) * scale;

      canvas.height = height * scale;

      const context = canvas.getContext('2d');

      if (!context) return;

      context.scale(scale, scale);

      context.fillStyle = '#ffffff';

      context.fillRect(
        0, 0, width + legendWidth, height
      );


      // ------------------------------------------------------
      // DIBUJAR GRAFICOS
      // ------------------------------------------------------

      let offset = 0;

      for (const item of images) {

        context.drawImage(

          item.image,

          0,

          offset,

          item.width,

          item.height

        );

        offset += item.height + gap;

      }


      // ------------------------------------------------------
      // LEYENDA DE EXPORTACION
      // ------------------------------------------------------

      const legendX = width + 15;

      let legendY = 28;

      context.font = 'bold 13px Arial';

      context.fillStyle = '#172b40';

      context.fillText(
        'MODELOS CLIMÁTICOS',
        legendX,
        legendY
      );

      legendY += 24;

      context.font = '11px Arial';

      for (const model of legendModels) {

        context.fillStyle =

          this.modelColors()[model] ?? '#808080';

        context.fillRect(

          legendX,

          legendY - 10,

          12,

          10

        );

        context.strokeStyle = '#222222';

        context.lineWidth = 0.6;

        context.strokeRect(

          legendX,

          legendY - 10,

          12,

          10

        );

        context.fillStyle = '#222222';

        context.fillText(

          `${model.toUpperCase()} ${this.memberLabel(model)}`,

          legendX + 18,

          legendY

        );

        legendY += 18;

      }

      if (chartView === 'plume') {
        for (const [color, name] of [['#eddee1','Mín–Máx'],['#dcb7c0','P10–P90'],['#b87587','P25–P75']]) {
          context.fillStyle = color;
          context.fillRect(legendX, legendY - 10, 12, 10);
          context.fillStyle = '#222222';
          context.fillText(name, legendX + 18, legendY);
          legendY += 18;
        }
      }
      legendY += 12;

      context.fillStyle = '#000000';

      if (observed) {

        context.fillText(

          '— Observado',

          legendX,

          legendY

        );

        legendY += 18;

      }

      if (multimodel) {

        context.fillText(

          `- - ${label}`,

          legendX,

          legendY

        );

      }


      // ------------------------------------------------------
      // EXPORTAR PNG
      // ------------------------------------------------------

      canvas.toBlob(blob => {

        if (!blob) return;

        this.downloadBlob(

          blob,

          `SORIAN_ENSO_${view}_${chartView}_${mode}_${this.period}.png`

        );

      }, 'image/png');

    } catch (error) {

      console.error('Error exportando PNG:', error);

      window.alert(
        'No se pudo exportar el gráfico ENSO.'
      );

    }

  }


  // ==========================================================
  // 26. CONVERTIR SVG A IMAGEN
  // ==========================================================

  private svgToImage(

    svg: SVGSVGElement

  ): Promise<HTMLImageElement> {

    return new Promise((resolve, reject) => {

      const serializer = new XMLSerializer();

      const source = serializer.serializeToString(svg);

      const blob = new Blob(

        [source],

        { type: 'image/svg+xml;charset=utf-8' }

      );

      const url = URL.createObjectURL(blob);

      const image = new Image();

      image.onload = () => {

        URL.revokeObjectURL(url);

        resolve(image);

      };

      image.onerror = () => {

        URL.revokeObjectURL(url);

        reject(
          new Error('No se pudo convertir el SVG')
        );

      };

      image.src = url;

    });

  }


  // ==========================================================
  // 27. DESCARGA DE ARCHIVOS
  // ==========================================================

  private downloadBlob(

    blob: Blob,

    filename: string

  ): void {

    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');

    link.href = url;

    link.download = filename;

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(() => {

      URL.revokeObjectURL(url);

    }, 1000);

  }


  // ==========================================================
  // 28. CERRAR MODULO ENSO
  // ==========================================================

  close(): void {

    this.closed.emit();

  }

  @HostListener('document:keydown.escape')
  onEscape(): void {

    this.close();

  }


  // ==========================================================
  // 29. LIBERAR RECURSOS
  // ==========================================================

  ngOnDestroy(): void {

    this.destroyed = true;

    ++this.requestId;

    cancelAnimationFrame(this.renderFrame);

    this.resizeObserver?.disconnect();

  }

}
