export const NINO_REGIONS = [
  { id: '12', name: 'Niño 1+2', west: 270, east: 280, south: -10, north: 0, color: '#ff79a6' },
  { id: '3', name: 'Niño 3', west: 210, east: 270, south: -5, north: 5, color: '#ffe052' },
  { id: '34', name: 'Niño 3.4', west: 190, east: 240, south: -5, north: 5, color: '#ff9a40' },
  { id: '4', name: 'Niño 4', west: 160, east: 210, south: -5, north: 5, color: '#43d9ff' }
] as const;

export class NinoEngine {
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, active: readonly string[]): void {
    const x = (lon: number) => lon / 360 * width;
    const y = (lat: number) => (90 - lat) / 180 * height;
    const scale = width / 2048;
    ctx.save();
    ctx.lineJoin = 'round';
    for (const r of NINO_REGIONS) {
      if (!active.includes(r.id)) continue;
      const left = x(r.west), top = y(r.north);
      const w = x(r.east) - left, h = y(r.south) - top;
      ctx.setLineDash(r.id === '34' ? [6 * scale, 4 * scale] : []);
      ctx.strokeStyle = '#17212b';
      ctx.lineWidth = 3.5 * scale;
      ctx.strokeRect(left, top, w, h);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.8 * scale;
      ctx.strokeRect(left, top, w, h);
      ctx.setLineDash([]);
      ctx.font = `bold ${11 * scale}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelY = r.id === '34' || r.id === '12' ? top + h + 9 * scale : top - 9 * scale;
      ctx.strokeStyle = '#17212b';
      ctx.lineWidth = 2.5 * scale;
      ctx.strokeText(r.name, left + w / 2, labelY);
      ctx.fillStyle = r.color;
      ctx.fillText(r.name, left + w / 2, labelY);
    }
    ctx.restore();
  }
}
