import * as THREE from 'three';
import { mesh } from 'topojson-client';

export interface GeographicLayer {
  id: string;
  name: string;
  file: string;
  color: string;
  opacity: number;
}

export const GEOGRAPHIC_LAYERS: GeographicLayer[] = [
  {
    id: 'departamentos',
    name: 'Departamentos',
    file: 'departamentos.json',
    color: '#ffffff',
    opacity: 1
  },
  {
    id: 'provincias',
    name: 'Provincias',
    file: 'provincias.json',
    color: '#ffdc73',
    opacity: 0.85
  },
  {
    id: 'distritos',
    name: 'Distritos',
    file: 'distritos.json',
    color: '#bfcbd2',
    opacity: 0.65
  },
  {
    id: 'cuencas',
    name: 'Cuencas hidrográficas',
    file: 'cuencas.json',
    color: '#00d9ff',
    opacity: 0.95
  },
  {
    id: 'direcciones_zonales',
    name: 'Direcciones zonales',
    file: 'direcciones_zonales.json',
    color: '#ff8c42',
    opacity: 1
  }
];

type ViewMode = '2D' | '3D';

export class GeographicEngine {

  readonly group = new THREE.Group();

  private mode: ViewMode = '3D';

  private cache = new Map<string, number[][][]>();

  private pending = new Map<
    string, Promise<number[][][]>
  >();

  private objects = new Map<
    string, THREE.LineSegments
  >();

  private active = new Set<string>();

  private destroyed = false;

  // ==========================================
  // CARGAR TOPOJSON
  // ==========================================

  private async load(
    layer: GeographicLayer
  ): Promise<number[][][]> {

    const cached = this.cache.get(layer.id);

    if (cached) return cached;

    const existing = this.pending.get(layer.id);

    if (existing) return existing;

    const request = this.fetchLayer(layer);

    this.pending.set(layer.id, request);

    try {

      const coordinates = await request;

      if (!this.destroyed) {
        this.cache.set(layer.id, coordinates);
      }

      return coordinates;

    } finally {

      this.pending.delete(layer.id);

    }
  }

  private async fetchLayer(
    layer: GeographicLayer
  ): Promise<number[][][]> {

    const response = await fetch(
      `maps/peru/${layer.file}`
    );

    if (!response.ok) {
      throw new Error(
        `No se pudo cargar ${layer.name}`
      );
    }

    const topology = await response.json();

    const object = topology.objects?.[layer.id];

    if (topology.type !== 'Topology' || !object) {
      throw new Error(
        `TopoJSON incorrecto: ${layer.file}`
      );
    }

    const boundaries = mesh(topology, object);

    return boundaries.coordinates;
  }

  // ==========================================
  // COORDENADAS GEOGRÁFICAS
  // ==========================================

  private project(
    lon: number,
    lat: number
  ): [number, number, number] {

    if (this.mode === '3D') {

      const phi = lat * Math.PI / 180;
      const theta = lon * Math.PI / 180;

      const radius = 1.0015;

      return [
        radius * Math.cos(phi) * Math.cos(theta),
        radius * Math.sin(phi),
        -radius * Math.cos(phi) * Math.sin(theta)
      ];
    }

    lon = ((lon % 360) + 360) % 360;

    return [
      lon / 360 * 4 - 2,
      lat / 90,
      0.002
    ];
  }

  // ==========================================
  // CREAR GEOMETRÍA VECTORIAL
  // ==========================================

  private createGeometry(
    layer: GeographicLayer,
    coordinates: number[][][]
  ): THREE.LineSegments {

    const positions: number[] = [];

    for (const line of coordinates) {

      for (let i = 1; i < line.length; i++) {

        const a = line[i - 1];
        const b = line[i];

        if (
          !Number.isFinite(a[0]) ||
          !Number.isFinite(a[1]) ||
          !Number.isFinite(b[0]) ||
          !Number.isFinite(b[1])
        ) continue;

        const p1 = this.project(a[0], a[1]);
        const p2 = this.project(b[0], b[1]);

        if (
          this.mode === '2D' &&
          Math.abs(p2[0] - p1[0]) > 2
        ) continue;

        positions.push(
          p1[0], p1[1], p1[2],
          p2[0], p2[1], p2[2]
        );
      }
    }

    const geometry = new THREE.BufferGeometry();

    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        positions, 3
      )
    );

    const material = new THREE.LineBasicMaterial({
      color: layer.color,
      transparent: true,
      opacity: layer.opacity,
      depthTest: true,
      depthWrite: false
    });

    const lines = new THREE.LineSegments(
      geometry,
      material
    );

    lines.renderOrder = 10;

    return lines;
  }

  // ==========================================
  // ACTIVAR O DESACTIVAR CAPAS
  // ==========================================

  async setVisible(
    id: string,
    visible: boolean
  ): Promise<void> {

    const layer = GEOGRAPHIC_LAYERS.find(
      item => item.id === id
    );

    if (!layer || this.destroyed) return;

    if (!visible) {

      this.active.delete(id);

      const object = this.objects.get(id);

      if (object) object.visible = false;

      return;
    }

    this.active.add(id);

    const existing = this.objects.get(id);

    if (existing) {
      existing.visible = true;
      return;
    }

    try {

      const coordinates = await this.load(layer);

      if (
        this.destroyed ||
        !this.active.has(id) ||
        this.objects.has(id)
      ) return;

      const object = this.createGeometry(
        layer,
        coordinates
      );

      this.objects.set(id, object);

      this.group.add(object);

    } catch (error) {

      this.active.delete(id);

      throw error;

    }
  }

  // ==========================================
  // CAMBIAR ENTRE 2D Y 3D
  // ==========================================

  setMode(mode: ViewMode): void {

    if (this.mode === mode) return;

    this.mode = mode;

    this.clearObjects();

    for (const id of this.active) {

      const layer = GEOGRAPHIC_LAYERS.find(
        item => item.id === id
      );

      const coordinates = this.cache.get(id);

      if (!layer || !coordinates) continue;

      const object = this.createGeometry(
        layer,
        coordinates
      );

      this.objects.set(id, object);

      this.group.add(object);
    }
  }

  // ==========================================
  // LIBERAR RECURSOS
  // ==========================================

  private clearObjects(): void {

    for (const object of this.objects.values()) {

      this.group.remove(object);

      object.geometry.dispose();

      const material =
        object.material as THREE.Material;

      material.dispose();
    }

    this.objects.clear();
  }

  dispose(): void {

    this.destroyed = true;

    this.clearObjects();

    this.cache.clear();
    this.pending.clear();
    this.active.clear();
  }
}