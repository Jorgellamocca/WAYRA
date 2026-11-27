import type { ClimateField } from '../services/climate-data.service';

type Point = [number, number];
type Segment = [Point, Point];
interface Style { value: number; color: string; }

// Marching squares on cell centers, including the cyclic longitude seam.
export class ContourEngine {
  private cachedField?: ClimateField;
  private cached: { style: Style; segments: Segment[] }[] = [];

  supports(variable: string): boolean {
    return ['sst', 'ssta', 'msl', 'msla'].includes(variable);
  }

  private styles(field: ClimateField): Style[] {
    const { variable, type } = field.dataset;
    const anomaly = type === 'anom' || ['ssta', 'msla'].includes(variable);
    const sst = ['sst', 'ssta'].includes(variable);
    if (sst && !anomaly) return [
      { value: 26, color: '#00b83f' }, { value: 27, color: '#a020f0' },
      { value: 28.5, color: '#ffdf00' }, { value: 29, color: '#00e5ff' }
    ];
    const { min, max } = field.file.statistics;
    if (min === null || max === null || !Number.isFinite(min) || !Number.isFinite(max)) return [];
    const step = anomaly ? (sst ? 0.5 : 1) : 2;
    const result: Style[] = [];
    for (let v = Math.ceil(min / step) * step; v <= max; v += step) {
      result.push({ value: v, color: !anomaly ? '#171717' : v < 0 ? '#164d9b' : v > 0 ? '#a51525' : '#222222' });
    }
    return result;
  }

  private segments(field: ClimateField, value: number): Segment[] {
    const { nx, ny, lon, lat } = field.dataset.grid;
    const a = field.values;
    const result: Segment[] = [];
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx; i++) {
        const k = (i + 1) % nx;
        const z = [a[j*nx+i], a[j*nx+k], a[(j+1)*nx+k], a[(j+1)*nx+i]];
        if (!z.every(Number.isFinite)) continue;
        const x = lon[i], x2 = k === 0 ? lon[0]+360 : lon[k];
        const p: Point[] = [[x,lat[j]], [x2,lat[j]], [x2,lat[j+1]], [x,lat[j+1]]];
        const hits: Point[] = [];
        for (let e = 0; e < 4; e++) {
          const f = (e+1)%4;
          if ((z[e] >= value) === (z[f] >= value)) continue;
          const t = (value-z[e])/(z[f]-z[e]);
          hits.push([p[e][0]+t*(p[f][0]-p[e][0]), p[e][1]+t*(p[f][1]-p[e][1])]);
        }
        if (hits.length === 2) result.push([hits[0],hits[1]]);
        else if (hits.length === 4) {
          const q = (z[0]-value)*(z[2]-value)-(z[1]-value)*(z[3]-value);
          if (q >= 0) result.push([hits[0],hits[1]], [hits[2],hits[3]]);
          else result.push([hits[0],hits[3]], [hits[1],hits[2]]);
        }
      }
    }
    return result;
  }

  draw(ctx: CanvasRenderingContext2D, field: ClimateField, width: number, height: number): void {
    if (!this.supports(field.dataset.variable)) return;
    if (this.cachedField !== field) {
      this.cached = this.styles(field).map(style => ({style, segments: this.segments(field, style.value)}));
      this.cachedField = field;
    }
    const scale = width/2048;
    const occupied = new Set<string>();
    ctx.save();
    ctx.font = `bold ${12*scale}px Arial`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const {style, segments} of this.cached) {
      ctx.strokeStyle = style.color;
      ctx.lineWidth = (style.value === 0 ? 1.7 : 1.1)*scale;
      ctx.beginPath();
      for (const [a,b] of segments) {
        for (const shift of [0,-360]) {
          const x1 = (a[0]+shift)*width/360, x2 = (b[0]+shift)*width/360;
          if (x2 < 0 || x1 > width) continue;
          ctx.moveTo(x1,(90-a[1])*height/180);
          ctx.lineTo(x2,(90-b[1])*height/180);
        }
      }
      ctx.stroke();
      ctx.fillStyle = style.color;
      for (const [a,b] of segments) {
        const x = ((a[0]+b[0])/2)*width/360;
        const y = (90-(a[1]+b[1])/2)*height/180;
        if (x < 30*scale || x > width-30*scale || y < 20*scale || y > height-20*scale) continue;
        const key = `${Math.floor(x/(105*scale))}:${Math.floor(y/(65*scale))}`;
        if (occupied.has(key)) continue;
        occupied.add(key);
        ctx.fillText(String(style.value),x,y-7*scale);
      }
    }
    ctx.restore();
  }
}
