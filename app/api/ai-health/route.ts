import { NextResponse } from "next/server"
import { generateText } from "@/lib/dfy-profit/ai"
import { lastAiProvider } from "@/lib/openrouter"
import { NO_STORE_HEADERS } from "@/lib/api-cache-headers"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const secret = process.env.AI_HEALTH_SECRET
  if (!secret || req.headers.get("x-ai-health-secret") !== secret) {
    return new NextResponse(null, { status: 404 })
  }

  const start = Date.now()
  try {
    const text = await generateText("Reply with the single word ok")
    return NextResponse.json(
      { ok: true, provider: lastAiProvider, ms: Date.now() - start, sample: text.slice(0, 40) },
      { headers: NO_STORE_HEADERS },
    )
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error), ms: Date.now() - start },
      { status: 502, headers: NO_STORE_HEADERS },
    )
  }
}
