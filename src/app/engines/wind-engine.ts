import * as THREE from 'three';

// ======================================================
// CONFIGURACIÓN DEL VIENTO
// ======================================================

export interface WindGrid {
  nx: number;
  ny: number;
  lon0: number;
  lat0: number;
  dx: number;
  dy: number;
  u: Float32Array;
  v: Float32Array;
}

export interface WindConfig {
  enabled: boolean;
  autoDensity: boolean;
  density: number;
  spacing: number;
  width: number;
  tail: number;
  speed: number;
  maxTrailPixels: number;
  opacity: number;
}

interface GeoPoint {
  lon: number;
  lat: number;
}

interface ScreenPoint {
  x: number;
  y: number;
}

interface Particle extends GeoPoint {
  age: number;
  life: number;
  history: GeoPoint[];
  historyElapsed: number;
}

export interface WindProjection {

  width: number;
  height: number;

  project(
    lon: number,
    lat: number
  ): ScreenPoint | null;

  inverse(
    x: number,
    y: number
  ): GeoPoint | null;

  visibleArea?: number;
}

// ======================================================
// MOTOR DE PARTÍCULAS
// ======================================================

export class WindEngine {

  private readonly RAD = Math.PI / 180;
  private readonly EARTH = 6371000;

  private readonly MAX_PARTICLES = 6000;
  private readonly MAX_LATITUDE = 85;
  private readonly MIN_WIND = 0.15;
  private readonly INTEGRATION_STEP = 1800;
  private readonly TARGET_FPS = 35;

  private grid?: WindGrid;

  private particles: Particle[] = [];

  private projection?: WindProjection;



  private geometry = new THREE.BufferGeometry();

  private material: THREE.ShaderMaterial;

  private positions = new Float32Array(0);
  private alphas = new Float32Array(0);

  private positionAttribute!: THREE.BufferAttribute;
  private alphaAttribute!: THREE.BufferAttribute;

  readonly mesh: THREE.Mesh;

  // ====================================================
  // CONFIGURACIÓN ORIGINAL DE WAYRA
  // ====================================================

  config: WindConfig = {

    enabled: true,

    autoDensity: true,

    density: 2500,

    spacing: 25,

    width: 2.2,

    tail: 12,

    speed: 0.5,

    maxTrailPixels: 28,

    opacity: 1

  };

  constructor() {

    // ==================================================
    // SHADERS GPU
    // ==================================================

    this.material = new THREE.ShaderMaterial({

      transparent: true,

      depthTest: false,

      depthWrite: false,

      side: THREE.DoubleSide,

      uniforms: {

        uOpacity: { value: 1 }

      },

      vertexShader: `

        attribute float aAlpha;

        varying float vAlpha;

        void main() {

          vAlpha = aAlpha;

          gl_Position = vec4(
            position.xy,
            0.0,
            1.0
          );

        }

      `,

      fragmentShader: `

        uniform float uOpacity;

        varying float vAlpha;

        void main() {

          gl_FragColor = vec4(

            1.0,
            1.0,
            1.0,

            vAlpha * uOpacity

          );

        }

      `

    });

    this.allocateGeometry(1);

    this.mesh = new THREE.Mesh(

      this.geometry,

      this.material

    );

    this.mesh.frustumCulled = false;

    this.mesh.renderOrder = 100;

  }

  // ====================================================
  // ASIGNAR COMPONENTES U Y V
  // ====================================================

  setData(grid: WindGrid): void {

    const size = grid.nx * grid.ny;

    if (

      grid.u.length !== size ||

      grid.v.length !== size ||

      grid.nx < 2 ||

      grid.ny < 2 ||

      grid.dx === 0 ||

      grid.dy === 0

    ) {

      throw new Error(
        'Dimensiones incorrectas de U/V'
      );

    }

    this.grid = grid;

    this.reset();

  }

  clearData(): void {

    this.grid = undefined;

    this.particles = [];

    this.geometry.setDrawRange(0, 0);

  }

  // ====================================================
  // PROYECCIÓN 2D / 3D
  // ====================================================

  setProjection(
    projection: WindProjection
  ): void {

    this.projection = projection;
    this.updateDensity();

  }

  // ====================================================
  // CONFIGURACIÓN DINÁMICA
  // ====================================================

