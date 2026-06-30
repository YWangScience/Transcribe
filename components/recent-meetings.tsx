"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { ArrowRight, Clock3, FileText, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/status-badge";
import type { MeetingPayload } from "@/lib/types";
import { formatBytes, formatDuration } from "@/lib/utils";

export function RecentMeetings({ meetings }: { meetings: MeetingPayload[] }) {
  const router = useRouter();
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function deleteMeeting(meeting: MeetingPayload) {
    const confirmed = window.confirm(`Delete "${meeting.title || meeting.originalFileName}"?`);
    if (!confirmed) return;

    setError(null);
    setBusyAction(`delete:${meeting.id}`);
    try {
      const response = await fetch(`/api/meetings/${meeting.id}`, { method: "DELETE" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Delete failed.");
      }
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Delete failed.");
    } finally {
      setBusyAction(null);
    }
  }

  async function redoMeeting(meeting: MeetingPayload) {
    setError(null);
    setBusyAction(`redo:${meeting.id}`);
    try {
      const response = await fetch(`/api/meetings/${meeting.id}/transcribe?redo=1`, { method: "POST" });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Redo failed.");
      }
      router.push(`/transcript/${meeting.id}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Redo failed.");
      setBusyAction(null);
    }
  }

  return (
    <Card className="liquid-panel overflow-hidden xl:sticky xl:top-20">
      <CardHeader className="border-b border-white/50 px-4 py-3 dark:border-white/10">
        <CardTitle className="text-xs font-medium uppercase text-muted-foreground">History</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {error ? <div className="border-b border-white/45 px-4 py-2 text-xs text-destructive dark:border-white/10">{error}</div> : null}
        {meetings.length ? (
          <div className="max-h-[430px] overflow-auto">
            {meetings.map((meeting) => (
              <MeetingRow
                key={meeting.id}
                meeting={meeting}
                busyAction={busyAction}
                onDelete={() => deleteMeeting(meeting)}
                onRedo={() => redoMeeting(meeting)}
              />
            ))}
          </div>
        ) : (
          <div className="px-3 py-8 text-center text-sm text-muted-foreground">No history</div>
        )}
      </CardContent>
    </Card>
  );
}

function MeetingRow({
  meeting,
  busyAction,
  onDelete,
  onRedo
}: {
  meeting: MeetingPayload;
  busyAction: string | null;
  onDelete: () => void;
  onRedo: () => void;
}) {
  const rangeEnd = meeting.transcriptionEnd || meeting.duration || 0;
  const hasRange =
    Boolean(meeting.duration) &&
    (meeting.transcriptionStart > 0.05 || (meeting.transcriptionEnd ? meeting.transcriptionEnd < (meeting.duration || 0) - 0.05 : false));
  const isDeleting = busyAction === `delete:${meeting.id}`;
  const isRedoing = busyAction === `redo:${meeting.id}`;
  const isBusy = isDeleting || isRedoing;

  return (
    <div className="group grid gap-2 border-b border-white/45 px-4 py-3 transition-colors last:border-b-0 hover:bg-background/45 dark:border-white/10">
      <div className="flex min-w-0 items-center gap-2">
        <Link href={`/transcript/${meeting.id}`} className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium">{meeting.title || meeting.originalFileName}</div>
          <div className="mt-1 flex items-center gap-2 overflow-hidden text-[11px] text-muted-foreground">
            <span className="inline-flex shrink-0 items-center gap-1">
              <Clock3 className="size-3" />
              {formatDuration(meeting.duration)}
            </span>
            <span className="shrink-0">{formatBytes(meeting.fileSize)}</span>
            <span className="inline-flex shrink-0 items-center gap-1">
              <FileText className="size-3" />
              {meeting.segments.length}
            </span>
          </div>
        </Link>
        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="ghost" size="icon" className="size-7" disabled={isBusy} aria-label="Redo transcription" onClick={onRedo}>
            {isRedoing ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-7" disabled={isBusy} aria-label="Delete meeting" onClick={onDelete}>
            {isDeleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
          </Button>
          <Link href={`/transcript/${meeting.id}`} aria-label="Open meeting">
            <ArrowRight className="size-3.5 text-muted-foreground opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />
          </Link>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <StatusBadge status={meeting.status} />
        {hasRange ? (
          <span className="truncate text-[11px] text-muted-foreground">
            {formatDuration(meeting.transcriptionStart)}-{formatDuration(rangeEnd)}
          </span>
        ) : null}
      </div>
    </div>
  );
}
