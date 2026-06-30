import fs from "node:fs";
import type { AudioChunk } from "@/lib/audio";
import { getTranscriptionClient, getTranscriptionModel } from "@/lib/openai";
import type { TranscriptSegment } from "@/lib/types";

type RawSegment = {
  id?: string;
  start?: number | string;
  end?: number | string;
  speaker?: string;
  speaker_id?: string;
  speaker_label?: string;
  text?: string;
};

function requestOptionsForModel(model: string) {
  const normalized = model.toLowerCase();
  if (normalized.includes("whisper")) {
    return {
      response_format: "verbose_json",
      timestamp_granularities: ["segment"]
    };
  }
  if (normalized.includes("diarize")) {
    return {
      response_format: "diarized_json",
      chunking_strategy: "auto"
    };
  }
  return {
    response_format: "json"
  };
}

function asNumber(value: unknown, fallback: number) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function extractText(response: unknown) {
  if (response && typeof response === "object" && "text" in response) {
    const value = (response as { text?: unknown }).text;
    return typeof value === "string" ? value : "";
  }
  if (typeof response === "string") return response;
  return "";
}

function extractRawSegments(response: unknown): RawSegment[] {
  if (!response || typeof response !== "object") return [];
  const candidates = [
    (response as { segments?: unknown }).segments,
    (response as { utterances?: unknown }).utterances,
    (response as { transcript_segments?: unknown }).transcript_segments
  ];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate as RawSegment[];
  }
  return [];
}

function splitTextIntoApproximateSegments(text: string, chunk: AudioChunk): TranscriptSegment[] {
  const cleanText = text.trim();
  if (!cleanText) return [];

  const sentences = cleanText
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const groups: string[] = [];

  for (const sentence of sentences.length ? sentences : [cleanText]) {
    const last = groups[groups.length - 1];
    if (!last || last.length > 360) {
      groups.push(sentence);
    } else {
      groups[groups.length - 1] = `${last} ${sentence}`;
    }
  }

  const duration = chunk.duration || Math.max(6, groups.join(" ").length / 16);
  const totalChars = groups.reduce((sum, group) => sum + Math.max(1, group.length), 0);
  let cursor = chunk.offset;

  return groups.map((group, index) => {
    const share = Math.max(1, group.length) / totalChars;
    const segmentDuration = index === groups.length - 1 ? chunk.offset + duration - cursor : duration * share;
    const start = cursor;
    const end = Math.max(start + 0.5, cursor + segmentDuration);
    cursor = end;
    return {
      id: crypto.randomUUID(),
      start,
      end,
      speaker: "Speaker 1",
      text: group
    };
  });
}

function normalizeRawSegments(rawSegments: RawSegment[], chunk: AudioChunk) {
  return rawSegments
    .map((segment, index) => {
      const start = chunk.offset + asNumber(segment.start, index);
      const end = chunk.offset + asNumber(segment.end, start + 1);
      return {
        id: segment.id || crypto.randomUUID(),
        start,
        end: Math.max(start + 0.1, end),
        speaker: segment.speaker || segment.speaker_label || segment.speaker_id || "Speaker 1",
        text: typeof segment.text === "string" ? segment.text.trim() : ""
      };
    })
    .filter((segment) => segment.text);
}

function canonicalizeSpeakers(segments: TranscriptSegment[]) {
  const seen = new Map<string, string>();
  let speakerIndex = 1;

  return segments.map((segment) => {
    const raw = segment.speaker.trim() || "Speaker 1";
    if (!seen.has(raw)) {
      const normalizedMatch = raw.match(/^speaker\s*(\d+)$/i);
      const canonical = normalizedMatch ? `Speaker ${Number(normalizedMatch[1]) || speakerIndex}` : `Speaker ${speakerIndex}`;
      seen.set(raw, canonical);
      speakerIndex += 1;
    }
    return { ...segment, speaker: seen.get(raw) || "Speaker 1" };
  });
}

export async function transcribeAudioChunks(chunks: AudioChunk[]) {
  const client = await getTranscriptionClient();
  const model = await getTranscriptionModel();
  const requestOptions = requestOptionsForModel(model);
  const allSegments: TranscriptSegment[] = [];

  for (const chunk of chunks) {
    const response = await client.audio.transcriptions.create({
      file: fs.createReadStream(chunk.path) as any,
      model,
      ...requestOptions
    } as any);

    const rawSegments = extractRawSegments(response);
    const segments = rawSegments.length
      ? normalizeRawSegments(rawSegments, chunk)
      : splitTextIntoApproximateSegments(extractText(response), chunk);

    allSegments.push(...segments);
  }

  return canonicalizeSpeakers(allSegments).sort((a, b) => a.start - b.start);
}
