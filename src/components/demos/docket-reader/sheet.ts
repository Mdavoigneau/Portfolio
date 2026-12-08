/**
 * A farm's Hectare Log, Dockets sheet, as a small grid: the miniature's stand-in for the Excel
 * workbook the production scripts open through ExcelScript. A cell holds a value, or a formula in
 * R1C1 notation (what getFormulasR1C1 returns), whose value the grid works out as Excel would.
 * Rows and columns count from 0 here; Excel's row numbers are one more.
 */

/** A cell as getValues() returns it; "" is an empty cell. */
export type CellValue = string | number | boolean;

export interface Sheet {
  values: CellValue[][];
  /** "" where a cell has no formula. */
  formulas: string[][];
  /** Each cell's number format: "General", "d/mm/yyyy", "0.0", "0.00". */
  formats: string[][];
}

export function cloneSheet(s: Sheet): Sheet {
  return {
    values: s.values.map((row) => row.slice()),
    formulas: s.formulas.map((row) => row.slice()),
    formats: s.formats.map((row) => row.slice()),
  };
}

/** Grows the used range down to row r, with empty cells. A new row takes the number formats of
    the row above, as a formatted column does. */
function reach(s: Sheet, r: number): void {
  const width = s.values[0]?.length ?? 0;
  while (s.values.length <= r) {
    const above = s.formats[s.formats.length - 1];
    s.values.push(Array<CellValue>(width).fill(""));
    s.formulas.push(Array<string>(width).fill(""));
    s.formats.push(above && s.formats.length > 1 ? above.slice() : Array<string>(width).fill("General"));
  }
}

export function setValue(s: Sheet, r: number, c: number, v: CellValue): void {
  reach(s, r);
  const values = s.values[r];
  const formulas = s.formulas[r];
  if (values && formulas) {
    values[c] = v;
    formulas[c] = "";
  }
}

/** A cell as getFormulasR1C1() returns it: its formula, or for a cell without one, its value. */
export function getFormulaR1C1(s: Sheet, r: number, c: number): CellValue {
  return s.formulas[r]?.[c] || (s.values[r]?.[c] ?? "");
}

export function setFormulaR1C1(s: Sheet, r: number, c: number, formula: string): void {
  reach(s, r);
  const formulas = s.formulas[r];
  if (formulas) {
    formulas[c] = formula;
  }
}

export function setNumberFormat(s: Sheet, r: number, c: number, format: string): void {
  reach(s, r);
  const formats = s.formats[r];
  if (formats) {
    formats[c] = format;
  }
}

// The two formula shapes the invented logs use. =RC[2]-RC[1]: this row's cell two to the right, less
// the one next to it (a meter's Finish less its Start). =IFERROR(RC[-3]/RC[-9],""): a ratio, blank
// where there is none.
const DIFFERENCE = /^=RC\[(-?\d+)\]-RC\[(-?\d+)\]$/;
const RATIO = /^=IFERROR\(RC\[(-?\d+)\]\/RC\[(-?\d+)\],""\)$/;

function evaluate(s: Sheet, r: number, c: number, formula: string): CellValue {
  const cell = (offset: string | undefined): number | null => {
    const v = s.values[r]?.[c + Number(offset)] ?? "";
    // As in Excel, an empty cell counts as 0 and text is no number.
    return v === "" ? 0 : typeof v === "number" ? v : null;
  };
  const difference = DIFFERENCE.exec(formula);
  if (difference) {
    const a = cell(difference[1]);
    const b = cell(difference[2]);
    return a === null || b === null ? "#VALUE!" : a - b;
  }
  const ratio = RATIO.exec(formula);
  if (ratio) {
    const a = cell(ratio[1]);
    const b = cell(ratio[2]);
    const q = a === null || b === null ? NaN : a / b;
    return Number.isFinite(q) ? q : "";
  }
  return "#NAME?";
}

/** Works out every formula's value, left to right, so a ratio sees the differences it divides. */
export function recalc(s: Sheet): void {
  s.formulas.forEach((row, r) => {
    row.forEach((formula, c) => {
      const values = s.values[r];
      if (formula && values) {
        values[c] = evaluate(s, r, c, formula);
      }
    });
  });
}

/** A column's letters: 0 is A, 25 is Z, 26 is AA. */
export function columnLetter(c: number): string {
  let n = c + 1;
  let out = "";
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** An R1C1 formula as Excel shows it in A1 notation, in the cell at row r, column c. */
export function toA1(formula: string, r: number, c: number): string {
  return formula.replace(/R(\[-?\d+\]|\d+)?C(\[-?\d+\]|\d+)?/g, (_match, rr: string | undefined, cc: string | undefined) => {
    const at = (ref: string | undefined, here: number) =>
      ref === undefined ? here : ref.startsWith("[") ? here + Number(ref.slice(1, -1)) : Number(ref) - 1;
    return columnLetter(at(cc, c)) + (at(rr, r) + 1);
  });
}

/** A cell as its number format shows it. */
export function formatCell(v: CellValue, format: string): string {
  if (typeof v !== "number") {
    return String(v);
  }
  if (format === "d/mm/yyyy") {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return d.getUTCDate() + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + d.getUTCFullYear();
  }
  const places = /^0\.(0+)$/.exec(format);
  if (places) {
    return v.toFixed((places[1] ?? "").length);
  }
  // General: no binary noise from a subtraction.
  return String(Math.round(v * 1e9) / 1e9);
}