  configure(
    options: Partial<WindConfig>
  ): void {

    Object.assign(
      this.config,
      options
    );

    this.config.spacing = Math.max(
      1, this.config.spacing
    );

    this.config.tail = Math.max(
      2, Math.min(40, Math.round(this.config.tail))
    );

    this.config.speed = Math.max(
      0, this.config.speed
    );

    this.config.width = Math.max(
      0.1, this.config.width
    );

    this.config.maxTrailPixels = Math.max(
      1, this.config.maxTrailPixels
    );

    this.config.opacity = THREE.MathUtils.clamp(
      this.config.opacity, 0, 1
    );

    this.material.uniforms['uOpacity'].value =
      this.config.opacity;

    this.mesh.visible =
      this.config.enabled;

    this.updateDensity();

  }

  get particleCount(): number {

    return this.particles.length;

  }

  // ====================================================
  // LONGITUD 0–360
  // ====================================================

  private wrapLon(lon: number): number {

    return ((lon % 360) + 360) % 360;

  }

  // ====================================================
  // INTERPOLACIÓN BILINEAL
  // ====================================================

  private sample(

    data: Float32Array,

    lon: number,

    lat: number

  ): number {

    const g = this.grid;

    if (!g) return NaN;

    const x = (

      ((lon - g.lon0) / g.dx) % g.nx

      + g.nx

    ) % g.nx;

    const y = (lat - g.lat0) / g.dy;

    if (

      !Number.isFinite(x) ||

      !Number.isFinite(y) ||

      y < 0 ||

      y > g.ny - 1

    ) {

      return NaN;

    }

    const i = Math.floor(x);

    const j = Math.min(

      g.ny - 2,

      Math.floor(y)

    );

    const fx = x - i;
    const fy = y - j;

    const ii = (i + 1) % g.nx;

    const a = data[j * g.nx + i];

    const b = data[j * g.nx + ii];

    const c = data[(j + 1) * g.nx + i];

    const d = data[(j + 1) * g.nx + ii];

    if (

      !Number.isFinite(a) ||

      !Number.isFinite(b) ||

      !Number.isFinite(c) ||

      !Number.isFinite(d)

    ) {

      return NaN;

    }

    return (

      (1 - fy) * (

        (1 - fx) * a + fx * b

      ) +

      fy * (

        (1 - fx) * c + fx * d

      )

    );

  }

  // ====================================================
  // COMPONENTES DEL VIENTO
  // ====================================================

  windAt(

    lon: number,

    lat: number

  ): { u: number; v: number; speed: number } | null {

    if (!this.grid) return null;

    const u = this.sample(

      this.grid.u,

      lon,

      lat

    );

    const v = this.sample(

      this.grid.v,

      lon,

      lat

    );

    if (

      !Number.isFinite(u) ||

      !Number.isFinite(v)

    ) {

      return null;

    }

    return {

      u,

      v,

      speed: Math.hypot(u, v)

    };

  }

  // ====================================================
  // DESPLAZAMIENTO GEOGRÁFICO
  // ====================================================

  private geoStep(

    point: GeoPoint,

    u: number,

    v: number,

    seconds: number

  ): GeoPoint | null {

    const cosLat = Math.cos(

      point.lat * this.RAD

    );

    if (Math.abs(cosLat) < 0.087) {

      return null;

    }

    const lat = point.lat +

      v * seconds /

      this.EARTH /

      this.RAD;

    if (

      Math.abs(lat) >

      this.MAX_LATITUDE

    ) {

      return null;

    }

    const lon = this.wrapLon(

      point.lon +

      u * seconds /

      (this.EARTH * cosLat) /

      this.RAD

    );

    return { lon, lat };

  }

  // ====================================================
  // INTEGRACIÓN RUNGE-KUTTA RK2
  // ====================================================

  private rk2(

    point: GeoPoint,

    seconds: number

  ): GeoPoint | null {

    const a = this.windAt(

      point.lon,

      point.lat

    );

    if (

      !a ||

      a.speed < this.MIN_WIND

    ) {

      return null;

    }

    const mid = this.geoStep(

      point,

      a.u,

      a.v,

      seconds / 2

    );

    if (!mid) return null;

    const b = this.windAt(

      mid.lon,

      mid.lat

    );

    if (!b) return null;

    return this.geoStep(

      point,

      b.u,

      b.v,

      seconds

    );

  }

  private advancePoint(

    point: GeoPoint,

    seconds: number

  ): GeoPoint | null {

    const steps = Math.max(

      1,

      Math.ceil(

        Math.abs(seconds) /

        this.INTEGRATION_STEP

      )

    );

    const dt = seconds / steps;

    let current = point;

    for (let i = 0; i < steps; i++) {

      const next = this.rk2(

        current,

        dt

      );

      if (!next) return null;

      current = next;

    }

    return current;

  }

  // ====================================================
  // GENERAR PARTÍCULAS VISIBLES
  // ====================================================

