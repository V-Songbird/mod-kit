export declare const FORMAT: 'mod-kit-probe/1'
export declare const LIMITS: Readonly<Record<string, number>>
export declare function shapeOf(value: unknown, limits?: Readonly<Record<string, number>>, depth?: number): string
export declare function createRecorder(
  limits?: Readonly<Record<string, number>>,
  saved?: unknown,
): {
  recordEvent(name: string, e: unknown): boolean
  recordRender(component: string, requestId: string, props: unknown, surface?: string): boolean
  toJSON(): {
    format: string
    events: Record<string, { n: number; shapes: Record<string, number>; other: number }>
    renders: Record<string, { n: number; ids: string[]; props: Record<string, number>; other: number; surfaces: Record<string, number> }>
    dropped: number
    bytes: number
  }
}
export declare const SELF: 'mod-kit-probe'
export declare const FLUSH_EVERY: number
export type ProbeStore = { get(): Promise<unknown>; set(value: unknown): Promise<unknown> }
export declare function createProbe(
  limits?: Readonly<Record<string, number>>,
  flushEvery?: number,
): {
  hear(name: string, e: unknown, from: string | undefined, store: ProbeStore): Promise<void>
  draw(e: { component: string; requestId: string; props: unknown; surface?: string }, store: ProbeStore): Promise<void>
}
