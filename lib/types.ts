export type MeetingStatus = "uploaded" | "processing" | "transcribing" | "completed" | "failed";

export type TranscriptSegment = {
  id: string;
  start: number;
  end: number;
  speaker: string;
  text: string;
};

export type ActionItem = {
  id: string;
  task: string;
  owner?: string;
  deadline?: string;
  evidenceSegmentIds: string[];
};

export type CutRange = {
  id: string;
  start: number;
  end: number;
};

export type SpeakerMapping = Record<string, string>;

export type MeetingPayload = {
  id: string;
  title?: string | null;
  originalFileName: string;
  fileName: string;
  fileMimeType: string;
  fileSize: number;
  duration?: number | null;
  transcriptionStart: number;
  transcriptionEnd?: number | null;
  cutRanges: CutRange[];
  status: MeetingStatus;
  errorMessage?: string | null;
  segments: TranscriptSegment[];
  speakerMapping: SpeakerMapping;
  summary?: string | null;
  minutes?: string | null;
  actionItems: ActionItem[];
  customPrompt?: string | null;
  customOutput?: string | null;
  createdAt: string;
  updatedAt: string;
};
