import { NextRequest, NextResponse } from "next/server"

import { mayEmbed } from "@/lib/embeddable-reports"
import { mintEmbedToken } from "@/lib/rb-config"

/**
 * Mints an embed token for one report, on this application's server.
 *
 * The pages here are client components, so they cannot mint directly — minting needs this app's
 * DataPallas token, which can mint for every report and must never reach a browser. They call this route
 * instead and receive a token that is short-lived and scoped to a single report.
 *
 * Handing that token to the browser is the design, not a leak: it is exactly what goes into the
 * `embed-token` attribute, and it unlocks only the data the page is already displaying.
 *
 * It mints only for the reports this app's pages show (lib/embeddable-reports.ts): this app's token
 * can mint for every report, and ?reportId= is whatever the caller types. A real portal also checks its own
 * signed-in user here first, and mints only for the reports that user may see.
 */
export async function GET(request: NextRequest) {
  const reportId = request.nextUrl.searchParams.get("reportId")

  if (!reportId) {
    return NextResponse.json({ error: "reportId is required" }, { status: 400 })
  }

  if (!mayEmbed(reportId)) {
    return NextResponse.json({ error: "This app shows no such report" }, { status: 404 })
  }

  return NextResponse.json({ token: await mintEmbedToken(reportId) })
}
