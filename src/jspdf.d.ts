export type Align = 'start' | 'end' | 'left' | 'right' | 'center';
export type Direction = 'rtl' | 'ltr';
export interface TextOptions {
  /** The edge that x names. Default: `start`, the right edge for Arabic and the left edge for English. */
  align?: Align;
  /** Text wraps at this width. */
  maxWidth?: number;
  /** Line height as a multiple of the font size. Default 1.6. */
  lineHeightFactor?: number;
  /** Default: the direction of the first letter of each paragraph. */
  direction?: Direction;
  /** Name of an added font for words the main font cannot draw. */
  fallbackFont?: string;
}
export interface TableOptions {
  head?: unknown[];
  rows: unknown[][];
  x?: number;
  y?: number;
  width?: number;
  margin?: number;
  /** Relative column widths, such as [4, 1, 2]. */
  columns?: number[];
  align?: Align[];
  direction?: Direction;
  padding?: number;
  headFill?: string | null;
  border?: string;
  lineHeightFactor?: number;
  headFont?: string;
  fallbackFont?: string;
}
export interface Size { width: number; height: number; lines: string[] }
export function drawText<T>(doc: T, text: string, x: number, y: number, options?: TextOptions): T;
export function drawTable(doc: object, options: TableOptions): number;
export function measureText(doc: object, text: string, options?: Omit<TextOptions, 'align'>): Size;
