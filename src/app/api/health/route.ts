import { NextResponse } from "next/server";

export async function GET() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const geminiConfigured = Boolean(
    apiKey && apiKey !== "your_gemini_api_key_here" && !apiKey.startsWith("your_")
  );

  return NextResponse.json({
    ok: true,
    service: "RescueGrid",
    geminiConfigured,
    timestamp: new Date().toISOString(),
  });
}
