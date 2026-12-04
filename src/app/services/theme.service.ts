import { Injectable, signal } from '@angular/core';
export type ThemeMode = 'light' | 'dark' | 'system';
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly media = window.matchMedia('(prefers-color-scheme: dark)');
  private readonly preference = signal<ThemeMode>('system');
  readonly mode = this.preference.asReadonly();
  private readonly resolved = signal<'light' | 'dark'>('dark');
  readonly effective = this.resolved.asReadonly();
  constructor() {
    try {
      const saved = localStorage.getItem('sorian-theme');
      if (saved === 'light' || saved === 'dark' || saved === 'system') this.preference.set(saved);
    } catch { /* Storage may be unavailable. */ }
    this.media.addEventListener('change', () => this.apply());
    this.apply();
  }
  set(mode: ThemeMode): void {
    this.preference.set(mode);
    try { localStorage.setItem('sorian-theme', mode); } catch { }
    this.apply();
  }
  private apply(): void {
    const mode = this.preference();
    const effective = mode === 'system' ? (this.media.matches ? 'dark' : 'light') : mode;
    this.resolved.set(effective);
    document.documentElement.dataset['theme'] = effective;
  }
}
