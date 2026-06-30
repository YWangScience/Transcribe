"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, Loader2, Scissors, X } from "lucide-react";
import { AudioRangeSelector } from "@/components/audio-range-selector";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { normalizeCutRanges, remainingDurationAfterCuts } from "@/lib/cut-ranges";
import type { CutRange } from "@/lib/types";
import { formatBytes, formatDuration } from "@/lib/utils";

const ACCEPTED = ".mp3,.m4a,.wav,.webm,audio/mpeg,audio/mp4,audio/wav,audio/webm";

export function UploadPanel() {
  const router = useRouter();
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const stopAtRef = React.useRef<number | null>(null);
  const [file, setFile] = React.useState<File | null>(null);
  const [audioUrl, setAudioUrl] = React.useState<string | null>(null);
  const [duration, setDuration] = React.useState<number | null>(null);
  const [range, setRange] = React.useState({ start: 0, end: 0 });
  const [cutRanges, setCutRanges] = React.useState<CutRange[]>([]);
  const [currentTime, setCurrentTime] = React.useState(0);
  const [isAudioPlaying, setIsAudioPlaying] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!file) {
      setAudioUrl(null);
      return;
    }

    const url = URL.createObjectURL(file);
    setAudioUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [file]);

  const chooseFile = React.useCallback((nextFile: File | null) => {
    setError(null);
    setDuration(null);
    setRange({ start: 0, end: 0 });
    setCutRanges([]);
    setCurrentTime(0);
    setIsAudioPlaying(false);
    stopAtRef.current = null;
    if (!nextFile) {
      setFile(null);
      return;
    }
    const ext = nextFile.name.split(".").pop()?.toLowerCase();
    if (!ext || !["mp3", "m4a", "wav", "webm"].includes(ext)) {
      setError("Please choose an MP3, M4A, WAV, or WebM audio file.");
      setFile(null);
      return;
    }
    setFile(nextFile);
  }, []);

  const selectedEnd = React.useMemo(() => {
    if (!duration) return 0;
    return Math.min(duration, Math.max(range.start + 0.1, range.end || duration));
  }, [duration, range.end, range.start]);
  const remainingDuration = React.useMemo(
    () => (duration ? remainingDurationAfterCuts(range.start, selectedEnd, cutRanges) : 0),
    [cutRanges, duration, range.start, selectedEnd]
  );

  function cutAt(time: number) {
    return cutRanges.find((cut) => time >= cut.start && time < cut.end - 0.015);
  }

  function nextPlayableTime(time: number) {
    let nextTime = time;
    for (const cut of cutRanges) {
      if (nextTime >= cut.start && nextTime < cut.end) {
        nextTime = cut.end;
      }
    }
    return nextTime;
  }

  React.useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !duration) return;

    const startTime = nextPlayableTime(range.start);
    if (audio.currentTime < range.start || audio.currentTime >= selectedEnd || cutAt(audio.currentTime)) {
      audio.currentTime = startTime;
      setCurrentTime(startTime);
    }

    if (!audio.paused) {
      stopAtRef.current = selectedEnd;
    }
  }, [duration, range.start, selectedEnd]);

  function handleLoadedMetadata(event: React.SyntheticEvent<HTMLAudioElement>) {
    const nextDuration = event.currentTarget.duration;
    if (!Number.isFinite(nextDuration)) return;
    setDuration(nextDuration);
    setRange({ start: 0, end: nextDuration });
    event.currentTarget.currentTime = 0;
    setCurrentTime(0);
  }

  function handleAudioPlay(event: React.SyntheticEvent<HTMLAudioElement>) {
    if (!duration) return;
    const audio = event.currentTarget;
    const startTime = nextPlayableTime(range.start);
    if (audio.currentTime < range.start || audio.currentTime >= selectedEnd - 0.05 || cutAt(audio.currentTime)) {
      audio.currentTime = startTime;
      setCurrentTime(startTime);
    }
    stopAtRef.current = selectedEnd;
    setIsAudioPlaying(true);
  }

  function handleAudioTimeUpdate(event: React.SyntheticEvent<HTMLAudioElement>) {
    if (!duration) return;
    const audio = event.currentTarget;
    setCurrentTime(audio.currentTime);

    const activeCut = cutAt(audio.currentTime);
    if (!audio.paused && activeCut) {
      const nextTime = Math.min(selectedEnd, activeCut.end);
      audio.currentTime = nextTime;
      setCurrentTime(nextTime);
      return;
    }

    if (!audio.paused && audio.currentTime < range.start) {
      const startTime = nextPlayableTime(range.start);
      audio.currentTime = startTime;
      setCurrentTime(startTime);
      return;
    }

    const stopAt = stopAtRef.current ?? selectedEnd;
    if (audio.currentTime >= stopAt) {
      audio.pause();
      audio.currentTime = stopAt;
      setCurrentTime(stopAt);
      setIsAudioPlaying(false);
      stopAtRef.current = null;
    }
  }

  function handleAudioSeeked(event: React.SyntheticEvent<HTMLAudioElement>) {
    if (!duration) return;
    const audio = event.currentTarget;
    setCurrentTime(audio.currentTime);
    if (audio.paused) return;
    if (audio.currentTime < range.start || audio.currentTime >= selectedEnd || cutAt(audio.currentTime)) {
      const startTime = nextPlayableTime(range.start);
      audio.currentTime = startTime;
      setCurrentTime(startTime);
    }
    stopAtRef.current = selectedEnd;
  }

  function handleAudioPause(event: React.SyntheticEvent<HTMLAudioElement>) {
    setIsAudioPlaying(false);
    setCurrentTime(event.currentTarget.currentTime);
  }

  function handleAudioEnded() {
    setIsAudioPlaying(false);
    stopAtRef.current = null;
  }

  function pauseAudio() {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setIsAudioPlaying(false);
  }

  function seekAudio(time: number) {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const nextTime = Math.min(duration, Math.max(0, time));
    const playableTime = nextPlayableTime(nextTime);
    audio.currentTime = playableTime;
    setCurrentTime(playableTime);
    if (!audio.paused) {
      stopAtRef.current = selectedEnd;
    }
  }

  async function playSelectionFromWaveform() {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const startTime = nextPlayableTime(range.start);
    if (startTime >= selectedEnd) {
      setError("The selected range has been fully cut.");
      return;
    }

    stopAtRef.current = selectedEnd;
    audio.currentTime = startTime;
    setCurrentTime(startTime);
    await audio.play();
  }

  function cutSelection() {
    if (!duration) return;
    const cutStart = Math.max(0, Math.min(range.start, selectedEnd));
    const cutEnd = Math.min(duration, Math.max(range.start, selectedEnd));
    if (cutEnd - cutStart < 0.25) {
      setError("Select at least 0.25 seconds before cutting.");
      return;
    }

    pauseAudio();
    const nextCuts = normalizeCutRanges(
      [...cutRanges, { id: crypto.randomUUID(), start: cutStart, end: cutEnd }],
      duration
    );
    setCutRanges(nextCuts);
    setRange({ start: 0, end: duration });
    seekAudio(cutEnd);
    setError(null);
  }

  function removeCut(id: string) {
    if (!duration) return;
    setCutRanges((current) => normalizeCutRanges(current.filter((cut) => cut.id !== id), duration));
  }

  function clearCuts() {
    setCutRanges([]);
  }

  async function startTranscription() {
    if (!file) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (duration) {
        formData.append("transcriptionStart", String(range.start));
        formData.append("transcriptionEnd", String(range.end || duration));
        formData.append("cutRanges", JSON.stringify(cutRanges));
      }

      if (duration && remainingDuration < 0.5) {
        throw new Error("Audio is too short after cuts.");
      }

      const uploadResponse = await fetch("/api/upload", {
        method: "POST",
        body: formData
      });
      if (!uploadResponse.ok) {
        const payload = await uploadResponse.json().catch(() => null);
        throw new Error(payload?.error || "Upload failed.");
      }
      const meeting = await uploadResponse.json();

      const startResponse = await fetch(`/api/meetings/${meeting.id}/transcribe`, {
        method: "POST"
      });
      if (!startResponse.ok) {
        const payload = await startResponse.json().catch(() => null);
        throw new Error(payload?.error || "Could not start transcription.");
      }

      router.push(`/transcript/${meeting.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="liquid-panel overflow-hidden">
      <CardContent className="space-y-4 p-5">
        <label
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            chooseFile(event.dataTransfer.files?.[0] || null);
          }}
          className={[
            "ios-cell grid cursor-pointer gap-3 rounded-[22px] border p-4 transition-colors sm:grid-cols-[1fr_auto] sm:items-center",
            isDragging ? "border-primary bg-primary/10" : "hover:bg-background/80"
          ].join(" ")}
        >
          <input
            type="file"
            accept={ACCEPTED}
            className="sr-only"
            onChange={(event) => chooseFile(event.target.files?.[0] || null)}
          />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{file ? file.name : "Source audio"}</span>
            <span className="mt-1 block text-xs text-muted-foreground">
              {file ? `${formatBytes(file.size)} · ${formatDuration(duration)}` : "Supports MP3, M4A, WAV, and WebM"}
            </span>
          </span>
          <span className="inline-flex h-9 items-center justify-center gap-2 rounded-full border bg-background/70 px-4 text-xs font-semibold shadow-sm backdrop-blur">
            <FilePlus2 className="size-3.5" />
            Browse
          </span>
        </label>

        {file ? (
          <div className="ios-cell space-y-3 rounded-[22px] border">
            <div className="flex items-center justify-between gap-3 border-b border-white/50 px-4 py-3 dark:border-white/10">
              <div className="min-w-0">
                <div className="truncate text-xs font-medium">{file.name}</div>
                <div className="mt-0.5 flex gap-3 text-[11px] text-muted-foreground">
                  <span>{formatBytes(file.size)}</span>
                  <span>{formatDuration(duration)}</span>
                </div>
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label="Remove file" onClick={() => chooseFile(null)}>
                <X className="size-3.5" />
              </Button>
            </div>

            {audioUrl ? (
              <div className="space-y-4 p-4 pt-0">
                <audio
                  ref={audioRef}
                  controls
                  className="w-full accent-foreground"
                  src={audioUrl}
                  onLoadedMetadata={handleLoadedMetadata}
                  onPlay={handleAudioPlay}
                  onTimeUpdate={handleAudioTimeUpdate}
                  onSeeked={handleAudioSeeked}
                  onPause={handleAudioPause}
                  onEnded={handleAudioEnded}
                />
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <Scissors className="size-3.5" />
                    Selection
                  </div>
                  <AudioRangeSelector
                    file={file}
                    duration={duration}
                    start={range.start}
                    end={range.end}
                    currentTime={currentTime}
                    isPlaying={isAudioPlaying}
                    cutRanges={cutRanges}
                    onChange={setRange}
                    onPlaySelection={playSelectionFromWaveform}
                    onPause={pauseAudio}
                    onSeek={seekAudio}
                    onCutSelection={cutSelection}
                    onRemoveCut={removeCut}
                    onClearCuts={clearCuts}
                  />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Upload issue</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {isSubmitting ? <Progress value={64} /> : null}

        <Button className="h-12 w-full text-[15px]" disabled={!file || isSubmitting || Boolean(duration && remainingDuration < 0.5)} onClick={startTranscription}>
          {isSubmitting ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Scissors className="mr-2 size-4" />}
          Start Transcription
        </Button>
      </CardContent>
    </Card>
  );
}
