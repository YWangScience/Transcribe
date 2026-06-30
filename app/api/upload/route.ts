import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { assertAllowedAudio, ensureStorageDirs, probeDuration, sanitizeFileName, UPLOAD_DIR } from "@/lib/audio";
import { normalizeCutRanges, remainingDurationAfterCuts } from "@/lib/cut-ranges";
import { prisma } from "@/lib/db";
import { toMeetingPayload } from "@/lib/meeting-store";

export const runtime = "nodejs";

function parseRangeValue(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseCutRanges(value: FormDataEntryValue | null, duration?: number | null) {
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    return normalizeCutRanges(JSON.parse(value), duration);
  } catch {
    throw new Error("Cut ranges are not valid JSON.");
  }
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing audio file." }, { status: 400 });
    }

    assertAllowedAudio(file.name);
    await ensureStorageDirs();

    const safeName = sanitizeFileName(file.name);
    const uniqueFileName = `${Date.now()}-${crypto.randomUUID()}-${safeName}`;
    const filePath = path.join(UPLOAD_DIR, uniqueFileName);
    const buffer = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(filePath, buffer);

    const duration = await probeDuration(filePath);
    const rawStart = parseRangeValue(formData.get("transcriptionStart"));
    const rawEnd = parseRangeValue(formData.get("transcriptionEnd"));
    const transcriptionStart = duration ? Math.min(duration, Math.max(0, rawStart || 0)) : Math.max(0, rawStart || 0);
    const transcriptionEnd =
      duration && rawEnd !== null ? Math.min(duration, Math.max(transcriptionStart, rawEnd)) : rawEnd;
    const cutRanges = parseCutRanges(formData.get("cutRanges"), duration);

    if (duration && transcriptionEnd !== null && transcriptionEnd - transcriptionStart < 0.5) {
      return NextResponse.json({ error: "Selected range is too short." }, { status: 400 });
    }

    if (duration) {
      const selectedEnd = transcriptionEnd ?? duration;
      const remainingDuration = remainingDurationAfterCuts(transcriptionStart, selectedEnd, cutRanges);
      if (remainingDuration < 0.5) {
        return NextResponse.json({ error: "Audio is too short after cuts." }, { status: 400 });
      }
    }

    const meeting = await prisma.meeting.create({
      data: {
        originalFileName: file.name,
        fileName: uniqueFileName,
        filePath,
        fileMimeType: file.type || "application/octet-stream",
        fileSize: buffer.byteLength,
        duration,
        transcriptionStart,
        transcriptionEnd,
        cutRangesJson: JSON.stringify(cutRanges),
        status: "uploaded"
      }
    });

    return NextResponse.json(toMeetingPayload(meeting), { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed." },
      { status: 400 }
    );
  }
}
