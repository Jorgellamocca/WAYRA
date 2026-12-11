export class TopographicEngine {
  private masks = new Map<number, {canvas: HTMLCanvasElement; pixels: Uint8Array}>();
  private overlay = document.createElement('canvas');
  private readonly levels = [1000, 925, 850];

  private pending = new Map<number, Promise<void>>();
  async load(level: number | null): Promise<void> {
    if (level === null || !this.levels.includes(level) || this.masks.has(level)) return;
    let task = this.pending.get(level);
    if (!task) {
      task = this.loadMask(level).finally(() => this.pending.delete(level));
      this.pending.set(level, task);
    }
    await task;
  }
  private async loadMask(level: number): Promise<void> {
    if (level === null || !this.levels.includes(level) || this.masks.has(level)) return;
    const image = new Image();
    image.src = `maps/masks/mask_${level}.png`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    if (canvas.width !== 3600 || canvas.height !== 1800) throw new Error('Dimensiones de máscara incorrectas');
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < pixels.length; i++) {
      pixels[i] = data.data[i * 4] >= 128 ? 255 : 0;
      data.data[i * 4 + 3] = pixels[i];
    }
    ctx.putImageData(data, 0, 0);
    this.masks.set(level, {canvas, pixels});
  }

  visible(level: number | null, lon: number, lat: number): boolean {
    const mask = level === null ? undefined : this.masks.get(level);
    if (!mask) return true;
    const w = mask.canvas.width, h = mask.canvas.height;
    const x = Math.floor(((lon % 360 + 360) % 360) / 360 * w);
    const y = Math.max(0, Math.min(h - 1, Math.floor((90 - lat) / 180 * h)));
    return mask.pixels[y * w + x] !== 0;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, level: number | null,
       draw: (target: CanvasRenderingContext2D) => void): void {
    const mask = level === null ? undefined : this.masks.get(level);
    if (!mask) { draw(ctx); return; }
    const c = this.overlay;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const target = c.getContext('2d')!;
    target.clearRect(0, 0, w, h);
    draw(target);
    target.save();
    target.globalCompositeOperation = 'destination-in';
    target.imageSmoothingEnabled = false;
    target.drawImage(mask.canvas, 0, 0, w, h);
    target.restore();
    ctx.drawImage(c, 0, 0);
  }
}
