// Planted TS2315: State is not generic, so State<string> is an error that skipLibCheck true hides.
export interface State { count: number }
export type Snapshot = State<string>
