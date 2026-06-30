import { NextResponse } from "next/server";
import { buildDocxExport, buildMarkdownExport, buildPdfExport, buildTxtExport, exportFileName } from "@/lib/export";
import { getMeetingPayload } from "@/lib/meeting-store";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const meeting = await getMeetingPayload(id);
  if (!meeting) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });

  const url = new URL(request.url);
  const format = url.searchParams.get("format") || "md";

  if (format === "txt") {
    return new NextResponse(buildTxtExport(meeting), {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${exportFileName(meeting, "txt")}"`
      }
    });
  }

  if (format === "docx") {
    const buffer = await buildDocxExport(meeting);
    return new NextResponse(buffer as any, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${exportFileName(meeting, "docx")}"`
      }
    });
  }

  if (format === "pdf") {
    const buffer = await buildPdfExport(meeting);
    return new NextResponse(buffer as any, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${exportFileName(meeting, "pdf")}"`
      }
    });
  }

  return new NextResponse(buildMarkdownExport(meeting), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(meeting, "md")}"`
    }
  });
}
