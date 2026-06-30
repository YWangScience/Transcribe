"use client";

import * as React from "react";
import { Maximize2, Pause, Play, RotateCcw, Scissors, SkipBack, SkipForward, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CutRange } from "@/lib/types";
import { formatDuration } from "@/lib/utils";

type AudioRangeSelectorProps = {
  file: File;
  duration: number | null;
  start: number;
  end: number;
  currentTime?: number;
  isPlaying?: boolean;
  cutRanges?: CutRange[];
  onChange: (range: { start: number; end: number }) => void;
  onPlaySelection?: () => void;
  onPause?: () => void;
  onSeek?: (time: number) => void;
  onCutSelection?: () => void;
  onRemoveCut?: (id: string) => void;
  onClearCuts?: () => void;
};

type DragState =
  | {
      mode: "range" | "start" | "end";
      anchor: number;
    }
  | null;

const TIMELINE_HEIGHT = 28;
const MIN_RANGE_SECONDS = 0.25;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function cssColor(name: string, fallback: string) {
  if (typeof window === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value ? `hsl(${value})` : fallback;
}

function numberInputValue(value: number) {
  return Number.isFinite(value) ? value.toFixed(2) : "0.00";
}

export function AudioRangeSelector({
  file,
  duration,
  start,
  end,
  currentTime = 0,
  isPlaying = false,
  cutRanges = [],
  onChange,
  onPlaySelection,
  onPause,
  onSeek,
  onCutSelection,
  onRemoveCut,
  onClearCuts
}: AudioRangeSelectorProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const dragRef = React.useRef<DragState>(null);
  const [peaks, setPeaks] = React.useState<number[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [viewportStart, setViewportStart] = React.useState(0);
  const effectiveDuration = duration || 0;
  const minRange = Math.min(MIN_RANGE_SECONDS, effectiveDuration || MIN_RANGE_SECONDS);
  const visibleDuration = effectiveDuration ? effectiveDuration / zoom : 0;
  const maxViewportStart = Math.max(0, effectiveDuration - visibleDuration);
  const visibleStart = clamp(viewportStart, 0, maxViewportStart);
  const visibleEnd = Math.min(effectiveDuration, visibleStart + visibleDuration);
  const selectedDuration = Math.max(0, end - start);

  const setRange = React.useCallback(
    (nextStart: number, nextEnd: number) => {
      if (!effectiveDuration) return;
      const orderedStart = Math.min(nextStart, nextEnd);
      const orderedEnd = Math.max(nextStart, nextEnd);
      const safeStart = clamp(orderedStart, 0, effectiveDuration);
      const safeEnd = clamp(Math.max(orderedEnd, safeStart + minRange), 0, effectiveDuration);
      onChange({
        start: clamp(safeStart, 0, Math.max(0, effectiveDuration - minRange)),
        end: safeEnd
      });
    },
    [effectiveDuration, minRange, onChange]
  );

  React.useEffect(() => {
    setViewportStart((current) => clamp(current, 0, maxViewportStart));
  }, [maxViewportStart]);

  React.useEffect(() => {
    if (!isPlaying || zoom <= 1 || !effectiveDuration) return;
    if (currentTime < visibleStart || currentTime > visibleEnd) {
      setViewportStart(clamp(currentTime - visibleDuration * 0.18, 0, maxViewportStart));
    }
  }, [currentTime, effectiveDuration, isPlaying, maxViewportStart, visibleDuration, visibleEnd, visibleStart, zoom]);

  React.useEffect(() => {
    let cancelled = false;

    async function decode() {
      setIsLoading(true);
      setError(null);
      setPeaks([]);

      try {
        const AudioContextCtor =
          window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioContextCtor) throw new Error("Audio decoding is not supported in this browser.");

        const context = new AudioContextCtor();
        const arrayBuffer = await file.arrayBuffer();
        const audioBuffer = await context.decodeAudioData(arrayBuffer.slice(0));
        await context.close();

        if (cancelled) return;

        const channel = audioBuffer.getChannelData(0);
        const bucketCount = Math.min(4800, Math.max(600, Math.floor(audioBuffer.duration * 16)));
        const samplesPerBucket = Math.max(1, Math.floor(channel.length / bucketCount));
        const nextPeaks: number[] = [];

        for (let bucket = 0; bucket < bucketCount; bucket += 1) {
          const startSample = bucket * samplesPerBucket;
          const endSample = Math.min(channel.length, startSample + samplesPerBucket);
          let max = 0;
          for (let sample = startSample; sample < endSample; sample += 1) {
            max = Math.max(max, Math.abs(channel[sample] || 0));
          }
          nextPeaks.push(max);
        }

        const strongest = Math.max(...nextPeaks, 0.01);
        setPeaks(nextPeaks.map((peak) => peak / strongest));
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not draw waveform.");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    decode();

    return () => {
      cancelled = true;
    };
  }, [file]);

  const timeToX = React.useCallback(
    (time: number, width: number) => {
      if (!effectiveDuration || !visibleDuration) return 0;
      return ((time - visibleStart) / visibleDuration) * width;
    },
    [effectiveDuration, visibleDuration, visibleStart]
  );

  const draw = React.useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const context = canvas.getContext("2d");
    if (!context) return;

    context.scale(dpr, dpr);
    context.clearRect(0, 0, width, height);

    const foreground = cssColor("--foreground", "#18181b");
    const muted = cssColor("--muted-foreground", "#71717a");
    const border = cssColor("--border", "#d4d4d8");
    const primary = cssColor("--primary", "#0a84ff");
    const waveformTop = TIMELINE_HEIGHT + 6;
    const waveformHeight = height - waveformTop - 14;
    const centerY = waveformTop + waveformHeight / 2;
    const barWidth = Math.max(1, width / Math.max(1, Math.min(peaks.length, 1400)));
    const selectedStartX = timeToX(start, width);
    const selectedEndX = timeToX(end, width);
    const selectedLeft = clamp(Math.min(selectedStartX, selectedEndX), 0, width);
    const selectedRight = clamp(Math.max(selectedStartX, selectedEndX), 0, width);

    context.fillStyle = border;
    context.globalAlpha = 0.55;
    context.fillRect(0, TIMELINE_HEIGHT, width, 1);
    context.globalAlpha = 1;

    const tickCount = Math.max(3, Math.floor(width / 110));
    context.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    context.textBaseline = "top";
    for (let index = 0; index <= tickCount; index += 1) {
      const ratio = index / tickCount;
      const x = ratio * width;
      const time = visibleStart + ratio * visibleDuration;
      context.fillStyle = border;
      context.globalAlpha = 0.8;
      context.fillRect(x, 18, 1, height - 24);
      context.globalAlpha = 1;
      context.fillStyle = muted;
      context.fillText(formatDuration(time), Math.min(width - 44, x + 4), 4);
    }

    if (selectedRight > selectedLeft) {
      context.globalAlpha = 0.08;
      context.fillStyle = primary;
      context.fillRect(selectedLeft, TIMELINE_HEIGHT + 1, selectedRight - selectedLeft, height - TIMELINE_HEIGHT - 1);
      context.globalAlpha = 1;
    }

    for (const cut of cutRanges) {
      const cutStartX = timeToX(cut.start, width);
      const cutEndX = timeToX(cut.end, width);
      const cutLeft = clamp(Math.min(cutStartX, cutEndX), 0, width);
      const cutRight = clamp(Math.max(cutStartX, cutEndX), 0, width);
      if (cutRight <= 0 || cutLeft >= width || cutRight - cutLeft < 1) continue;
      const markerTop = TIMELINE_HEIGHT + 1;
      const markerHeight = height - TIMELINE_HEIGHT - 1;
      const cutWidth = cutRight - cutLeft;

      context.globalAlpha = 0.16;
      context.fillStyle = "#ef4444";
      context.fillRect(cutLeft, markerTop, cutWidth, markerHeight);
      context.globalAlpha = 0.9;
      context.fillRect(clamp(Math.round(cutLeft) - 1, 0, Math.max(0, width - 2)), markerTop, Math.min(2, cutWidth), markerHeight);
      context.fillRect(clamp(Math.round(cutRight) - 1, 0, Math.max(0, width - 2)), markerTop, Math.min(2, cutWidth), markerHeight);
      context.globalAlpha = 1;
    }

    for (let x = 0; x < width; x += Math.max(1, Math.floor(barWidth))) {
      const time = visibleStart + (x / width) * visibleDuration;
      const peakIndex = effectiveDuration ? Math.floor((time / effectiveDuration) * peaks.length) : 0;
      const peak = peaks[Math.min(peaks.length - 1, Math.max(0, peakIndex))] || 0.025;
      const barHeight = Math.max(2, peak * waveformHeight);
      const inside = x >= selectedStartX && x <= selectedEndX;
      context.fillStyle = inside ? foreground : muted;
      context.globalAlpha = inside ? 0.86 : 0.24;
      context.fillRect(x, centerY - barHeight / 2, Math.max(1, barWidth - 1), barHeight);
    }

    context.globalAlpha = 1;
    context.fillStyle = primary;
    if (selectedStartX >= 0 && selectedStartX <= width) context.fillRect(selectedStartX - 1, TIMELINE_HEIGHT, 2, height - TIMELINE_HEIGHT);
    if (selectedEndX >= 0 && selectedEndX <= width) context.fillRect(selectedEndX - 1, TIMELINE_HEIGHT, 2, height - TIMELINE_HEIGHT);

    if (currentTime >= visibleStart && currentTime <= visibleEnd) {
      const playheadX = timeToX(currentTime, width);
      context.strokeStyle = primary;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(playheadX, 0);
      context.lineTo(playheadX, height);
      context.stroke();
      context.beginPath();
      context.moveTo(playheadX - 5, TIMELINE_HEIGHT);
      context.lineTo(playheadX + 5, TIMELINE_HEIGHT);
      context.lineTo(playheadX, TIMELINE_HEIGHT + 7);
      context.closePath();
      context.fill();
    }

    context.globalAlpha = 1;
  }, [currentTime, cutRanges, effectiveDuration, end, peaks, start, timeToX, visibleDuration, visibleEnd, visibleStart]);

  React.useEffect(() => {
    draw();
    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [draw]);

  function visibleTimeFromPointer(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas || !effectiveDuration || !visibleDuration) return 0;
    const rect = canvas.getBoundingClientRect();
    const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    return clamp(visibleStart + ratio * visibleDuration, 0, effectiveDuration);
  }

  function updateZoom(nextZoom: number, anchor = currentTime || start) {
    if (!effectiveDuration) return;
    const safeZoom = clamp(nextZoom, 1, 24);
    const nextVisibleDuration = effectiveDuration / safeZoom;
    const nextMaxViewportStart = Math.max(0, effectiveDuration - nextVisibleDuration);
    setZoom(safeZoom);
    setViewportStart(clamp(anchor - nextVisibleDuration / 2, 0, nextMaxViewportStart));
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!effectiveDuration) return;

    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    const y = event.clientY - rect.top;
    const time = visibleTimeFromPointer(event);

    if (y <= TIMELINE_HEIGHT) {
      onSeek?.(time);
      return;
    }

    const width = rect.width;
    const handleTolerance = Math.max(10, width * 0.012);
    const startX = timeToX(start, width);
    const endX = timeToX(end, width);
    const x = timeToX(time, width);

    if (Math.abs(x - startX) <= handleTolerance) {
      dragRef.current = { mode: "start", anchor: end };
    } else if (Math.abs(x - endX) <= handleTolerance) {
      dragRef.current = { mode: "end", anchor: start };
    } else {
      dragRef.current = { mode: "range", anchor: time };
      setRange(time, time);
    }

    canvas.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const drag = dragRef.current;
    if (!drag) return;

    const time = visibleTimeFromPointer(event);
    if (drag.mode === "start") setRange(time, drag.anchor);
    if (drag.mode === "end") setRange(drag.anchor, time);
    if (drag.mode === "range") setRange(drag.anchor, time);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleNumberChange(field: "start" | "end", value: string) {
    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed)) return;
    if (field === "start") setRange(parsed, end);
    if (field === "end") setRange(start, parsed);
  }

  return (
    <div className="overflow-hidden rounded-[24px] border border-white/60 bg-background/65 shadow-inner backdrop-blur dark:border-white/10">
      <div className="flex flex-col gap-3 border-b border-white/50 p-3 dark:border-white/10 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="default"
            size="icon"
            className="size-9 rounded-full"
            aria-label={isPlaying ? "Pause" : "Play selection"}
            onClick={isPlaying ? onPause : onPlaySelection}
            disabled={!effectiveDuration}
          >
            {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!effectiveDuration} onClick={() => onSeek?.(start)}>
            <SkipBack className="mr-2 size-3.5" />
            In
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!effectiveDuration} onClick={() => onSeek?.(end)}>
            <SkipForward className="mr-2 size-3.5" />
            Out
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!effectiveDuration} onClick={() => setRange(currentTime, end)}>
            <Scissors className="mr-2 size-3.5" />
            Set In
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!effectiveDuration} onClick={() => setRange(start, currentTime)}>
            <Scissors className="mr-2 size-3.5 rotate-180" />
            Set Out
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!effectiveDuration || selectedDuration < 0.25} onClick={onCutSelection}>
            <Scissors className="mr-2 size-3.5" />
            Cut
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Zoom out" disabled={!effectiveDuration || zoom <= 1} onClick={() => updateZoom(zoom / 1.6)}>
            <ZoomOut className="size-3.5" />
          </Button>
          <div className="min-w-12 text-center font-mono text-xs text-muted-foreground">{Math.round(zoom * 100)}%</div>
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Zoom in" disabled={!effectiveDuration} onClick={() => updateZoom(zoom * 1.6)}>
            <ZoomIn className="size-3.5" />
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!effectiveDuration} onClick={() => updateZoom(1, 0)}>
            <Maximize2 className="mr-2 size-3.5" />
            Fit
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!effectiveDuration} onClick={() => setRange(0, effectiveDuration)}>
            <RotateCcw className="mr-2 size-3.5" />
            All
          </Button>
        </div>
      </div>

      <div className="grid gap-3 border-b border-white/50 p-3 dark:border-white/10 md:grid-cols-[1fr_1fr_1fr_auto]">
        <div className="space-y-1.5">
          <Label htmlFor="selection-start" className="text-[11px] text-muted-foreground">
            Start
          </Label>
          <Input
            id="selection-start"
            type="number"
            min={0}
            max={effectiveDuration}
            step={0.1}
            value={numberInputValue(start)}
            onChange={(event) => handleNumberChange("start", event.target.value)}
            className="h-9 font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="selection-end" className="text-[11px] text-muted-foreground">
            End
          </Label>
          <Input
            id="selection-end"
            type="number"
            min={0}
            max={effectiveDuration}
            step={0.1}
            value={numberInputValue(end)}
            onChange={(event) => handleNumberChange("end", event.target.value)}
            className="h-9 font-mono"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11px] text-muted-foreground">Selected</Label>
          <div className="flex h-9 items-center rounded-2xl border bg-background/70 px-3 font-mono text-sm">{formatDuration(selectedDuration)}</div>
        </div>
        <div className="flex items-end">
          <div className="flex h-9 items-center rounded-2xl border bg-background/70 px-3 font-mono text-xs text-muted-foreground">
            Playhead {formatDuration(currentTime)}
          </div>
        </div>
      </div>

      <div className="relative">
        <canvas
          ref={canvasRef}
          className="block h-48 w-full touch-none cursor-crosshair bg-background/40"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
        {isLoading ? (
          <div className="absolute inset-0 flex items-center justify-center bg-background/80 text-xs text-muted-foreground">
            Drawing waveform
          </div>
        ) : null}
      </div>

      {zoom > 1 ? (
        <div className="border-t border-white/50 px-3 py-2 dark:border-white/10">
          <input
            type="range"
            min={0}
            max={maxViewportStart}
            step={Math.max(0.01, visibleDuration / 120)}
            value={visibleStart}
            onChange={(event) => setViewportStart(Number(event.target.value))}
            className="w-full accent-foreground"
            aria-label="Waveform viewport"
          />
        </div>
      ) : null}

      {cutRanges.length ? (
        <div className="border-t border-white/50 p-3 dark:border-white/10">
          <div className="mb-2 flex items-center justify-between gap-3">
            <div className="text-xs font-medium text-muted-foreground">Cuts</div>
            <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onClearCuts}>
              Clear
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {cutRanges.map((cut) => (
              <span key={cut.id} className="inline-flex items-center gap-2 rounded-full border border-destructive/25 bg-destructive/10 px-3 py-1 text-xs text-destructive">
                <span className="font-mono">
                  {formatDuration(cut.start)}-{formatDuration(cut.end)}
                </span>
                <button type="button" className="rounded-full p-0.5 hover:bg-destructive/15" aria-label={`Remove cut ${formatDuration(cut.start)} to ${formatDuration(cut.end)}`} onClick={() => onRemoveCut?.(cut.id)}>
                  <Trash2 className="size-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {error ? <div className="m-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</div> : null}
    </div>
  );
}
