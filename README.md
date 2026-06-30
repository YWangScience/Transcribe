# Meeting Transcribe

A local-first meeting audio transcription and minutes app built with Next.js, TypeScript, Tailwind CSS, shadcn/ui-style components, Prisma, SQLite, ffmpeg, and the OpenAI API.

## Run

```bash
npm install
cp .env.example .env
npx prisma migrate dev
npm run dev
```

Open http://localhost:3000.

## Environment

```env
OPENAI_API_KEY=
DATABASE_URL="file:./dev.db"
```

Optional:

```env
# Shared provider override. Used by both task types unless task-specific values are set.
OPENAI_BASE_URL=

# Transcription provider
OPENAI_TRANSCRIPTION_API_KEY=
OPENAI_TRANSCRIPTION_BASE_URL=
OPENAI_TRANSCRIPTION_MODEL=gpt-4o-transcribe

# Summary/minutes/action-items provider
OPENAI_TEXT_API_KEY=
OPENAI_TEXT_BASE_URL=
OPENAI_TEXT_MODEL=gpt-5.5
```

`OPENAI_TEXT_MODEL=gpt-4.1` is also supported if you prefer the model named in the original spec. `OPENAI_TRANSCRIPTION_MODEL=whisper-1` is supported through the same OpenAI audio transcription route.

You can use different APIs for transcription and generated outputs:

```env
OPENAI_TRANSCRIPTION_API_KEY=...
OPENAI_TRANSCRIPTION_BASE_URL=https://api.openai.com/v1
OPENAI_TRANSCRIPTION_MODEL=gpt-4o-transcribe

OPENAI_TEXT_API_KEY=...
OPENAI_TEXT_BASE_URL=https://api.openai.com/v1
OPENAI_TEXT_MODEL=gpt-5.5
```

The settings button in the app header can save custom API keys, base URLs, and models for transcription and generated outputs. Saved in-app settings have the highest priority, then task-specific environment variables, then shared environment variables.

## Notes

- OpenAI API calls only happen in Next.js API routes and server helpers.
- Audio larger than the configured API file limit is split with ffmpeg before transcription.
- The transcript is stored as editable structured segments, not only plain text.
- Speaker mapping keeps original speaker IDs and applies display names in the UI and exports.
- Exports are available as TXT, Markdown, DOCX, and PDF.
