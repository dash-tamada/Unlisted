import * as XLSX from "xlsx";
import { normalizeImportedMobile } from "@/lib/validators";

/**
 * Bulk registration import — lets an admin register a list of guests
 * (Excel/CSV) for a REGISTRATION event instead of each person self-serving
 * through the public form, then send each of them their Visitor Pass on
 * WhatsApp. Mirrors lib/walkin-import.ts's shape (header aliases, per-row
 * validation with row numbers collected into one error list, a paired
 * sample-template builder) — same established pattern, registration columns.
 *
 * Columns: Name, Contact Number, Number of Guests (the party size, i.e. the
 * registrant's attendeeCount — defaults to 1 when blank).
 */

export type ParsedRegistrationRow = {
  fullName: string;
  /** Normalized to +91XXXXXXXXXX, same as every other mobile field. */
  mobile: string;
  /** Party size for this registration (attendeeCount). Always >= 1. */
  guests: number;
};

export type RegistrationParseResult =
  | { success: true; rows: ParsedRegistrationRow[] }
  | { success: false; errors: string[] };

const HEADER_ALIASES: Record<string, string[]> = {
  fullName: ["name", "full name", "fullname", "guest name"],
  mobile: ["contact number", "contact", "mobile number", "mobile", "phone", "phone number", "number"],
  guests: ["number of guests", "no of guests", "guests", "no. of guests", "attendees", "number of attendees", "pax"],
};

function normalizeHeader(h: string): string {
  return String(h || "").trim().toLowerCase();
}

function matchColumn(headers: string[], key: keyof typeof HEADER_ALIASES): number {
  return headers.findIndex((h) => HEADER_ALIASES[key].includes(normalizeHeader(h)));
}

/** Parses an uploaded .xlsx/.csv registration list. Required columns: Name,
 *  Contact Number. Optional: Number of Guests (defaults to 1). */
export function parseRegistrationImportWorkbook(buffer: Buffer): RegistrationParseResult {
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
  const idxGuests = matchColumn(headerRow, "guests");

  const missing: string[] = [];
  if (idxName === -1) missing.push("Name");
  if (idxMobile === -1) missing.push("Contact Number");
  if (missing.length) {
    return {
      success: false,
      errors: [
        `Missing required column(s): ${missing.join(", ")}.`,
        "Expected header format: Name | Contact Number | Number of Guests",
      ],
    };
  }

  const errors: string[] = [];
  const parsed: ParsedRegistrationRow[] = [];
  const seenMobiles = new Set<string>();
  const dataRows = rows.slice(1);

  dataRows.forEach((row, i) => {
    const rowNum = i + 2; // header + 1-indexing
    const cells = row as unknown[];
    const isEmpty = !cells || cells.every((c) => String(c ?? "").trim() === "");
    if (isEmpty) return;

    const fullName = String(cells[idxName] ?? "").trim();
    const rawMobile = String(cells[idxMobile] ?? "").trim().replace(/[\s-]/g, "");
    const rawGuests = idxGuests !== -1 ? String(cells[idxGuests] ?? "").trim() : "";

    const rowErrors: string[] = [];
    if (fullName.length < 2) {
      rowErrors.push(`Row ${rowNum}: Name is required (each guest gets a pass addressed to them).`);
    }

    const mobileCheck = normalizeImportedMobile(rawMobile);
    if (!mobileCheck.valid) {
      rowErrors.push(
        `Row ${rowNum}: Contact Number isn't a valid mobile number (found "${cells[idxMobile] ?? ""}"). Use 10 digits, with or without a +91 / 91 / 0 prefix.`
      );
    }

    // Guests defaults to 1 and must be a positive whole number within a sane cap.
    let guests = 1;
    if (rawGuests) {
      const n = Number(rawGuests);
      if (!Number.isInteger(n) || n < 1 || n > 1000) {
        rowErrors.push(`Row ${rowNum}: Number of Guests "${rawGuests}" must be a whole number between 1 and 1000.`);
      } else {
        guests = n;
      }
    }

    if (rowErrors.length) {
      errors.push(...rowErrors);
      return;
    }

    // Collapse duplicate numbers within the same sheet (the DB also enforces
    // one registration per number per event) so the last row wins silently
    // rather than erroring the whole import.
    if (seenMobiles.has(mobileCheck.value)) {
      const existing = parsed.find((p) => p.mobile === mobileCheck.value);
      if (existing) {
        existing.fullName = fullName;
        existing.guests = guests;
      }
      return;
    }
    seenMobiles.add(mobileCheck.value);
    parsed.push({ fullName, mobile: mobileCheck.value, guests });
  });

  if (errors.length) return { success: false, errors };
  if (!parsed.length) return { success: false, errors: ["No valid rows were found in the file."] };

  return { success: true, rows: parsed };
}

/** Downloadable sample template for the bulk registration import. */
export function buildRegistrationSampleTemplateBuffer(): Buffer {
  const data = [
    ["Name", "Contact Number", "Number of Guests"],
    ["Ravi Kumar", "9876543210", "2"],
    ["Anita Sharma", "9123456780", "1"],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet["!cols"] = [{ wch: 24 }, { wch: 18 }, { wch: 18 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Registrations Template");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}
