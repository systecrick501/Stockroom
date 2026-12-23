import { authorize, can, errorResponse } from "@/lib/auth";
import { buildReport, REPORTS, type ReportKey } from "@/lib/csv";

export async function GET(request: Request, ctx: { params: Promise<{ report: string }> }) {
  const viewer = await authorize(request, "view");
  if (viewer instanceof Response) return viewer;
  const { report } = await ctx.params;
  if (!(report in REPORTS)) return errorResponse(404, "Unknown report");
  const csv = await buildReport(report as ReportKey, new URL(request.url).searchParams, can(viewer, "manage_items"));
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${report}-${stamp}.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
