export type Align = 'start' | 'end' | 'left' | 'right' | 'center';
export type Direction = 'rtl' | 'ltr';
export interface TextOptions {
  /** Width of the box. Text wraps inside it. Default: up to the right margin. */
  width?: number;
  /** Default: `start`, the right side for Arabic and the left side for English. */
  align?: Align;
  lineGap?: number;
  /** Default: the direction of the first letter of each paragraph. */
  direction?: Direction;
  /** Font file or registered name for words the main font cannot draw. */
  fallbackFont?: string;
  /** Other doc.text options that apply to a single line, such as link or underline. */
  [option: string]: unknown;
}
export interface TableOptions {
  head?: unknown[];
  rows: unknown[][];
  x?: number;
  y?: number;
  width?: number;
  /** Relative column widths, such as [4, 1, 2]. */
  columns?: number[];
  align?: Align[];
  direction?: Direction;
  padding?: number;
  headFill?: string | null;
  border?: string;
  headFont?: string;
  fallbackFont?: string;
}
export interface Size { width: number; height: number; lines: string[] }
export function drawText<T>(doc: T, text: string, options?: TextOptions): T;
export function drawText<T>(doc: T, text: string, x?: number, y?: number, options?: TextOptions): T;
export function drawTable(doc: object, options: TableOptions): number;
export function measureText(doc: object, text: string, options?: Pick<TextOptions, 'width' | 'lineGap' | 'direction' | 'fallbackFont'>): Size;
