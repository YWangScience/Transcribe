import { chunkAudioIfNeeded } from "@/lib/audio";
import { normalizeCutRanges } from "@/lib/cut-ranges";
import { prisma } from "@/lib/db";
import { ensureSpeakerMappingForSegments } from "@/lib/meeting-store";
import { transcribeAudioChunks } from "@/lib/transcription";

const globalForJobs = globalThis as unknown as {
  transcriptionJobs?: Map<string, Promise<void>>;
};

const jobs = globalForJobs.transcriptionJobs ?? new Map<string, Promise<void>>();
globalForJobs.transcriptionJobs = jobs;

function parseCutRangesJson(value: string | null | undefined) {
  try {
    return JSON.parse(value || "[]");
  } catch {
    return [];
  }
}

async function runTranscriptionJob(meetingId: string) {
  try {
    const meeting = await prisma.meeting.findUnique({ where: { id: meetingId } });
    if (!meeting) throw new Error("Meeting not found.");

    await prisma.meeting.update({
      where: { id: meetingId },
      data: { status: "processing", errorMessage: null }
    });

    const chunks = await chunkAudioIfNeeded(meeting.id, meeting.filePath, meeting.fileSize, meeting.duration, {
      transcriptionStart: meeting.transcriptionStart,
      transcriptionEnd: meeting.transcriptionEnd,
      cutRanges: normalizeCutRanges(parseCutRangesJson(meeting.cutRangesJson), meeting.duration)
    });

    await prisma.meeting.update({
      where: { id: meetingId },
      data: { status: "transcribing" }
    });

    const segments = await transcribeAudioChunks(chunks);
    const speakerMapping = ensureSpeakerMappingForSegments(segments);

    await prisma.meeting.update({
      where: { id: meetingId },
      data: {
        status: "completed",
        segmentsJson: JSON.stringify(segments),
        speakerMappingJson: JSON.stringify(speakerMapping),
        errorMessage: null
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transcription failed.";
    try {
      await prisma.meeting.update({
        where: { id: meetingId },
        data: { status: "failed", errorMessage: message }
      });
    } catch {
      // The meeting may have been deleted while a background job was running.
    }
  }
}

export function startTranscriptionJob(meetingId: string) {
  if (jobs.has(meetingId)) return false;
  const promise = runTranscriptionJob(meetingId).finally(() => jobs.delete(meetingId));
  jobs.set(meetingId, promise);
  return true;
}

export function isTranscriptionJobRunning(meetingId: string) {
  return jobs.has(meetingId);
}
