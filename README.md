# Transcribe

A Grossmann Center Project for ICRANet Meetings.

Transcribe is a local-first meeting audio workspace for uploading recordings, selecting and cutting audio ranges, transcribing speech, editing structured transcripts, mapping speaker names, drafting meeting documents, and exporting the final record.

## Screenshots

### Audio Editing Workspace

![Audio editing workspace](screenshot/Screenshot-editor.jpg)

### Transcript and Document Workspace

![Transcript and document workspace](screenshot/Screenshot-text.jpg)

## Current Features

### Audio Upload

- Upload meeting audio from the home page.
- Supported formats: `mp3`, `m4a`, `wav`, `webm`.
- Shows file name, file size, detected duration, selected range, and remaining duration after cuts.
- Saves the original audio path and meeting status in SQLite.
- Tracks processing states: `uploaded`, `processing`, `transcribing`, `completed`, `failed`.

### Waveform Audio Editor

- Renders a waveform before transcription.
- Plays the selected range, not only the full file.
- Supports selecting a transcription range directly on the waveform.
- Provides playback controls, playhead display, zoom in/out, fit, and select all.
- `Set In` and `Set Out` set the selection start/end from the current playhead.
- `Cut` marks the selected interval to be removed before transcription.
- Cut ranges can be removed individually or cleared together.
- Backend ffmpeg processing applies the selected range and cut ranges before transcription.

### Transcription

- Uses the OpenAI transcription API on the backend only.
- Default transcription model: `gpt-4o-transcribe-diarize`.
- Compatible with `whisper-1` or another OpenAI-compatible transcription model.
- Uses ffmpeg to split audio into smaller chunks when it exceeds the API file size limit.
- Transcribes each chunk and merges the result back into one structured transcript.
- Stores transcript data as segments, not only plain text:

```ts
type TranscriptSegment = {
  id: string;
  start: number;
  end: number;
  speaker: string;
  text: string;
};
```

### Transcript Editor

- Dedicated editor page at `/transcript/[id]`.
- Left side contains audio playback, speaker display names, and document actions.
- Right side contains long-form transcript and generated document editing.
- Each transcript segment is editable.
- Segment speaker IDs can be edited.
- Timestamps are displayed for every segment.
- Save button persists transcript edits, speaker mapping, generated documents, and action items.

### Speaker Management

- Initial speakers use stable IDs such as `Speaker 1`, `Speaker 2`, `Speaker 3`.
- Users can map speaker IDs to real display names.
- Real names are shown in the UI once mapped.
- Original speaker IDs are preserved for future edits.
- Speakers can be added manually.
- Speakers can be deleted when they are not used by any transcript segment.
- Exports use real mapped names when available.

### Meeting Documents

- The Documents panel can draft:
  - Summary
  - Minutes
  - Actions
  - Custom output
- Summary, minutes, and custom output support Markdown editing and preview.
- Action items are editable as structured fields.
- Exports use the edited document content, not only the first generated result.

Summary format follows the project prompt:

- Meeting Summary
- Overview
- Key Discussion Points
- Key Decisions
- Action Items
- Open Questions and Risks
- Next Steps

Minutes format follows the project prompt:

- Meeting Minutes
- Meeting Information
- Agenda
- Discussion Summary
- Decisions
- Action Items
- Risks / Issues
- Next Meeting

Action item structure:

```ts
type ActionItem = {
  id: string;
  task: string;
  owner?: string;
  deadline?: string;
  evidenceSegmentIds: string[];
};
```

### Export

Exports include:

- Speaker mapping
- Full transcript
- Meeting summary
- Meeting minutes
- Action items
- Custom output
- Selected transcription range and cut ranges

Supported export formats:

- TXT
- Markdown
- DOCX
- PDF

Export behavior:

- Speaker mappings are applied to exported transcript and generated documents.
- Consecutive transcript segments from the same speaker are merged.
- Internal evidence tags such as `[seg_22]` are removed from meeting minutes.
- Export uses the current saved edited content.

### Recent Meetings

- Shows recent meeting history on the home page.
- Existing meetings can be opened again.
- Completed meetings can be re-transcribed with redo.
- Meetings can be deleted from history.

### API Provider Settings

- OpenAI calls are made only in backend API routes and server helpers.
- API keys are never exposed to the frontend.
- The header settings button can save custom providers for:
  - Transcription
  - Text generation
- Transcription and document generation can use different API keys, base URLs, and models.
- In-app settings have the highest priority.
- Environment variables are used as fallback.

Priority order:

1. In-app saved settings
2. Task-specific environment variables
3. Shared environment variables

## Tech Stack

- Frontend: Next.js, TypeScript, Tailwind CSS, shadcn/ui-style components
- Backend: Next.js API routes
- Database: SQLite with Prisma
- Audio processing: ffmpeg
- AI API: OpenAI API or OpenAI-compatible APIs
- Transcription model: `gpt-4o-transcribe-diarize` by default
- Text model: `chatgpt-5.5` by default, configurable per deployment
- Document export: TXT, Markdown, DOCX, PDF

## Requirements

- Node.js and npm
- ffmpeg available in the system path
- OpenAI API key or compatible API provider

Check ffmpeg:

```bash
ffmpeg -version
```

## Run

```bash
npm install
cp .env.example .env
npx prisma migrate dev
npm run dev
```

Open:

```text
http://localhost:3000
```

When another app already uses port 3000:

```bash
npm run dev -- --hostname 127.0.0.1 --port 3001
```

## Environment

Minimum:

```env
OPENAI_API_KEY=
DATABASE_URL="file:./dev.db"
```

Optional shared provider override:

```env
OPENAI_BASE_URL=
```

Optional transcription provider:

```env
OPENAI_TRANSCRIPTION_API_KEY=
OPENAI_TRANSCRIPTION_BASE_URL=
OPENAI_TRANSCRIPTION_MODEL=gpt-4o-transcribe-diarize
```

Optional text provider:

```env
OPENAI_TEXT_API_KEY=
OPENAI_TEXT_BASE_URL=
OPENAI_TEXT_MODEL=chatgpt-5.5
```

Example with separate providers:

```env
OPENAI_TRANSCRIPTION_API_KEY=...
OPENAI_TRANSCRIPTION_BASE_URL=https://api.openai.com/v1
OPENAI_TRANSCRIPTION_MODEL=gpt-4o-transcribe-diarize

OPENAI_TEXT_API_KEY=...
OPENAI_TEXT_BASE_URL=https://api.openai.com/v1
OPENAI_TEXT_MODEL=chatgpt-5.5
```

`OPENAI_TRANSCRIPTION_MODEL=whisper-1` is also supported through the same transcription route.

## Local Data

The app is local-first. These files and folders are intentionally ignored by git:

- `.env`
- `prisma/dev.db`
- `storage/`
- `.next/`
- `node_modules/`
- local Playwright/output artifacts

Do not commit real API keys, private audio files, or local SQLite databases.

## Useful Commands

```bash
npm run dev
npm run build
npm run typecheck
npx prisma migrate dev
npx prisma studio
```
