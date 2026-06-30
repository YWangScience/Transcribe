import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { CHUNK_DIR } from "@/lib/audio";
import { prisma } from "@/lib/db";
import { isTranscriptionJobRunning, startTranscriptionJob } from "@/lib/jobs";
import { toMeetingPayload } from "@/lib/meeting-store";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  const redo = url.searchParams.get("redo") === "1";
  const meeting = await prisma.meeting.findUnique({ where: { id } });
  if (!meeting) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });

  if (isTranscriptionJobRunning(id)) {
    return NextResponse.json({ ...toMeetingPayload(meeting), job: "already-running" }, { status: 202 });
  }

  if (meeting.status === "completed" && !redo) {
    return NextResponse.json(toMeetingPayload(meeting));
  }

  if (redo) {
    await fs.rm(path.join(CHUNK_DIR, id), { recursive: true, force: true });
    const reset = await prisma.meeting.update({
      where: { id },
      data: {
        status: "processing",
        errorMessage: null,
        segmentsJson: "[]",
        speakerMappingJson: "{}",
        summary: null,
        minutes: null,
        actionItemsJson: "[]",
        customPrompt: null,
        customOutput: null
      }
    });
    startTranscriptionJob(id);
    return NextResponse.json({ ...toMeetingPayload(reset), job: "redo-started" }, { status: 202 });
  }

  startTranscriptionJob(id);
  const updated = await prisma.meeting.update({
    where: { id },
    data: { status: "processing", errorMessage: null }
  });

  return NextResponse.json({ ...toMeetingPayload(updated), job: "started" }, { status: 202 });
}
