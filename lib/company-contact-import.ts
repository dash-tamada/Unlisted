import * as XLSX from "xlsx";
import { normalizeImportedMobile } from "@/lib/validators";

/**
 * Bulk import for the Master Data "Walk-ins" tab's "Company Data" option —
 * a general-purpose contact list that isn't tied to any one event (unlike
 * the regular Walk-ins import, lib/walkin-import.ts, which requires the
 * admin to pick a single event every row in the file belongs to). Each row
 * here can optionally note its own event in free text instead.
 *
 * Same established shape as lib/excel.ts#parseQuestionnaireWorkbook and
 * lib/walkin-import.ts#parseWalkInImportWorkbook — header aliases, per-row
 * validation collected into one error list keyed by row number, a paired
 * buildSampleTemplateBuffer().
 */

export type ParsedCompanyContactRow = {
  fullName: string;
  /** Already normalized to +91XXXXXXXXXX (lib/validators.ts#normalizeMobile). */
  mobile: string;
  age: number | null;
  gender: string | null;
  eventName: string | null;
  /** From an optional "Source Name" column — where this specific row came
   *  from (e.g. "Old Paper Register", "Instagram DMs"). Null means the row
   *  didn't override it, so the import route should fall back to whatever
   *  was typed into the panel's "Source Name" field for the whole file. */
  sourceName: string | null;
  createdAt: Date | null;
};

export type CompanyContactParseResult =
  | { success: true; rows: ParsedCompanyContactRow[] }
  | { success: false; errors: string[] };

const HEADER_ALIASES: Record<string, string[]> = {
  fullName: ["name", "full name", "fullname"],
  mobile: ["contact", "mobile", "mobile number", "phone", "phone number", "contact number"],
  age: ["age"],
  gender: ["gender", "sex"],
  eventName: ["event name", "eventname", "event"],
  sourceName: ["source name", "sourcename", "source"],
  date: ["date", "collected date"],
};

function normalizeHeader(h: string): string {
  return String(h || "").trim().toLowerCase();
}

function matchColumn(headers: string[], key: keyof typeof HEADER_ALIASES): number {
  return headers.findIndex((h) => HEADER_ALIASES[key].includes(normalizeHeader(h)));
}

/**
 * Parses an uploaded .xlsx/.csv company contact list. Required columns:
 * Name, Contact. Optional: Age, Gender, Date (YYYY-MM-DD or any format the
 * JS Date parser accepts), Event Name (free text, not validated against
 * real events), Source Name (free text, per-row override of the panel's
 * batch-level "Source Name" field).
 */
export function parseCompanyContactImportWorkbook(buffer: Buffer): CompanyContactParseResult {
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
  const idxAge = matchColumn(headerRow, "age");
  const idxGender = matchColumn(headerRow, "gender");
  const idxEventName = matchColumn(headerRow, "eventName");
  const idxSourceName = matchColumn(headerRow, "sourceName");
  const idxDate = matchColumn(headerRow, "date");

  const missing: string[] = [];
  if (idxName === -1) missing.push("Name");
  if (idxMobile === -1) missing.push("Contact");
  if (missing.length) {
    return {
      success: false,
      errors: [
        `Missing required column(s): ${missing.join(", ")}.`,
        "Expected header format: Name | Contact | Age | Gender | Date | Event Name | Source Name",
      ],
    };
  }

  const errors: string[] = [];
  const parsed: ParsedCompanyContactRow[] = [];
  const dataRows = rows.slice(1);

  dataRows.forEach((row, i) => {
    const rowNum = i + 2; // header + 1-indexing
    const cells = row as unknown[];
    const isEmpty = !cells || cells.every((c) => String(c ?? "").trim() === "");
    if (isEmpty) return;

    const fullName = String(cells[idxName] ?? "").trim();
    const rawMobile = String(cells[idxMobile] ?? "").trim().replace(/[\s-]/g, "");
    const rawAge = idxAge !== -1 ? String(cells[idxAge] ?? "").trim() : "";
    const gender = idxGender !== -1 ? String(cells[idxGender] ?? "").trim() : "";
    const eventName = idxEventName !== -1 ? String(cells[idxEventName] ?? "").trim() : "";
    const sourceName = idxSourceName !== -1 ? String(cells[idxSourceName] ?? "").trim() : "";
    const rawDate = idxDate !== -1 ? String(cells[idxDate] ?? "").trim() : "";

    const rowErrors: string[] = [];
    // Same as the walk-in import: the mobile is the identity, a name is
    // optional. See lib/walkin-import.ts for the reasoning.
    if (fullName && fullName.length < 2) {
      rowErrors.push(`Row ${rowNum}: Name is too short — leave it blank if you don't have one.`);
    }

    const mobileCheck = normalizeImportedMobile(rawMobile);
    if (!mobileCheck.valid) {
      rowErrors.push(
        `Row ${rowNum}: Contact is not a valid mobile number (found "${cells[idxMobile] ?? ""}"). Use 10 digits, with or without a +91 / 91 / 0 prefix.`
      );
    }

    let age: number | null = null;
    if (rawAge) {
      const n = Number(rawAge);
      if (!Number.isFinite(n) || n < 0 || n > 130 || !Number.isInteger(n)) {
        rowErrors.push(`Row ${rowNum}: Age "${rawAge}" isn't a valid whole number.`);
      } else {
        age = n;
      }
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
      age,
      gender: gender || null,
      eventName: eventName || null,
      sourceName: sourceName || null,
      createdAt,
    });
  });

  if (errors.length) return { success: false, errors };
  if (!parsed.length) return { success: false, errors: ["No valid rows were found in the file."] };

  return { success: true, rows: parsed };
}

/** Builds the downloadable sample template workbook for the Company Data bulk import. */
export function buildCompanyContactSampleTemplateBuffer(): Buffer {
  const data = [
    ["Name", "Contact", "Age", "Gender", "Date", "Event Name", "Source Name"],
    ["Ravi Kumar", "9876543210", "29", "Male", "2026-08-10", "Sports Fest 2026", "Old Paper Register"],
    ["Anita Sharma", "9123456780", "", "", "", "", ""],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 8 }, { wch: 12 }, { wch: 14 }, { wch: 22 }, { wch: 20 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Company Data Template");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}
