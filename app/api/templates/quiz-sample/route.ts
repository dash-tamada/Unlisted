import { NextResponse } from "next/server";
import { buildSampleTemplateBuffer } from "@/lib/excel";
import { toResponseBody } from "@/lib/binary-response";

export async function GET() {
  const buffer = buildSampleTemplateBuffer();
  return new NextResponse(toResponseBody(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="quiz-questionnaire-template.xlsx"',
    },
  });
}
