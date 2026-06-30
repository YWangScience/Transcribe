import type { ActionItem, MeetingPayload } from "@/lib/types";
import { getTextClient, getTextModel } from "@/lib/openai";
import { cleanMeetingMinutes } from "@/lib/minutes-cleanup";

export type GenerationKind = "summary" | "minutes" | "actionItems" | "custom";

function transcriptForPrompt(meeting: MeetingPayload) {
  const mapping = meeting.speakerMapping || {};
  return meeting.segments
    .map((segment) => {
      const speakerName = mapping[segment.speaker] || segment.speaker;
      return `[${segment.id}] [${segment.start.toFixed(1)}-${segment.end.toFixed(1)}] ${speakerName} (${segment.speaker}): ${segment.text}`;
    })
    .join("\n");
}

function extractOutputText(response: unknown) {
  if (response && typeof response === "object" && "output_text" in response) {
    const value = (response as { output_text?: unknown }).output_text;
    if (typeof value === "string") return value;
  }

  const output = response && typeof response === "object" ? (response as { output?: unknown }).output : null;
  if (!Array.isArray(output)) return "";

  return output
    .flatMap((item) => (item && typeof item === "object" ? (item as { content?: unknown }).content : null))
    .filter(Array.isArray)
    .flat()
    .map((content) => {
      if (content && typeof content === "object" && "text" in content) {
        const text = (content as { text?: unknown }).text;
        return typeof text === "string" ? text : "";
      }
      return "";
    })
    .join("");
}

async function generateText(system: string, user: string) {
  const client = await getTextClient();
  const model = await getTextModel();
  const response = await client.responses.create({
    model,
    input: [
      { role: "system", content: system },
      { role: "user", content: user }
    ]
  } as any);

  const text = extractOutputText(response).trim();
  if (!text) throw new Error("The text service returned an empty response.");
  return text;
}

export async function generateMeetingSummary(meeting: MeetingPayload) {
  return generateText(
    "You are an experienced executive assistant and scientific project coordinator.",
    `Your task is to produce a clear, concise, and accurate Meeting Summary from the meeting transcript, recording, or notes.

The summary should provide readers with a quick understanding of what was discussed, what was decided, and what needs to happen next.

Use the following structure:

# Meeting Summary

## Overview
Write a brief paragraph (3 to 6 sentences) summarizing the purpose of the meeting and the overall outcome.

## Key Discussion Points
Organize the discussion into logical topics rather than following the exact order of the conversation. For each topic:
- Summarize the main ideas.
- Include important technical details when relevant.
- Remove repetitions, side conversations, and informal remarks.
- Preserve numerical values, scientific terminology, project names, software names, and other technical details exactly as stated.

## Key Decisions
List the decisions that were made during the meeting. Only include decisions that were explicitly agreed upon.

## Action Items
Present agreed tasks in a table with the following columns:

| Action | Owner | Deadline | Notes |

If the owner or deadline is not mentioned, write "Not specified".

## Open Questions and Risks
Summarize unresolved issues, technical challenges, dependencies, assumptions, risks, or items requiring further discussion.

## Next Steps
Provide a short summary of the immediate next steps agreed upon during the meeting.

Follow these requirements throughout:
- Write in professional business English.
- Be concise while preserving important information.
- Organize information by topic rather than by speaker.
- Do not produce a transcript or quote long sections of dialogue.
- Do not invent information or infer decisions that were not explicitly stated.
- If information is uncertain, state "Not specified" or "Unclear from the discussion."
- Correct obvious spoken-language grammar while preserving the intended meaning.
- Ensure the summary can be understood by someone who did not attend the meeting.
- Keep the final summary well structured and easy to scan.

Transcript:
${transcriptForPrompt(meeting)}`
  );
}

export async function generateCustomOutput(meeting: MeetingPayload, prompt: string) {
  const instruction = prompt.trim();
  if (!instruction) {
    throw new Error("Write a custom request first.");
  }

  return generateText(
    "You follow the user's custom meeting-analysis instruction. Use only the edited transcript segments as evidence. Return clean Markdown.",
    `Custom instruction:
${instruction}

Transcript:
${transcriptForPrompt(meeting)}`
  );
}

