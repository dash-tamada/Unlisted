import * as XLSX from "xlsx";

export type ExportFormat = "xlsx" | "csv";

/** Neutralises spreadsheet formula injection (GO-05). Registrant/attendee
 *  names and other free-text fields come from public, unauthenticated forms,
 *  so their content is attacker-chosen; an admin then opens the export in
 *  Excel/Numbers/Sheets. A cell beginning with =, +, -, @, or a leading tab/
 *  carriage return is interpreted as a formula (e.g. `=cmd|'/c calc'!A1`).
 *  Prefixing such a cell with an apostrophe forces the app to treat it as
 *  literal text — the standard, OWASP-recommended mitigation. Numbers are
 *  left untouched; only strings can carry a formula trigger. */
function sanitizeCell(value: string | number): string | number {
  if (typeof value !== "string" || value.length === 0) return value;
  if (/^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}

function sanitizeRows(rows: (string | number)[][]): (string | number)[][] {
  return rows.map((row) => row.map(sanitizeCell));
}

/** Builds a downloadable workbook/CSV buffer from tabular rows. */
export function buildExportBuffer(
  headers: string[],
  rows: (string | number)[][],
  sheetName: string,
  format: ExportFormat
): { buffer: Buffer; contentType: string; extension: string } {
  const sheet = XLSX.utils.aoa_to_sheet([headers.map(sanitizeCell) as string[], ...sanitizeRows(rows)]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));

  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(sheet);
    return { buffer: Buffer.from(csv, "utf-8"), contentType: "text/csv", extension: "csv" };
  }

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return {
    buffer,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: "xlsx",
  };
}

export type ExportSheet = {
  name: string;
  /** Rows written verbatim, header row included. Left as raw rows rather
   *  than headers+data because a GST return sheet has title/metadata rows
   *  above its header row, which the single-sheet helper above can't express. */
  rows: (string | number)[][];
  /** Column widths in characters. Optional, but worth setting on a sheet a
   *  human will actually read — a GSTIN column at the default width shows
   *  "######". */
  columnWidths?: number[];
};

/** Multi-sheet workbook builder, for reports that are genuinely several
 *  related tables rather than one — the GSTR-1 return being the case that
 *  motivated it (a B2CS sheet, an HSN summary and an invoice register are
 *  each read separately, by different people, and merging them into one flat
 *  sheet would make all three unusable).
 *
 *  CSV can only ever be one table, so a CSV request collapses to the first
 *  sheet rather than silently dropping the rest without saying so. */
export function buildMultiSheetExportBuffer(
  sheets: ExportSheet[],
  format: ExportFormat
): { buffer: Buffer; contentType: string; extension: string } {
  if (format === "csv") {
    const first = sheets[0];
    const sheet = XLSX.utils.aoa_to_sheet(first ? sanitizeRows(first.rows) : []);
    const csv = XLSX.utils.sheet_to_csv(sheet);
    return { buffer: Buffer.from(csv, "utf-8"), contentType: "text/csv", extension: "csv" };
  }

  const workbook = XLSX.utils.book_new();
  for (const s of sheets) {
    const sheet = XLSX.utils.aoa_to_sheet(sanitizeRows(s.rows));
    if (s.columnWidths) sheet["!cols"] = s.columnWidths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(workbook, sheet, s.name.slice(0, 31));
  }

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return {
    buffer,
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: "xlsx",
  };
}
