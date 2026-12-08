import * as XLSX from "xlsx";

export type ParsedQuestion = {
  order: number;
  text: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correct: "A" | "B" | "C" | "D";
};

export type ParseResult =
  | { success: true; questions: ParsedQuestion[] }
  | { success: false; errors: string[] };

const HEADER_ALIASES: Record<string, string[]> = {
  question: ["question", "questions"],
  optionA: ["option a", "optiona", "option_a", "a"],
  optionB: ["option b", "optionb", "option_b", "b"],
  optionC: ["option c", "optionc", "option_c", "c"],
  optionD: ["option d", "optiond", "option_d", "d"],
  correct: ["correct option", "correct answer", "correct", "answer"],
};

function normalizeHeader(h: string): string {
  return String(h || "").trim().toLowerCase();
}

function matchColumn(headers: string[], key: keyof typeof HEADER_ALIASES): number {
  const aliases = HEADER_ALIASES[key];
  return headers.findIndex((h) => aliases.includes(normalizeHeader(h)));
}

/**
 * Parses an uploaded quiz questionnaire (.xlsx or .csv) into validated question rows.
 * Expected columns: Question | Option A | Option B | Option C | Option D | Correct Option
 * Supports an unlimited number of question rows.
 */
export function parseQuestionnaireWorkbook(buffer: Buffer, filename: string): ParseResult {
  const errors: string[] = [];

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer" });
  } catch {
    return { success: false, errors: ["Could not read the uploaded file. Please upload a valid .xlsx or .csv file."] };
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    return { success: false, errors: ["The uploaded file has no sheets/data."] };
  }

  const sheet = workbook.Sheets[sheetName];
  const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, blankrows: false, raw: false });

  if (!rows.length) {
    return { success: false, errors: ["The uploaded file is empty."] };
  }

  const headerRow = (rows[0] as unknown[]).map((h) => String(h ?? ""));
  const idxQuestion = matchColumn(headerRow, "question");
  const idxA = matchColumn(headerRow, "optionA");
  const idxB = matchColumn(headerRow, "optionB");
  const idxC = matchColumn(headerRow, "optionC");
  const idxD = matchColumn(headerRow, "optionD");
  const idxCorrect = matchColumn(headerRow, "correct");

  const missing: string[] = [];
  if (idxQuestion === -1) missing.push("Question");
  if (idxA === -1) missing.push("Option A");
  if (idxB === -1) missing.push("Option B");
  if (idxC === -1) missing.push("Option C");
  if (idxD === -1) missing.push("Option D");
  if (idxCorrect === -1) missing.push("Correct Option");

  if (missing.length) {
    return {
      success: false,
      errors: [
        `Missing required column(s): ${missing.join(", ")}.`,
        "Expected header format: Question | Option A | Option B | Option C | Option D | Correct Option",
      ],
    };
  }

  const questions: ParsedQuestion[] = [];
  const dataRows = rows.slice(1);

  dataRows.forEach((row, i) => {
    const rowNum = i + 2; // account for header + 1-indexing
    const cells = row as unknown[];
    const isEmpty = !cells || cells.every((c) => String(c ?? "").trim() === "");
    if (isEmpty) return;

    const text = String(cells[idxQuestion] ?? "").trim();
    const a = String(cells[idxA] ?? "").trim();
    const b = String(cells[idxB] ?? "").trim();
    const c = String(cells[idxC] ?? "").trim();
    const d = String(cells[idxD] ?? "").trim();
    const rawCorrect = String(cells[idxCorrect] ?? "").trim().toUpperCase();

    const rowErrors: string[] = [];
    if (!text) rowErrors.push(`Row ${rowNum}: Question text is empty.`);
    if (!a) rowErrors.push(`Row ${rowNum}: Option A is empty.`);
    if (!b) rowErrors.push(`Row ${rowNum}: Option B is empty.`);
    if (!c) rowErrors.push(`Row ${rowNum}: Option C is empty.`);
    if (!d) rowErrors.push(`Row ${rowNum}: Option D is empty.`);
    if (!["A", "B", "C", "D"].includes(rawCorrect)) {
      rowErrors.push(`Row ${rowNum}: Correct Option must be one of A, B, C, D (found "${rawCorrect}").`);
    }

    if (rowErrors.length) {
      errors.push(...rowErrors);
      return;
    }

    questions.push({
      order: questions.length + 1,
      text,
      optionA: a,
      optionB: b,
      optionC: c,
      optionD: d,
      correct: rawCorrect as "A" | "B" | "C" | "D",
    });
  });

  if (errors.length) {
    return { success: false, errors };
  }

  if (!questions.length) {
    return { success: false, errors: ["No valid question rows were found in the file."] };
  }

  return { success: true, questions };
}

/** Builds the downloadable sample template workbook as a buffer. */
export function buildSampleTemplateBuffer(): Buffer {
  const data = [
    ["Question", "Option A", "Option B", "Option C", "Option D", "Correct Option"],
    ["What is 2 + 2?", "1", "2", "4", "5", "C"],
    ["What is the capital of France?", "Berlin", "Madrid", "Paris", "Rome", "C"],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet["!cols"] = [{ wch: 36 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 16 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Quiz Template");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}
