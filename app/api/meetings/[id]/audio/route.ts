import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const meeting = await prisma.meeting.findUnique({ where: { id } });
  if (!meeting) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });

  try {
    const fileStat = await stat(meeting.filePath);
    const range = request.headers.get("range");
    const headers = new Headers({
      "Content-Type": meeting.fileMimeType || "audio/mpeg",
      "Accept-Ranges": "bytes"
    });

    if (range) {
      const [startText, endText] = range.replace(/bytes=/, "").split("-");
      const start = Number.parseInt(startText, 10);
      const end = endText ? Number.parseInt(endText, 10) : fileStat.size - 1;
      const chunkSize = end - start + 1;

      headers.set("Content-Range", `bytes ${start}-${end}/${fileStat.size}`);
      headers.set("Content-Length", String(chunkSize));

      return new NextResponse(createReadStream(meeting.filePath, { start, end }) as any, {
        status: 206,
        headers
      });
    }

    headers.set("Content-Length", String(fileStat.size));
    return new NextResponse(createReadStream(meeting.filePath) as any, { headers });
  } catch {
    return NextResponse.json({ error: "Audio file not found." }, { status: 404 });
  }
}
