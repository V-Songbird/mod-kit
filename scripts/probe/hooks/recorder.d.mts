export declare const FORMAT: 'mod-kit-probe/1'
export declare const LIMITS: Readonly<Record<string, number>>
export declare function shapeOf(value: unknown, limits?: Readonly<Record<string, number>>, depth?: number): string
export declare function createRecorder(
  limits?: Readonly<Record<string, number>>,
  saved?: unknown,
): {
  recordEvent(name: string, e: unknown): void
  recordRender(component: string, requestId: string, props: unknown, surface?: string): void
  toJSON(): {
    format: string
    events: Record<string, { n: number; shapes: Record<string, number>; other: number }>
    renders: Record<string, { n: number; ids: string[]; props: Record<string, number>; other: number; surfaces: Record<string, number> }>
    dropped: number
    bytes: number
  }
}
