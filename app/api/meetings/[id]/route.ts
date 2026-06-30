import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { CHUNK_DIR, STORAGE_ROOT } from "@/lib/audio";
import { prisma } from "@/lib/db";
import {
  ensureSpeakerMappingForSegments,
  getMeetingPayload,
  normalizeActionItems,
  normalizeSegment,
  normalizeSpeakerMapping,
  toMeetingPayload
} from "@/lib/meeting-store";
import { cleanMeetingMinutes } from "@/lib/minutes-cleanup";
import type { TranscriptSegment } from "@/lib/types";

export const runtime = "nodejs";

function safeParseSpeakerMapping(value: string) {
  try {
    return normalizeSpeakerMapping(JSON.parse(value));
  } catch {
    return {};
  }
}

function hasOwn(record: Record<string, unknown>, key: string) {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function outputText(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const meeting = await getMeetingPayload(id);
  if (!meeting) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });
  return NextResponse.json(meeting);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const existing = await prisma.meeting.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });

    const segments = Array.isArray(body.segments)
      ? body.segments.map((segment: Partial<TranscriptSegment>, index: number) => normalizeSegment(segment, index))
      : undefined;
    const speakerMapping = body.speakerMapping ? normalizeSpeakerMapping(body.speakerMapping) : undefined;
    const summary = hasOwn(body, "summary") ? outputText(body.summary) : undefined;
    const minutes = hasOwn(body, "minutes") ? cleanMeetingMinutes(outputText(body.minutes)) || null : undefined;
    const actionItems = hasOwn(body, "actionItems") ? normalizeActionItems(body.actionItems) : undefined;
    const customPrompt = hasOwn(body, "customPrompt") ? outputText(body.customPrompt) : undefined;
    const customOutput = hasOwn(body, "customOutput") ? outputText(body.customOutput) : undefined;

    const mergedMapping = segments
      ? ensureSpeakerMappingForSegments(segments, speakerMapping || safeParseSpeakerMapping(existing.speakerMappingJson))
      : speakerMapping;

    const updated = await prisma.meeting.update({
      where: { id },
      data: {
        ...(segments ? { segmentsJson: JSON.stringify(segments) } : {}),
        ...(mergedMapping ? { speakerMappingJson: JSON.stringify(mergedMapping) } : {}),
        ...(summary !== undefined ? { summary } : {}),
        ...(minutes !== undefined ? { minutes } : {}),
        ...(actionItems !== undefined ? { actionItemsJson: JSON.stringify(actionItems) } : {}),
        ...(customPrompt !== undefined ? { customPrompt } : {}),
        ...(customOutput !== undefined ? { customOutput } : {})
      }
    });

    return NextResponse.json(toMeetingPayload(updated));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save meeting." },
      { status: 400 }
    );
  }
}

function isInsideStorage(filePath: string) {
  const resolvedFilePath = path.resolve(filePath);
  const resolvedStorageRoot = path.resolve(STORAGE_ROOT);
  return resolvedFilePath === resolvedStorageRoot || resolvedFilePath.startsWith(`${resolvedStorageRoot}${path.sep}`);
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const meeting = await prisma.meeting.findUnique({ where: { id } });
  if (!meeting) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });

  await prisma.meeting.delete({ where: { id } });

  const cleanupTargets = [path.join(CHUNK_DIR, id)];
  if (isInsideStorage(meeting.filePath)) {
    cleanupTargets.push(meeting.filePath);
  }

  await Promise.allSettled(cleanupTargets.map((target) => fs.rm(target, { recursive: true, force: true })));

  return NextResponse.json({ ok: true });
}
