import type { UserOptions } from 'jspdf-autotable';
export interface AutoTableOptions extends UserOptions {
  /** Default: the direction of the first letter in the table. In `rtl` the first column is on the right. */
  direction?: 'rtl' | 'ltr';
  /** Name of an added font for words the main font cannot draw. */
  fallbackFont?: string;
}
/** The same call as jspdf-autotable. */
export function autoTable<T>(doc: T, options: AutoTableOptions): T;
export default autoTable;
