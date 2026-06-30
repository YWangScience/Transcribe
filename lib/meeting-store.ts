import type { Meeting } from "@prisma/client";
import type { ActionItem, MeetingPayload, MeetingStatus, SpeakerMapping, TranscriptSegment } from "@/lib/types";
import { normalizeCutRanges } from "@/lib/cut-ranges";
import { prisma } from "@/lib/db";
import { cleanMeetingMinutes } from "@/lib/minutes-cleanup";

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function toMeetingPayload(meeting: Meeting): MeetingPayload {
  return {
    id: meeting.id,
    title: meeting.title,
    originalFileName: meeting.originalFileName,
    fileName: meeting.fileName,
    fileMimeType: meeting.fileMimeType,
    fileSize: meeting.fileSize,
    duration: meeting.duration,
    transcriptionStart: meeting.transcriptionStart,
    transcriptionEnd: meeting.transcriptionEnd,
    cutRanges: normalizeCutRanges(parseJson(meeting.cutRangesJson, []), meeting.duration),
    status: meeting.status as MeetingStatus,
    errorMessage: meeting.errorMessage,
    segments: parseJson<TranscriptSegment[]>(meeting.segmentsJson, []),
    speakerMapping: parseJson<SpeakerMapping>(meeting.speakerMappingJson, {}),
    summary: meeting.summary,
    minutes: cleanMeetingMinutes(meeting.minutes),
    actionItems: parseJson<ActionItem[]>(meeting.actionItemsJson, []),
    customPrompt: meeting.customPrompt,
    customOutput: meeting.customOutput,
    createdAt: meeting.createdAt.toISOString(),
    updatedAt: meeting.updatedAt.toISOString()
  };
}

export async function getMeetingPayload(id: string) {
  const meeting = await prisma.meeting.findUnique({ where: { id } });
  return meeting ? toMeetingPayload(meeting) : null;
}

export function normalizeSegment(segment: Partial<TranscriptSegment>, index: number): TranscriptSegment {
  return {
    id: typeof segment.id === "string" && segment.id ? segment.id : crypto.randomUUID(),
    start: Number.isFinite(segment.start) ? Number(segment.start) : index,
    end: Number.isFinite(segment.end) ? Number(segment.end) : index + 1,
    speaker: typeof segment.speaker === "string" && segment.speaker.trim() ? segment.speaker.trim() : "Speaker 1",
    text: typeof segment.text === "string" ? segment.text : ""
  };
}

export function normalizeSpeakerMapping(value: unknown): SpeakerMapping {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key.trim())
      .map(([key, mapped]) => [key.trim(), typeof mapped === "string" ? mapped.trim() : ""])
  );
}

export function normalizeActionItems(value: unknown): ActionItem[] {
  if (!Array.isArray(value)) return [];

  return value
    .map((item): ActionItem | null => {
      if (!item || typeof item !== "object") return null;
      const record = item as Record<string, unknown>;
      const task = typeof record.task === "string" ? record.task.trim() : "";
      if (!task) return null;

      return {
        id: typeof record.id === "string" && record.id.trim() ? record.id.trim() : crypto.randomUUID(),
        task,
        owner: typeof record.owner === "string" && record.owner.trim() ? record.owner.trim() : undefined,
        deadline: typeof record.deadline === "string" && record.deadline.trim() ? record.deadline.trim() : undefined,
        evidenceSegmentIds: Array.isArray(record.evidenceSegmentIds)
          ? record.evidenceSegmentIds
              .map((id) => (typeof id === "string" ? id.trim() : ""))
              .filter(Boolean)
          : []
      };
    })
    .filter((item): item is ActionItem => Boolean(item));
}

export function ensureSpeakerMappingForSegments(segments: TranscriptSegment[], existing: SpeakerMapping = {}) {
  const mapping = { ...existing };
  for (const segment of segments) {
    if (!(segment.speaker in mapping)) {
      mapping[segment.speaker] = "";
    }
  }
  return mapping;
}
