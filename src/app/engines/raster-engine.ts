import { geoEquirectangular, geoPath } from 'd3-geo';
import { merge } from 'topojson-client';

type MaskMode = 'land' | 'ocean' | 'all';

export class RasterEngine {
  private land?: HTMLCanvasElement;
  private earth?: HTMLImageElement;
  private maskPixels?: Uint8ClampedArray;
  private overlay = document.createElement('canvas');
  private readonly width = 4096;
  private readonly height = 2048;

  mode(variable: string): MaskMode {
    if (['sst', 'ssta'].includes(variable)) return 'ocean';
    if (['mx2t24', 'mx2t24a', 'mn2t24', 'mn2t24a'].includes(variable)) return 'land';
    return 'all';
  }

  setLand(topology: any): void {
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d')!;
    const land = merge(topology, topology.objects.countries.geometries);
    const projection = geoEquirectangular().rotate([-180, 0])
      .scale(this.width / (2 * Math.PI))
      .translate([this.width / 2, this.height / 2]).precision(0.1);
    ctx.beginPath();
    geoPath(projection, ctx)(land);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    this.land = canvas;
    this.maskPixels = ctx.getImageData(0, 0, this.width, this.height).data;
  }

  async loadEarth(): Promise<void> {
    const img = new Image();
    img.src = 'maps/textures/earth.jpg';
    await img.decode();
    this.earth = img;
  }

  visible(variable: string, lon: number, lat: number): boolean {
    const mode = this.mode(variable);
    if (mode === 'all' || !this.maskPixels) return true;
    const x = Math.min(this.width - 1, Math.floor(((lon % 360 + 360) % 360) / 360 * this.width));
    const y = Math.max(0, Math.min(this.height - 1, Math.floor((90 - lat) / 180 * this.height)));
    const land = this.maskPixels[(y * this.width + x) * 4 + 3] >= 128;
    return mode === 'land' ? land : !land;
  }

  drawBase(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (!this.earth) return;
    const img = this.earth;
    const half = img.naturalWidth / 2;
    // Standard texture: -180..180; WAYRA: 0..360.
    ctx.drawImage(img, half, 0, half, img.naturalHeight, 0, 0, width / 2, height);
    ctx.drawImage(img, 0, 0, half, img.naturalHeight, width / 2, 0, width / 2, height);
  }

  drawMasked(ctx: CanvasRenderingContext2D, width: number, height: number,
             variable: string, draw: (target: CanvasRenderingContext2D) => void): void {
    const mode = this.mode(variable);
    if (mode === 'all' || !this.land) { draw(ctx); return; }
    const canvas = this.overlay;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height;
    }
    const target = canvas.getContext('2d')!;
    target.clearRect(0, 0, width, height);
    target.save();
    draw(target);
    target.restore();
    target.save();
    target.globalCompositeOperation = mode === 'land' ? 'destination-in' : 'destination-out';
    target.drawImage(this.land, 0, 0, width, height);
    target.restore();
    ctx.drawImage(canvas, 0, 0);
  }
}
