import * as XLSX from "xlsx";
import { normalizeImportedMobile } from "@/lib/validators";

/**
 * Bulk import for the Master Data "Walk-ins" tab — lets an admin digitize
 * an offline/pre-platform guest list (paper register, spreadsheet from
 * before this feature existed) into real WalkIn rows for a chosen event,
 * so it counts toward Customer Master and future reporting the same way a
 * live desk check-in does.
 *
 * Mirrors lib/excel.ts#parseQuestionnaireWorkbook's exact shape (header
 * aliases, per-row validation with row numbers collected into one error
 * list, a paired buildSampleTemplateBuffer()) — same established pattern,
 * new columns.
 *
 * No "Source Name" here — that only applies to the "Company Data" import
 * option (lib/company-contact-import.ts), where the panel requires it.
 */

export type ParsedWalkInRow = {
  fullName: string;
  /** Already normalized to +91XXXXXXXXXX (lib/validators.ts#normalizeMobile),
   *  same stored format as every other mobile field in this codebase. */
  mobile: string;
  notes: string | null;
  /** From an optional "Collected By" column — free text, since these rows
   *  aren't tied to any real StaffUser account. Null means the import
   *  route should fall back to a "Bulk Import (<admin name>)" label. */
  collectedByName: string | null;
  /** From an optional "Date" column — backdates createdAt to when the
   *  walk-in actually happened. Null means "use the moment of import". */
  createdAt: Date | null;
};

export type WalkInParseResult = { success: true; rows: ParsedWalkInRow[] } | { success: false; errors: string[] };

const HEADER_ALIASES: Record<string, string[]> = {
  fullName: ["full name", "fullname", "name", "guest name"],
  mobile: ["mobile number", "mobile", "phone", "phone number", "contact number"],
  notes: ["notes", "note", "remarks"],
  collectedBy: ["collected by", "collectedby", "staff", "staff name"],
  date: ["date", "collected date", "walk-in date", "walkin date"],
};

function normalizeHeader(h: string): string {
  return String(h || "").trim().toLowerCase();
}

function matchColumn(headers: string[], key: keyof typeof HEADER_ALIASES): number {
  return headers.findIndex((h) => HEADER_ALIASES[key].includes(normalizeHeader(h)));
}

/**
 * Parses an uploaded .xlsx/.csv walk-in guest list. Required columns: Full
 * Name, Mobile Number. Optional: Notes, Collected By, Date (YYYY-MM-DD or
 * any format the JS Date parser accepts).
 */
export function parseWalkInImportWorkbook(buffer: Buffer): WalkInParseResult {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer" });
  } catch {
    return { success: false, errors: ["Could not read the uploaded file. Please upload a valid .xlsx or .csv file."] };
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return { success: false, errors: ["The uploaded file has no sheets/data."] };

  const sheet = workbook.Sheets[sheetName];
  const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, raw: false });
  if (!rows.length) return { success: false, errors: ["The uploaded file is empty."] };

  const headerRow = (rows[0] as unknown[]).map((h) => String(h ?? ""));
  const idxName = matchColumn(headerRow, "fullName");
  const idxMobile = matchColumn(headerRow, "mobile");
  const idxNotes = matchColumn(headerRow, "notes");
  const idxCollectedBy = matchColumn(headerRow, "collectedBy");
  const idxDate = matchColumn(headerRow, "date");

  const missing: string[] = [];
  if (idxName === -1) missing.push("Full Name");
  if (idxMobile === -1) missing.push("Mobile Number");
  if (missing.length) {
    return {
      success: false,
      errors: [
        `Missing required column(s): ${missing.join(", ")}.`,
        "Expected header format: Full Name | Mobile Number | Notes | Collected By | Date",
      ],
    };
  }

  const errors: string[] = [];
  const parsed: ParsedWalkInRow[] = [];
  const dataRows = rows.slice(1);

  dataRows.forEach((row, i) => {
    const rowNum = i + 2; // header + 1-indexing
    const cells = row as unknown[];
    const isEmpty = !cells || cells.every((c) => String(c ?? "").trim() === "");
    if (isEmpty) return;

    const fullName = String(cells[idxName] ?? "").trim();
    const rawMobile = String(cells[idxMobile] ?? "").trim().replace(/[\s-]/g, "");
    const notes = idxNotes !== -1 ? String(cells[idxNotes] ?? "").trim() : "";
    const collectedByName = idxCollectedBy !== -1 ? String(cells[idxCollectedBy] ?? "").trim() : "";
    const rawDate = idxDate !== -1 ? String(cells[idxDate] ?? "").trim() : "";

    const rowErrors: string[] = [];
    // A name is NOT required. Offline lists routinely have a number with
    // no name against it, and dropping those rows loses the contact
    // entirely — the mobile is the identity here. Customer Master shows
    // these as unnamed until someone fills the name in, either by a later
    // import that has it or by typing it on the Customer Master tab.
    if (fullName && fullName.length < 2) {
      rowErrors.push(`Row ${rowNum}: Full Name is too short — leave it blank if you don't have one.`);
    }

    const mobileCheck = normalizeImportedMobile(rawMobile);
    if (!mobileCheck.valid) {
      rowErrors.push(
        `Row ${rowNum}: Mobile Number is not a valid mobile number (found "${cells[idxMobile] ?? ""}"). Use 10 digits, with or without a +91 / 91 / 0 prefix.`
      );
    }

    let createdAt: Date | null = null;
    if (rawDate) {
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) {
        rowErrors.push(`Row ${rowNum}: Date "${rawDate}" isn't a valid date — use YYYY-MM-DD.`);
      } else {
        createdAt = d;
      }
    }

    if (rowErrors.length) {
      errors.push(...rowErrors);
      return;
    }

    parsed.push({
      fullName,
      mobile: mobileCheck.value,
      notes: notes || null,
      collectedByName: collectedByName || null,
      createdAt,
    });
  });

  if (errors.length) return { success: false, errors };
  if (!parsed.length) return { success: false, errors: ["No valid rows were found in the file."] };

  return { success: true, rows: parsed };
}

/** Builds the downloadable sample template workbook for the Walk-ins bulk import. */
export function buildWalkInSampleTemplateBuffer(): Buffer {
  const data = [
    ["Full Name", "Mobile Number", "Notes", "Collected By", "Date"],
    ["Ravi Kumar", "9876543210", "VIP guest", "Front Desk", "2026-08-10"],
    ["Anita Sharma", "9123456780", "", "", ""],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 28 }, { wch: 18 }, { wch: 14 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Walk-ins Template");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}