  private seedParticle(): Particle {

    const p = this.projection;

    let point: GeoPoint = {

      lon: Math.random() * 360,

      lat: Math.asin(

        Math.random() * 1.99 - 0.995

      ) / this.RAD

    };

    if (p) {

      for (let i = 0; i < 30; i++) {

        const candidate = p.inverse(

          Math.random() * p.width,

          Math.random() * p.height

        );

        if (!candidate) continue;

        if (

          Math.abs(candidate.lat) >

          this.MAX_LATITUDE

        ) continue;

        const wind = this.windAt(

          candidate.lon,

          candidate.lat

        );

        if (

          wind &&

          wind.speed >= this.MIN_WIND

        ) {

          point = candidate;

          break;

        }

      }

    }

    const life = 7 + Math.random() * 10;

    const particle: Particle = {

      ...point,

      age: Math.random() * life * 0.8,

      life,

      history: [{ ...point }],
      historyElapsed: 0

    };

    // Generar historial inicial hacia atrás.
    // Evita que todas las partículas comiencen como puntos.

    const seconds =

      216000 *

      this.config.speed /

      this.TARGET_FPS;

    let back = point;

    for (

      let j = 1;

      j < this.config.tail;

      j++

    ) {

      const next = this.advancePoint(

        back,

        -seconds

      );

      if (!next) break;

      particle.history.unshift(next);

      back = next;

    }

    return particle;

  }

  // ====================================================
  // DENSIDAD AUTOMÁTICA
  // ====================================================

  private updateDensity(): void {

    if (

      !this.grid ||

      !this.projection

    ) return;

    const p = this.projection;

    const area = p.visibleArea ??

      p.width * p.height;

    const desired = this.config.autoDensity

      ? Math.round(

          area /

          this.config.spacing ** 2

        )

      : this.config.density;

    const count = Math.max(

      100,

      Math.min(

        this.MAX_PARTICLES,

        Math.round(desired)

      )

    );

    while (

      this.particles.length < count

    ) {

      this.particles.push(

        this.seedParticle()

      );

    }

    if (

      this.particles.length > count

    ) {

      this.particles.length = count;

    }

    this.allocateGeometry(count);

  }

  // ====================================================
  // MEMORIA GPU
  // ====================================================

  private allocateGeometry(
    count: number
  ): void {

    const capacity =

      Math.max(1, count) *

      Math.max(1, this.config.tail - 1) *

      6;

    if (

      this.positions.length >= capacity * 3

    ) return;

    this.geometry.dispose();

    this.positions = new Float32Array(

      capacity * 3

    );

    this.alphas = new Float32Array(

      capacity

    );

    this.positionAttribute =

      new THREE.BufferAttribute(

        this.positions,

        3

      ).setUsage(

        THREE.DynamicDrawUsage

      );

    this.alphaAttribute =

      new THREE.BufferAttribute(

        this.alphas,

        1

      ).setUsage(

        THREE.DynamicDrawUsage

      );

    this.geometry.setAttribute(

      'position',

      this.positionAttribute

    );

    this.geometry.setAttribute(

      'aAlpha',

      this.alphaAttribute

    );

    this.geometry.setDrawRange(0, 0);

  }

  // ====================================================
  // REINICIAR PARTÍCULAS
  // ====================================================

  reset(): void {

    this.particles = [];

    this.geometry.setDrawRange(0, 0);

    this.updateDensity();

  }

  // ====================================================
  // ACTUALIZAR MOVIMIENTO
  // ====================================================

  update(dt: number): void {

    if (

      !this.config.enabled ||

      !this.grid ||

      !this.projection

    ) return;

    const delta = Math.min(Math.max(dt, 0), 0.08);
    if (delta === 0 || this.config.speed === 0) return;

    const seconds =

      delta *

      216000 *

      this.config.speed;

    const p = this.projection;

    for (

      let i = 0;

      i < this.particles.length;

      i++

    ) {

      const particle = this.particles[i];

      particle.age +=

        delta * this.config.speed;

      const screen = p.project(

        particle.lon,

        particle.lat

      );

      if (

        particle.age > particle.life ||

        !screen ||

        screen.x < -30 ||

        screen.x > p.width + 30 ||

        screen.y < -30 ||

        screen.y > p.height + 30

      ) {

        this.particles[i] =

          this.seedParticle();

        continue;

      }

      const next = this.advancePoint(

        particle,

        seconds

      );

      if (!next) {

        this.particles[i] =

          this.seedParticle();

        continue;

      }

      particle.lon = next.lon;

      particle.lat = next.lat;

      // The head moves every frame; historical samples retain the original cadence.
      particle.historyElapsed += delta;
      if (particle.historyElapsed >= 1 / this.TARGET_FPS) {
        particle.historyElapsed %= 1 / this.TARGET_FPS;
        particle.history.push(next);
      }
      while (particle.history.length > this.config.tail - 1) {
        particle.history.shift();
      }
    }
  }