export async function generateMeetingMinutes(meeting: MeetingPayload) {
  const minutes = await generateText(
    "You are an experienced executive assistant and scientific project coordinator.",
    `Your task is to convert the meeting transcript or notes into professional Meeting Minutes.

Follow these requirements carefully:

1. Produce concise, objective, and factual meeting minutes.
2. Do not write the conversation verbatim. Summarize the discussion by topic.
3. Organize the document using the following structure:

# Meeting Minutes

## Meeting Information
- Meeting Title:
- Date:
- Time:
- Location:
- Chair:
- Minute Taker:
- Attendees:
- Absentees:

## Agenda

List the agenda items discussed during the meeting.

## Discussion Summary

For each agenda item:
- Summarize the key discussion points.
- Include important technical details when relevant.
- Remove repetitions and off-topic conversations.
- Preserve the logic of the discussion.

## Decisions

List all decisions made during the meeting.

Each decision should be clear and actionable.

## Action Items

Present action items in a table with the following columns:

| Action | Responsible | Due Date | Status |

If the responsible person or due date is not mentioned, write "Not specified".

## Risks / Issues

Summarize any identified risks, blockers, unresolved questions, or dependencies.

## Next Meeting

Include the date, time, location, or planned agenda if mentioned. Otherwise write "Not specified".

Additional requirements:

- Use professional business English.
- Write in a neutral and objective tone.
- Do not invent information that is not supported by the transcript.
- If information is uncertain, indicate it as "Not specified" or "Unclear from the discussion".
- Keep technical terminology unchanged.
- Preserve names, project titles, software names, and numerical values exactly as stated.
- Correct obvious grammar mistakes in spoken language while preserving the original meaning.
- Organize long discussions into concise paragraphs.
- Avoid unnecessary details such as greetings, small talk, or repeated statements.
- Ensure that every decision corresponds to the relevant discussion and that every agreed task appears in the Action Items table.
- The final document should be suitable for distribution to all meeting participants.

Do not include segment IDs, evidence labels, citations, bracketed references, or an Evidence column in the meeting minutes.

Transcript:
${transcriptForPrompt(meeting)}`
  );

  return cleanMeetingMinutes(minutes);
}

function normalizeActionItems(value: unknown): ActionItem[] {
  const items = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { items?: unknown }).items)
      ? (value as { items: unknown[] }).items
      : [];

  return items
    .map((item): ActionItem | null => {
      if (!item || typeof item !== "object") return null;
      const record = item as Record<string, unknown>;
      const task = typeof record.task === "string" ? record.task.trim() : "";
      if (!task) return null;
      return {
        id: typeof record.id === "string" && record.id ? record.id : crypto.randomUUID(),
        task,
        owner: typeof record.owner === "string" && record.owner ? record.owner : undefined,
        deadline: typeof record.deadline === "string" && record.deadline ? record.deadline : undefined,
        evidenceSegmentIds: Array.isArray(record.evidenceSegmentIds)
          ? record.evidenceSegmentIds.filter((id): id is string => typeof id === "string")
          : []
      };
    })
    .filter((item): item is ActionItem => Boolean(item));
}

export async function generateActionItems(meeting: MeetingPayload) {
  const client = await getTextClient();
  const model = await getTextModel();
  const response = await client.responses.create({
    model,
    input: [
      {
        role: "system",
        content:
          "Extract only concrete action items from meeting transcript segments. Return JSON only. Do not invent owners or deadlines."
      },
      {
        role: "user",
        content: `Return JSON with the shape {"items":[{"id":"string","task":"string","owner":"string","deadline":"string","evidenceSegmentIds":["segment-id"]}]}.

Transcript:
${transcriptForPrompt(meeting)}`
      }
    ],
    text: {
      format: {
        type: "json_schema",
        name: "meeting_action_items",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["items"],
          properties: {
            items: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["id", "task", "owner", "deadline", "evidenceSegmentIds"],
                properties: {
                  id: { type: "string" },
                  task: { type: "string" },
                  owner: { type: "string" },
                  deadline: { type: "string" },
                  evidenceSegmentIds: {
                    type: "array",
                    items: { type: "string" }
                  }
                }
              }
            }
          }
        }
      }
    }
  } as any);

  const text = extractOutputText(response);
  if (!text) return [];
  return normalizeActionItems(JSON.parse(text));
}
