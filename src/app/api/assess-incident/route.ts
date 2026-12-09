import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { assessNaturalLanguageIncidentServer } from "@/services/geminiService";
import { NaturalLanguageReportSchema } from "@/types/rescuegrid";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const { reportText } = NaturalLanguageReportSchema.parse(body);
    const result = await assessNaturalLanguageIncidentServer(reportText);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          error: "Invalid incident report payload.",
          issues: error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        },
        { status: 400 }
      );
    }

    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { error: "Malformed JSON request body." },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Unable to assess incident report at this time." },
      { status: 500 }
    );
  }
}