  // ====================================================
  // LIMITAR LONGITUD DE ESTELAS EN PÍXELES
  // ====================================================

  private screenHistory(

    particle: Particle

  ): ScreenPoint[] {

    const p = this.projection!;

    const history = particle.history;
    const head = p.project(particle.lon, particle.lat);
    if (!head) return [];
    const result: ScreenPoint[] = [head];

    let remaining =

      this.config.maxTrailPixels;

    for (

      let i = history.length - 1;

      i >= 0;

      i--

    ) {

      const point = history[i];

      const screen = p.project(

        point.lon,

        point.lat

      );

      if (!screen) break;

      if (result.length === 0) {

        result.push(screen);

        continue;

      }

      const previous =

        result[result.length - 1];

      const dx = screen.x - previous.x;

      const dy = screen.y - previous.y;

      const distance = Math.hypot(dx, dy);

      if (distance < 0.001) continue;

      // Evitar líneas que crucen el mapa completo.

      if (

        distance > p.width / 2

      ) break;

      if (distance > remaining) {

        const f = remaining / distance;

        result.push({

          x: previous.x + dx * f,

          y: previous.y + dy * f

        });

        break;

      }

      result.push(screen);

      remaining -= distance;

      if (remaining <= 0) break;

    }

    return result.reverse();

  }

  // ====================================================
  // ESTELAS TIPO ESTRELLA FUGAZ
  // ====================================================

  draw(): void {

    if (!this.config.enabled || !this.grid || !this.projection) return;

    const p = this.projection;

    if (p.width <= 0 || p.height <= 0) return;

    let vertex = 0;

    const write = (

      x: number,

      y: number,

      alpha: number

    ): void => {

      this.positions[vertex * 3] =

        x / p.width * 2 - 1;

      this.positions[vertex * 3 + 1] =

        1 - y / p.height * 2;

      this.positions[vertex * 3 + 2] = 0;

      this.alphas[vertex] = alpha;

      vertex++;

    };

    for (const particle of this.particles) {

      const points = this.screenHistory(

        particle

      );

      const n = points.length;

      if (n < 2) continue;

      for (let j = 0; j < n - 1; j++) {

        const a = points[j];

        const b = points[j + 1];

        const dx = b.x - a.x;

        const dy = b.y - a.y;

        const length = Math.hypot(dx, dy);

        if (length < 0.001) continue;

        const nx = -dy / length;

        const ny = dx / length;

        const t0 = j / (n - 1);

        const t1 = (j + 1) / (n - 1);

        // Cola fina y cabeza gruesa.

        const w0 =

          this.config.width *

          0.5 *

          (0.12 + 0.88 * t0);

        const w1 =

          this.config.width *

          0.5 *

          (0.12 + 0.88 * t1);

        // Transparencia progresiva.

        const alpha0 = Math.pow(t0, 1.5);

        const alpha1 = Math.pow(t1, 1.5);

        const ax1 = a.x + nx * w0;
        const ay1 = a.y + ny * w0;

        const ax2 = a.x - nx * w0;
        const ay2 = a.y - ny * w0;

        const bx1 = b.x + nx * w1;
        const by1 = b.y + ny * w1;

        const bx2 = b.x - nx * w1;
        const by2 = b.y - ny * w1;

        if (

          vertex + 6 >

          this.alphas.length

        ) break;

        // Primer triángulo.

        write(ax1, ay1, alpha0);

        write(ax2, ay2, alpha0);

        write(bx1, by1, alpha1);

        // Segundo triángulo.

        write(ax2, ay2, alpha0);

        write(bx2, by2, alpha1);

        write(bx1, by1, alpha1);

      }

    }

    this.positionAttribute.clearUpdateRanges();
    this.alphaAttribute.clearUpdateRanges();
    if (vertex > 0) {
      this.positionAttribute.addUpdateRange(0, vertex * 3);
      this.alphaAttribute.addUpdateRange(0, vertex);
    }
    this.positionAttribute.needsUpdate = vertex > 0;

    this.alphaAttribute.needsUpdate = vertex > 0;

    this.geometry.setDrawRange(

      0,

      vertex

    );

  }

  // ====================================================
  // LIBERAR MEMORIA
  // ====================================================

  dispose(): void {

    this.particles = [];

    this.grid = undefined;

    this.mesh.removeFromParent();

    this.geometry.dispose();

    this.material.dispose();

  }

}
