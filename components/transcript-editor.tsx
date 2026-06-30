"use client";

import * as React from "react";
import { CheckSquare, Download, Eye, FileText, Loader2, PencilLine, Play, Plus, Save, Trash2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/status-badge";
import type { ActionItem, MeetingPayload, SpeakerMapping, TranscriptSegment } from "@/lib/types";
import { formatBytes, formatDuration } from "@/lib/utils";

type GenerateKind = "summary" | "minutes" | "actionItems" | "custom";

const speakerSorter = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function uniqueSpeakers(segments: TranscriptSegment[], speakerMapping: SpeakerMapping) {
  return Array.from(new Set([...segments.map((segment) => segment.speaker).filter(Boolean), ...Object.keys(speakerMapping)])).sort((a, b) =>
    speakerSorter.compare(a, b)
  );
}

function nextSpeakerId(existingSpeakers: string[]) {
  const usedNumbers = new Set(
    existingSpeakers
      .map((speaker) => speaker.match(/^speaker\s*(\d+)$/i)?.[1])
      .filter((value): value is string => Boolean(value))
      .map((value) => Number.parseInt(value, 10))
  );

  let index = 1;
  while (usedNumbers.has(index) || existingSpeakers.includes(`Speaker ${index}`)) {
    index += 1;
  }
  return `Speaker ${index}`;
}

function documentButtonLabel(kind: GenerateKind) {
  if (kind === "summary") return "Summary";
  if (kind === "minutes") return "Minutes";
  if (kind === "actionItems") return "Actions";
  return "Custom";
}

function documentButtonIcon(kind: GenerateKind, isLoading: boolean) {
  if (isLoading) return <Loader2 className="mr-2 size-4 animate-spin" />;
  if (kind === "actionItems") return <CheckSquare className="mr-2 size-4" />;
  if (kind === "custom") return <PencilLine className="mr-2 size-4" />;
  return <FileText className="mr-2 size-4" />;
}

export function TranscriptEditor({ initialMeeting }: { initialMeeting: MeetingPayload }) {
  const [meeting, setMeeting] = React.useState(initialMeeting);
  const [segments, setSegments] = React.useState(initialMeeting.segments);
  const [speakerMapping, setSpeakerMapping] = React.useState<SpeakerMapping>(initialMeeting.speakerMapping);
  const [summary, setSummary] = React.useState(initialMeeting.summary || "");
  const [minutes, setMinutes] = React.useState(initialMeeting.minutes || "");
  const [actionItems, setActionItems] = React.useState<ActionItem[]>(initialMeeting.actionItems);
  const [customPrompt, setCustomPrompt] = React.useState(initialMeeting.customPrompt || "");
  const [customOutput, setCustomOutput] = React.useState(initialMeeting.customOutput || "");
  const [isDirty, setIsDirty] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [generating, setGenerating] = React.useState<GenerateKind | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const speakers = React.useMemo(() => uniqueSpeakers(segments, speakerMapping), [segments, speakerMapping]);
  const speakerUsage = React.useMemo(() => {
    const usage: Record<string, number> = {};
    for (const segment of segments) {
      usage[segment.speaker] = (usage[segment.speaker] || 0) + 1;
    }
    return usage;
  }, [segments]);
  const isWorking = meeting.status === "processing" || meeting.status === "transcribing";
  const transcriptionEnd = meeting.transcriptionEnd || meeting.duration || 0;
  const hasTranscriptionRange =
    Boolean(meeting.duration) &&
    (meeting.transcriptionStart > 0.05 ||
      (meeting.transcriptionEnd ? meeting.transcriptionEnd < (meeting.duration || 0) - 0.05 : false));

  React.useEffect(() => {
    if (meeting.status === "completed" || meeting.status === "failed") return;

    const interval = window.setInterval(async () => {
      const response = await fetch(`/api/meetings/${meeting.id}`, { cache: "no-store" });
      if (!response.ok) return;
      const payload = (await response.json()) as MeetingPayload;
      setMeeting(payload);
      if (!isDirty) {
        setSegments(payload.segments);
        setSpeakerMapping(payload.speakerMapping);
        setSummary(payload.summary || "");
        setMinutes(payload.minutes || "");
        setActionItems(payload.actionItems);
        setCustomPrompt(payload.customPrompt || "");
        setCustomOutput(payload.customOutput || "");
      }
    }, 2500);

    return () => window.clearInterval(interval);
  }, [isDirty, meeting.id, meeting.status]);

  function updateSegment(id: string, patch: Partial<TranscriptSegment>) {
    setSegments((current) => current.map((segment) => (segment.id === id ? { ...segment, ...patch } : segment)));
    setIsDirty(true);
  }

  function updateSpeakerMapping(speaker: string, value: string) {
    setSpeakerMapping((current) => ({ ...current, [speaker]: value }));
    setIsDirty(true);
  }

  function addSpeakerMapping() {
    const speaker = nextSpeakerId(speakers);
    setSpeakerMapping((current) => ({ ...current, [speaker]: "" }));
    setIsDirty(true);
  }

  function deleteSpeakerMapping(speaker: string) {
    const usageCount = speakerUsage[speaker] || 0;
    if (usageCount > 0) {
      setError(`${speaker} is used by ${usageCount} transcript segment${usageCount === 1 ? "" : "s"}. Reassign those segments before deleting it.`);
      return;
    }

    setError(null);
    setSpeakerMapping((current) => {
      const next = { ...current };
      delete next[speaker];
      return next;
    });
    setIsDirty(true);
  }

  function updateSummary(value: string) {
    setSummary(value);
    setIsDirty(true);
  }

  function updateMinutes(value: string) {
    setMinutes(value);
    setIsDirty(true);
  }

  function updateActionItems(nextItems: ActionItem[]) {
    setActionItems(nextItems);
    setIsDirty(true);
  }

  function updateCustomPrompt(value: string) {
    setCustomPrompt(value);
    setIsDirty(true);
  }

  function updateCustomOutput(value: string) {
    setCustomOutput(value);
    setIsDirty(true);
  }

  async function saveChanges() {
    setIsSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/meetings/${meeting.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ segments, speakerMapping, summary, minutes, actionItems, customPrompt, customOutput })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Save failed.");
      }
      const payload = (await response.json()) as MeetingPayload;
      setMeeting(payload);
      setSegments(payload.segments);
      setSpeakerMapping(payload.speakerMapping);
      setSummary(payload.summary || "");
      setMinutes(payload.minutes || "");
      setActionItems(payload.actionItems);
      setCustomPrompt(payload.customPrompt || "");
      setCustomOutput(payload.customOutput || "");
      setIsDirty(false);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Save failed.");
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  async function startTranscription() {
    setError(null);
    const response = await fetch(`/api/meetings/${meeting.id}/transcribe`, { method: "POST" });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      setError(payload?.error || "Could not start transcription.");
      return;
    }
    const latest = await fetch(`/api/meetings/${meeting.id}`).then((res) => res.json());
    setMeeting(latest);
    setSegments(latest.segments);
    setSpeakerMapping(latest.speakerMapping);
    setSummary(latest.summary || "");
    setMinutes(latest.minutes || "");
    setActionItems(latest.actionItems);
    setCustomPrompt(latest.customPrompt || "");
    setCustomOutput(latest.customOutput || "");
  }

  async function generate(kind: GenerateKind) {
    if (kind === "custom" && !customPrompt.trim()) {
      setError("Write a custom request first.");
      return;
    }

    setGenerating(kind);
    setError(null);
    try {
      if (isDirty) {
        const saved = await saveChanges();
        if (!saved) return;
      }
      const response = await fetch(`/api/meetings/${meeting.id}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: kind, prompt: kind === "custom" ? customPrompt : undefined })
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Document draft failed.");
      }
      const payload = (await response.json()) as MeetingPayload;
      setMeeting(payload);
      setSegments(payload.segments);
      setSpeakerMapping(payload.speakerMapping);
      setSummary(payload.summary || "");
      setMinutes(payload.minutes || "");
      setActionItems(payload.actionItems);
      setCustomPrompt(payload.customPrompt || "");
      setCustomOutput(payload.customOutput || "");
      setIsDirty(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Document draft failed.");
    } finally {
      setGenerating(null);
    }
  }

  async function exportMeeting(format: "txt" | "md" | "docx" | "pdf") {
    if (isDirty) {
      const saved = await saveChanges();
      if (!saved) return;
    }
    window.location.href = `/api/meetings/${meeting.id}/export?format=${format}`;
  }

  return (
    <main className="container py-5 md:py-6">
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold md:text-2xl">{meeting.title || meeting.originalFileName}</h1>
            <StatusBadge status={meeting.status} />
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground sm:text-sm">
            <span>{formatBytes(meeting.fileSize)}</span>
            <span>{formatDuration(meeting.duration)}</span>
            {hasTranscriptionRange ? (
              <span>
                Range {formatDuration(meeting.transcriptionStart)}-{formatDuration(transcriptionEnd)}
              </span>
            ) : null}
            <span>{segments.length} segments</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {meeting.status === "uploaded" ? (
            <Button onClick={startTranscription}>
              <Play className="mr-2 size-4" />
              Start
            </Button>
          ) : null}
          <Button variant="outline" onClick={saveChanges} disabled={isSaving || !isDirty}>
            {isSaving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Save className="mr-2 size-4" />}
            Save
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Download className="mr-2 size-4" />
                Export
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={(event) => event.preventDefault()} asChild>
                <button type="button" className="w-full" onClick={() => exportMeeting("txt")}>
                  TXT
                </button>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={(event) => event.preventDefault()} asChild>
                <button type="button" className="w-full" onClick={() => exportMeeting("md")}>
                  Markdown
                </button>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={(event) => event.preventDefault()} asChild>
                <button type="button" className="w-full" onClick={() => exportMeeting("docx")}>
                  DOCX
                </button>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={(event) => event.preventDefault()} asChild>
                <button type="button" className="w-full" onClick={() => exportMeeting("pdf")}>
                  PDF
                </button>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive" className="mb-5 rounded-2xl">
          <AlertTitle>Notice</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {meeting.errorMessage ? (
        <Alert variant="destructive" className="mb-5 rounded-2xl">
          <AlertTitle>Processing failed</AlertTitle>
          <AlertDescription>{meeting.errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {isWorking ? (
        <Card className="mb-5 rounded-2xl border-border/70 bg-card/80 shadow-sm shadow-black/[0.03]">
          <CardContent className="flex items-center gap-4 p-4">
            <Loader2 className="size-4 animate-spin text-primary" />
            <div className="flex-1">
              <div className="text-sm font-medium">Transcribing</div>
              <div className="mt-1 text-sm text-muted-foreground">Waiting for the transcript.</div>
            </div>
            <Progress value={meeting.status === "processing" ? 35 : 72} className="hidden max-w-56 md:block" />
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[360px_1fr]">
        <aside className="space-y-5 lg:self-start">
          <Card className="rounded-2xl border-border/70 bg-card/80 shadow-sm shadow-black/[0.03]">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Play className="size-4" />
                Audio
              </CardTitle>
              <CardDescription className="truncate">{meeting.originalFileName}</CardDescription>
            </CardHeader>
            <CardContent>
              <audio controls className="w-full" src={`/api/meetings/${meeting.id}/audio`} />
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border/70 bg-card/80 shadow-sm shadow-black/[0.03]">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-sm">Speakers</CardTitle>
                  <CardDescription>Display names</CardDescription>
                </div>
                <Button type="button" variant="outline" size="icon" className="size-8 rounded-full" aria-label="Add speaker" onClick={addSpeakerMapping}>
                  <Plus className="size-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {speakers.length ? (
                speakers.map((speaker) => (
                  <div key={speaker} className="grid grid-cols-[86px_1fr_auto] items-center gap-2 rounded-xl border border-border/60 bg-background/60 p-2">
                    <Badge variant="secondary" className="justify-center truncate rounded-full font-normal">
                      {speaker}
                    </Badge>
                    <Input
                      value={speakerMapping[speaker] || ""}
                      placeholder="Display name"
                      onChange={(event) => updateSpeakerMapping(speaker, event.target.value)}
                      className="h-8"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9"
                      aria-label={`Delete ${speaker}`}
                      title={
                        speakerUsage[speaker]
                          ? `Used by ${speakerUsage[speaker]} transcript segment${speakerUsage[speaker] === 1 ? "" : "s"}`
                          : `Delete ${speaker}`
                      }
                      disabled={Boolean(speakerUsage[speaker])}
                      onClick={() => deleteSpeakerMapping(speaker)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                ))
              ) : (
                <div className="text-sm text-muted-foreground">Speaker fields appear after transcription completes.</div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border/70 bg-card/80 shadow-sm shadow-black/[0.03]">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <FileText className="size-4" />
                Documents
              </CardTitle>
              <CardDescription>Draft from the edited transcript.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {(["summary", "minutes", "actionItems"] as GenerateKind[]).map((kind) => (
                <Button
                  key={kind}
                  variant="ghost"
                  className="h-10 w-full justify-start rounded-xl border border-border/60 bg-background/60 px-3 hover:bg-muted/60"
                  disabled={meeting.status !== "completed" || generating !== null}
                  onClick={() => generate(kind)}
                >
                  {documentButtonIcon(kind, generating === kind)}
                  {documentButtonLabel(kind)}
                </Button>
              ))}
              <div className="border-t pt-3">
                <Label htmlFor="custom-generate-prompt" className="text-xs">
                  Custom request
                </Label>
                <Textarea
                  id="custom-generate-prompt"
                  value={customPrompt}
                  placeholder="Write the document request."
                  onChange={(event) => updateCustomPrompt(event.target.value)}
                  className="mt-2 min-h-[92px] resize-y rounded-xl bg-background/70 text-sm"
                />
                <Button
                  variant="ghost"
                  className="mt-3 h-10 w-full justify-start rounded-xl border border-border/60 bg-background/60 px-3 hover:bg-muted/60"
                  disabled={meeting.status !== "completed" || generating !== null || !customPrompt.trim()}
                  onClick={() => generate("custom")}
                >
                  {documentButtonIcon("custom", generating === "custom")}
                  Custom
                </Button>
              </div>
            </CardContent>
          </Card>
        </aside>

        <section className="space-y-5">
          <Card className="rounded-2xl border-border/70 bg-card/80 shadow-sm shadow-black/[0.03]">
            <CardContent className="p-4">
              <Tabs defaultValue="transcript">
                <TabsList className="flex h-auto flex-wrap justify-start rounded-2xl bg-muted/55 p-1">
                  <TabsTrigger value="transcript" className="rounded-xl">Transcript</TabsTrigger>
                  <TabsTrigger value="summary" className="rounded-xl">Summary</TabsTrigger>
                  <TabsTrigger value="minutes" className="rounded-xl">Minutes</TabsTrigger>
                  <TabsTrigger value="actions" className="rounded-xl">Action Items</TabsTrigger>
                  <TabsTrigger value="custom" className="rounded-xl">Custom</TabsTrigger>
                </TabsList>

                <TabsContent value="transcript" className="mt-5 space-y-3">
                  {segments.length ? (
                    segments.map((segment, index) => {
                      const displayName = speakerMapping[segment.speaker] || segment.speaker;
                      return (
                        <div key={segment.id} className="rounded-2xl border border-border/60 bg-background/70 p-3 shadow-sm shadow-black/[0.02]">
                          <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <Badge variant="outline" className="rounded-full font-normal">{String(index + 1).padStart(2, "0")}</Badge>
                              <span>{formatDuration(segment.start)} - {formatDuration(segment.end)}</span>
                              <span>{displayName}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Label htmlFor={`speaker-${segment.id}`} className="sr-only">
                                Speaker
                              </Label>
                              <Input
                                id={`speaker-${segment.id}`}
                                value={segment.speaker}
                                onChange={(event) => updateSegment(segment.id, { speaker: event.target.value })}
                                className="h-8 w-[140px] rounded-full"
                              />
                            </div>
                          </div>
                          <Textarea
                            value={segment.text}
                            onChange={(event) => updateSegment(segment.id, { text: event.target.value })}
                            className="min-h-[96px] resize-y rounded-xl border-border/60 bg-muted/25 text-[15px] leading-7 shadow-none focus-visible:ring-1"
                          />
                        </div>
                      );
                    })
                  ) : (
                    <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                      Transcript segments will appear here after processing.
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="summary" className="mt-5">
                  <MarkdownEditor value={summary} empty="No summary generated yet." onChange={updateSummary} />
                </TabsContent>

                <TabsContent value="minutes" className="mt-5">
                  <MarkdownEditor value={minutes} empty="No meeting minutes generated yet." onChange={updateMinutes} />
                </TabsContent>

                <TabsContent value="actions" className="mt-5">
                  <ActionItemsEditor actionItems={actionItems} onChange={updateActionItems} />
                </TabsContent>

                <TabsContent value="custom" className="mt-5">
                  <MarkdownEditor value={customOutput} empty="No custom output generated yet." onChange={updateCustomOutput} />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  );
}

function ModeToggle({ mode, onChange }: { mode: "edit" | "preview"; onChange: (mode: "edit" | "preview") => void }) {
  return (
    <div className="inline-flex rounded-xl border border-border/60 bg-background/70 p-1">
      <Button type="button" variant={mode === "edit" ? "secondary" : "ghost"} size="sm" className="h-7 rounded-lg px-3" onClick={() => onChange("edit")}>
        <PencilLine className="mr-1.5 size-3.5" />
        Edit
      </Button>
      <Button
        type="button"
        variant={mode === "preview" ? "secondary" : "ghost"}
        size="sm"
        className="h-7 rounded-lg px-3"
        onClick={() => onChange("preview")}
      >
        <Eye className="mr-1.5 size-3.5" />
        Preview
      </Button>
    </div>
  );
}

function MarkdownEditor({ value, empty, onChange }: { value: string; empty: string; onChange: (value: string) => void }) {
  const [mode, setMode] = React.useState<"edit" | "preview">("edit");

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <ModeToggle mode={mode} onChange={setMode} />
      </div>
      {mode === "edit" ? (
        <AutoGrowingMarkdownTextarea value={value} placeholder={empty} onChange={onChange} />
      ) : (
        <MarkdownPreview text={value} empty={empty} />
      )}
    </div>
  );
}

function AutoGrowingMarkdownTextarea({
  value,
  placeholder,
  onChange
}: {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  React.useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.max(460, textarea.scrollHeight)}px`;
  }, [value]);

  return (
    <Textarea
      ref={textareaRef}
      value={value}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className="min-h-[460px] resize-none overflow-hidden rounded-2xl border-border/70 bg-background/80 font-mono text-sm leading-6 shadow-sm shadow-black/[0.02]"
    />
  );
}

function inlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    const bold = part.match(/^\*\*([^*]+)\*\*$/);
    return bold ? <strong key={index}>{bold[1]}</strong> : <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

function parseMarkdownTable(lines: string[], startIndex: number) {
  const rows: string[][] = [];
  let index = startIndex;

  while (index < lines.length && lines[index].trim().startsWith("|") && lines[index].trim().endsWith("|")) {
    const cells = lines[index]
      .trim()
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());

    if (!cells.every((cell) => /^:?-{3,}:?$/.test(cell))) {
      rows.push(cells);
    }
    index += 1;
  }

  return { rows, nextIndex: index };
}

function MarkdownPreview({ text, empty }: { text: string; empty: string }) {
  const value = text.trim();
  if (!value) {
    return <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">{empty}</div>;
  }

  const lines = value.split("\n");
  const blocks: React.ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      continue;
    }

    if (line.startsWith("|") && line.endsWith("|")) {
      const { rows, nextIndex } = parseMarkdownTable(lines, index);
      const [header, ...body] = rows;
      blocks.push(
        <div key={`table-${index}`} className="my-4 overflow-x-auto rounded-2xl border border-border/70">
          <table className="w-full min-w-[620px] text-sm">
            {header ? (
              <thead className="bg-muted/50 text-left">
                <tr>{header.map((cell, cellIndex) => <th key={cellIndex} className="px-3 py-2 font-medium">{inlineMarkdown(cell)}</th>)}</tr>
              </thead>
            ) : null}
            <tbody>
              {body.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} className="border-t px-3 py-2 align-top">
                      {inlineMarkdown(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      index = nextIndex;
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const className = level === 1 ? "mt-2 text-xl font-semibold" : level === 2 ? "mt-5 text-base font-semibold" : "mt-4 text-sm font-semibold";
      blocks.push(
        <div key={`heading-${index}`} className={className}>
          {inlineMarkdown(heading[2])}
        </div>
      );
      index += 1;
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      blocks.push(
        <div key={`bullet-${index}`} className="flex gap-2 text-sm leading-7">
          <span className="mt-3 size-1.5 shrink-0 rounded-full bg-muted-foreground" />
          <span>{inlineMarkdown(bullet[1])}</span>
        </div>
      );
      index += 1;
      continue;
    }

    blocks.push(
      <p key={`paragraph-${index}`} className="text-sm leading-7">
        {inlineMarkdown(line)}
      </p>
    );
    index += 1;
  }

  return <div className="rounded-2xl border border-border/70 bg-background/80 p-5 shadow-sm shadow-black/[0.02]">{blocks}</div>;
}

function actionItemsMarkdown(actionItems: ActionItem[]) {
  if (!actionItems.length) return "";
  const rows = actionItems.map((item) => {
    const evidence = item.evidenceSegmentIds.join(", ");
    return `| ${item.task} | ${item.owner || ""} | ${item.deadline || ""} | ${evidence} |`;
  });
  return ["| Task | Owner | Deadline | References |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

function ActionItemsEditor({ actionItems, onChange }: { actionItems: ActionItem[]; onChange: (actionItems: ActionItem[]) => void }) {
  const [mode, setMode] = React.useState<"edit" | "preview">("edit");

  function updateItem(id: string, patch: Partial<ActionItem>) {
    onChange(actionItems.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function updateEvidence(id: string, value: string) {
    updateItem(id, {
      evidenceSegmentIds: value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    });
  }

  function addItem() {
    onChange([...actionItems, { id: crypto.randomUUID(), task: "", owner: "", deadline: "", evidenceSegmentIds: [] }]);
  }

  function deleteItem(id: string) {
    onChange(actionItems.filter((item) => item.id !== id));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" size="sm" onClick={addItem}>
          <Plus className="mr-2 size-4" />
          Add item
        </Button>
        <ModeToggle mode={mode} onChange={setMode} />
      </div>

      {mode === "preview" ? (
        <MarkdownPreview text={actionItemsMarkdown(actionItems)} empty="No action items generated yet." />
      ) : actionItems.length ? (
        <div className="space-y-3">
          {actionItems.map((item, index) => (
            <div key={item.id} className="rounded-2xl border border-border/60 bg-background/70 p-3 shadow-sm shadow-black/[0.02]">
              <div className="mb-3 flex items-center justify-between gap-3">
                <Badge variant="outline" className="rounded-full font-normal">{String(index + 1).padStart(2, "0")}</Badge>
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Delete action item" onClick={() => deleteItem(item.id)}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1.5 md:col-span-3">
                  <Label htmlFor={`task-${item.id}`}>Task</Label>
                  <Textarea
                    id={`task-${item.id}`}
                    value={item.task}
                    onChange={(event) => updateItem(item.id, { task: event.target.value })}
                    className="min-h-[76px] resize-y rounded-xl bg-muted/25"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`owner-${item.id}`}>Owner</Label>
                  <Input id={`owner-${item.id}`} value={item.owner || ""} onChange={(event) => updateItem(item.id, { owner: event.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`deadline-${item.id}`}>Deadline</Label>
                  <Input
                    id={`deadline-${item.id}`}
                    value={item.deadline || ""}
                    onChange={(event) => updateItem(item.id, { deadline: event.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`evidence-${item.id}`}>Reference segments</Label>
                  <Input
                    id={`evidence-${item.id}`}
                    value={item.evidenceSegmentIds.join(", ")}
                    onChange={(event) => updateEvidence(item.id, event.target.value)}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">No action items generated yet.</div>
      )}
    </div>
  );
}
