import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { normalizeCutRanges, remainingRangesAfterCuts } from "@/lib/cut-ranges";
import type { CutRange } from "@/lib/types";

const execFileAsync = promisify(execFile);

export const STORAGE_ROOT = path.join(process.cwd(), "storage");
export const UPLOAD_DIR = path.join(STORAGE_ROOT, "uploads");
export const CHUNK_DIR = path.join(STORAGE_ROOT, "chunks");
export const MAX_OPENAI_AUDIO_BYTES = 24 * 1024 * 1024;

const ALLOWED_EXTENSIONS = new Set([".mp3", ".m4a", ".wav", ".webm"]);

export type AudioChunk = {
  path: string;
  offset: number;
  duration?: number | null;
};

type ChunkOptions = {
  transcriptionStart?: number | null;
  transcriptionEnd?: number | null;
  cutRanges?: CutRange[];
};

export async function ensureStorageDirs() {
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.mkdir(CHUNK_DIR, { recursive: true });
}

export function sanitizeFileName(fileName: string) {
  const parsed = path.parse(fileName);
  const base = parsed.name
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  const ext = parsed.ext.toLowerCase();
  return `${base || "audio"}${ext}`;
}

export function assertAllowedAudio(fileName: string) {
  const ext = path.extname(fileName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error("Unsupported file type. Please upload mp3, m4a, wav, or webm.");
  }
}

export async function probeDuration(filePath: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      filePath
    ]);
    const value = Number.parseFloat(stdout.trim());
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

async function prepareSelectedAudio(
  meetingId: string,
  filePath: string,
  fileSize: number,
  duration?: number | null,
  options: ChunkOptions = {}
) {
  const start = Math.max(0, options.transcriptionStart || 0);
  const end = options.transcriptionEnd && options.transcriptionEnd > start ? options.transcriptionEnd : null;
  const normalizedCuts = normalizeCutRanges(options.cutRanges || [], duration);
  const trimsStart = start > 0.05;
  const trimsEnd = Boolean(end && duration && end < duration - 0.05);
  const hasCuts = normalizedCuts.length > 0;

  if (!trimsStart && !trimsEnd && !hasCuts) {
    return { path: filePath, fileSize, duration, offset: 0, chunkDir: path.join(CHUNK_DIR, meetingId) };
  }

  if (hasCuts && !duration && !end) {
    throw new Error("Audio duration is required to apply cuts.");
  }

  const chunkDir = path.join(CHUNK_DIR, meetingId);
  await fs.rm(chunkDir, { recursive: true, force: true });
  await fs.mkdir(chunkDir, { recursive: true });

  const selectedPath = path.join(chunkDir, "selection.mp3");
  if (hasCuts) {
    const selectedEnd = end ?? duration;
    if (!selectedEnd || selectedEnd <= start) {
      throw new Error("Selected range is not valid.");
    }

    const keepRanges = remainingRangesAfterCuts(start, selectedEnd, normalizedCuts, 0.1);
    if (!keepRanges.length) {
      throw new Error("Audio is too short after cuts.");
    }

    const trimFilters = keepRanges
      .map((range, index) => `[0:a]atrim=start=${range.start.toFixed(3)}:end=${range.end.toFixed(3)},asetpts=PTS-STARTPTS[a${index}]`)
      .join(";");
    const concatFilter =
      keepRanges.length === 1
        ? `${trimFilters};[a0]anull[outa]`
        : `${trimFilters};${keepRanges.map((_, index) => `[a${index}]`).join("")}concat=n=${keepRanges.length}:v=0:a=1[outa]`;

    await execFileAsync("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      filePath,
      "-filter_complex",
      concatFilter,
      "-map",
      "[outa]",
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-b:a",
      "96k",
      selectedPath
    ]);
  } else {
    await execFileAsync("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-ss",
      String(start),
      "-i",
      filePath,
      ...(end ? ["-t", String(Math.max(0.1, end - start))] : []),
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-b:a",
      "96k",
      selectedPath
    ]);
  }

  const stat = await fs.stat(selectedPath);
  const selectedDuration = (await probeDuration(selectedPath)) || (end ? end - start : duration ? duration - start : null);

  return {
    path: selectedPath,
    fileSize: stat.size,
    duration: selectedDuration,
    offset: start,
    chunkDir
  };
}

export async function chunkAudioIfNeeded(
  meetingId: string,
  filePath: string,
  fileSize: number,
  duration?: number | null,
  options: ChunkOptions = {}
) {
  const source = await prepareSelectedAudio(meetingId, filePath, fileSize, duration, options);

  if (source.fileSize <= MAX_OPENAI_AUDIO_BYTES) {
    return [{ path: source.path, offset: source.offset, duration: source.duration }] satisfies AudioChunk[];
  }

  const chunkDir = source.path === filePath ? source.chunkDir : path.join(source.chunkDir, "segments");
  await fs.rm(chunkDir, { recursive: true, force: true });
  await fs.mkdir(chunkDir, { recursive: true });

  const safeDuration = source.duration && source.duration > 0 ? source.duration : null;
  const bytesPerSecond = safeDuration ? source.fileSize / safeDuration : 96 * 1024 / 8;
  const segmentTime = Math.max(60, Math.min(600, Math.floor((MAX_OPENAI_AUDIO_BYTES * 0.72) / bytesPerSecond)));
  const outputPattern = path.join(chunkDir, "chunk-%03d.mp3");

  await execFileAsync("ffmpeg", [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-i",
    source.path,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-b:a",
    "64k",
    "-f",
    "segment",
    "-segment_time",
    String(segmentTime),
    "-reset_timestamps",
    "1",
    outputPattern
  ]);

  const files = (await fs.readdir(chunkDir))
    .filter((file) => file.endsWith(".mp3"))
    .sort()
    .map((file) => path.join(chunkDir, file));

  if (files.length === 0) {
    throw new Error("ffmpeg did not produce any audio chunks.");
  }

  const chunks: AudioChunk[] = [];
  let offset = source.offset;
  for (const chunkPath of files) {
    const stat = await fs.stat(chunkPath);
    if (stat.size > MAX_OPENAI_AUDIO_BYTES) {
      throw new Error(`Audio chunk ${path.basename(chunkPath)} is still larger than the API file limit.`);
    }
    const chunkDuration = await probeDuration(chunkPath);
    chunks.push({ path: chunkPath, offset, duration: chunkDuration });
    offset += chunkDuration || segmentTime;
  }

  return chunks;
}
