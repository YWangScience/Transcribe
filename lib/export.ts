import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType
} from "docx";
import fs from "node:fs";
import PDFDocument from "pdfkit";
import type { ActionItem, MeetingPayload, TranscriptSegment } from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { cleanMeetingMinutes } from "@/lib/minutes-cleanup";

const PDF_FONT_CANDIDATES = [
  process.env.PDF_FONT_PATH,
  "/Library/Fonts/Arial Unicode.ttf",
  "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
  "/System/Library/Fonts/STHeiti Medium.ttc",
  "/System/Library/Fonts/Hiragino Sans GB.ttc",
  "/System/Library/Fonts/Supplemental/Songti.ttc"
].filter(Boolean) as string[];

function speakerDisplay(meeting: MeetingPayload, speaker: string) {
  const mapped = meeting.speakerMapping[speaker];
  return mapped || speaker;
}

function applySpeakerMappingToText(meeting: MeetingPayload, text?: string | null) {
  if (!text) return "";
  return Object.entries(meeting.speakerMapping)
    .filter(([, name]) => name.trim())
    .sort(([a], [b]) => b.length - a.length)
    .reduce((current, [speaker, name]) => {
      const escapedSpeaker = speaker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return current.replace(new RegExp(`\\b${escapedSpeaker}\\b`, "g"), name);
    }, text);
}

function actionItemsMarkdown(meeting: MeetingPayload) {
  const actionItems = meeting.actionItems;
  if (!actionItems.length) return "No action items generated yet.";
  const rows = actionItems.map((item) => {
    const evidence = item.evidenceSegmentIds.length ? item.evidenceSegmentIds.join(", ") : "";
    const owner = item.owner ? applySpeakerMappingToText(meeting, item.owner) : "";
    return `| ${applySpeakerMappingToText(meeting, item.task)} | ${owner} | ${item.deadline || ""} | ${evidence} |`;
  });
  return ["| Task | Owner | Deadline | Evidence |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

function transcriptionRangeLabel(meeting: MeetingPayload) {
  const end = meeting.transcriptionEnd || meeting.duration;
  if (!end) return "Full audio";
  const isFullRange = meeting.transcriptionStart <= 0.05 && (!meeting.duration || end >= meeting.duration - 0.05);
  return isFullRange ? "Full audio" : `${formatDuration(meeting.transcriptionStart)} - ${formatDuration(end)}`;
}

function cutRangesLabel(meeting: MeetingPayload) {
  if (!meeting.cutRanges.length) return "None";
  return meeting.cutRanges.map((cut) => `${formatDuration(cut.start)} - ${formatDuration(cut.end)}`).join(", ");
}

function mergedTranscriptSegments(segments: TranscriptSegment[]) {
  const merged: TranscriptSegment[] = [];

  for (const segment of segments) {
    const last = merged[merged.length - 1];
    if (last && last.speaker === segment.speaker) {
      last.end = Math.max(last.end, segment.end);
      last.text = [last.text.trim(), segment.text.trim()].filter(Boolean).join(" ");
    } else {
      merged.push({ ...segment });
    }
  }

  return merged;
}

function pdfFontPath() {
  return PDF_FONT_CANDIDATES.find((candidate) => fs.existsSync(candidate));
}

function pdfBuffer(document: PDFKit.PDFDocument) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    document.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
    document.end();
  });
}

function ensurePdfSpace(document: PDFKit.PDFDocument, height = 48) {
  const bottom = document.page.height - document.page.margins.bottom;
  if (document.y + height > bottom) {
    document.addPage();
  }
}

function addPdfSection(document: PDFKit.PDFDocument, title: string, fontName: string) {
  ensurePdfSpace(document, 64);
  document.moveDown(0.8);
  document.font(fontName).fontSize(15).fillColor("#111827").text(title);
  document.moveDown(0.4);
}

function addPdfParagraph(document: PDFKit.PDFDocument, text: string, fontName: string, options: PDFKit.Mixins.TextOptions = {}) {
  const value = text.trim();
  if (!value) return;
  ensurePdfSpace(document, 42);
  document.font(fontName).fontSize(10.5).fillColor("#111827").text(value, {
    width: document.page.width - document.page.margins.left - document.page.margins.right,
    lineGap: 3,
    ...options
  });
  document.moveDown(0.4);
}

function addPdfGeneratedText(document: PDFKit.PDFDocument, text: string, fontName: string) {
  const lines = text.split("\n");
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      document.moveDown(0.25);
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      ensurePdfSpace(document, 42);
      document.font(fontName).fontSize(heading[1].length === 1 ? 14 : 12).fillColor("#111827").text(heading[2], {
        width: document.page.width - document.page.margins.left - document.page.margins.right
      });
      document.moveDown(0.25);
      continue;
    }

    addPdfParagraph(document, line.replace(/\*\*/g, ""), fontName);
  }
}

export function buildMarkdownExport(meeting: MeetingPayload) {
  const mappingRows = Object.entries(meeting.speakerMapping).length
    ? Object.entries(meeting.speakerMapping)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([speaker, name]) => `| ${speaker} | ${name || speaker} |`)
        .join("\n")
    : "| Speaker 1 | Speaker 1 |";

  const transcript = mergedTranscriptSegments(meeting.segments)
    .map(
      (segment) =>
        `- [${formatDuration(segment.start)} - ${formatDuration(segment.end)}] **${speakerDisplay(meeting, segment.speaker)}**: ${segment.text}`
    )
    .join("\n");

  return `# ${meeting.title || meeting.originalFileName}

Transcription range: ${transcriptionRangeLabel(meeting)}
Cuts: ${cutRangesLabel(meeting)}

## Speaker Mapping

| Original Speaker | Display Name |
| --- | --- |
${mappingRows}

## Full Transcript

${transcript || "No transcript segments yet."}

## Meeting Summary

${applySpeakerMappingToText(meeting, meeting.summary) || "No summary generated yet."}

## Meeting Minutes

${cleanMeetingMinutes(applySpeakerMappingToText(meeting, meeting.minutes)) || "No meeting minutes generated yet."}

## Action Items

${actionItemsMarkdown(meeting)}

## Custom Output

${applySpeakerMappingToText(meeting, meeting.customOutput) || "No custom output generated yet."}
`;
}

export function buildTxtExport(meeting: MeetingPayload) {
  return buildMarkdownExport(meeting)
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*/g, "")
    .replace(/\| --- .*$/gm, "")
    .replace(/\|/g, " ");
}

function paragraph(text: string, heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]) {
  return new Paragraph({
    text,
    heading,
    spacing: { after: 160 }
  });
}

export async function buildDocxExport(meeting: MeetingPayload) {
  const children: (Paragraph | Table)[] = [
    paragraph(meeting.title || meeting.originalFileName, HeadingLevel.TITLE),
    paragraph(`Transcription range: ${transcriptionRangeLabel(meeting)}`),
    paragraph(`Cuts: ${cutRangesLabel(meeting)}`),
    paragraph("Speaker Mapping", HeadingLevel.HEADING_1),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [new TableCell({ children: [paragraph("Original Speaker")] }), new TableCell({ children: [paragraph("Display Name")] })]
        }),
        ...Object.entries(meeting.speakerMapping).map(
          ([speaker, name]) =>
            new TableRow({
              children: [new TableCell({ children: [paragraph(speaker)] }), new TableCell({ children: [paragraph(name || speaker)] })]
            })
        )
      ]
    }),
    paragraph("Full Transcript", HeadingLevel.HEADING_1),
    ...mergedTranscriptSegments(meeting.segments).map(
      (segment) =>
        new Paragraph({
          children: [
            new TextRun({ text: `[${formatDuration(segment.start)} - ${formatDuration(segment.end)}] `, bold: true }),
            new TextRun({ text: `${speakerDisplay(meeting, segment.speaker)}: `, bold: true }),
            new TextRun(segment.text)
          ],
          spacing: { after: 120 }
        })
    ),
    paragraph("Meeting Summary", HeadingLevel.HEADING_1),
    ...String(applySpeakerMappingToText(meeting, meeting.summary) || "No summary generated yet.")
      .split("\n")
      .filter(Boolean)
      .map((line) => paragraph(line)),
    paragraph("Meeting Minutes", HeadingLevel.HEADING_1),
    ...String(cleanMeetingMinutes(applySpeakerMappingToText(meeting, meeting.minutes)) || "No meeting minutes generated yet.")
      .split("\n")
      .filter(Boolean)
      .map((line) => paragraph(line)),
    paragraph("Action Items", HeadingLevel.HEADING_1),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: ["Task", "Owner", "Deadline", "Evidence"].map((header) => new TableCell({ children: [paragraph(header)] }))
        }),
        ...meeting.actionItems.map(
          (item) =>
            new TableRow({
              children: [
                new TableCell({ children: [paragraph(applySpeakerMappingToText(meeting, item.task))] }),
                new TableCell({ children: [paragraph(item.owner ? applySpeakerMappingToText(meeting, item.owner) : "")] }),
                new TableCell({ children: [paragraph(item.deadline || "")] }),
                new TableCell({ children: [paragraph(item.evidenceSegmentIds.join(", "))] })
              ]
            })
        )
      ]
    }),
    paragraph("Custom Output", HeadingLevel.HEADING_1),
    ...String(applySpeakerMappingToText(meeting, meeting.customOutput) || "No custom output generated yet.")
      .split("\n")
      .filter(Boolean)
      .map((line) => paragraph(line))
  ];

  const document = new Document({
    sections: [{ children }]
  });

  return Packer.toBuffer(document);
}

export async function buildPdfExport(meeting: MeetingPayload) {
  const document = new PDFDocument({
    size: "A4",
    margin: 54,
    bufferPages: false,
    info: {
      Title: meeting.title || meeting.originalFileName,
      Subject: "Meeting transcript export",
      Creator: "Transcribe"
    }
  });

  const fontPath = pdfFontPath();
  const fontName = fontPath ? "AppFont" : "Helvetica";
  if (fontPath) {
    document.registerFont(fontName, fontPath);
  }

  const pageWidth = document.page.width - document.page.margins.left - document.page.margins.right;
  document.font(fontName).fontSize(19).fillColor("#111827").text(meeting.title || meeting.originalFileName, {
    width: pageWidth,
    lineGap: 2
  });
  document.moveDown(0.35);
  document.font(fontName).fontSize(9).fillColor("#6b7280").text(`Transcription range: ${transcriptionRangeLabel(meeting)}`);
  document.moveDown(0.15);
  document.font(fontName).fontSize(9).fillColor("#6b7280").text(`Cuts: ${cutRangesLabel(meeting)}`);
  document.moveDown(0.8);

  addPdfSection(document, "Speaker Mapping", fontName);
  const mappingEntries = Object.entries(meeting.speakerMapping).sort(([a], [b]) => a.localeCompare(b));
  if (mappingEntries.length) {
    for (const [speaker, name] of mappingEntries) {
      addPdfParagraph(document, `${speaker} -> ${name || speaker}`, fontName);
    }
  } else {
    addPdfParagraph(document, "Speaker 1 -> Speaker 1", fontName);
  }

  addPdfSection(document, "Full Transcript", fontName);
  const transcriptSegments = mergedTranscriptSegments(meeting.segments);
  if (transcriptSegments.length) {
    for (const segment of transcriptSegments) {
      ensurePdfSpace(document, 72);
      document
        .font(fontName)
        .fontSize(9)
        .fillColor("#6b7280")
        .text(`[${formatDuration(segment.start)} - ${formatDuration(segment.end)}] ${speakerDisplay(meeting, segment.speaker)}`, {
          width: pageWidth
        });
      document.moveDown(0.2);
      document.font(fontName).fontSize(10.5).fillColor("#111827").text(segment.text, {
        width: pageWidth,
        lineGap: 3
      });
      document.moveDown(0.7);
    }
  } else {
    addPdfParagraph(document, "No transcript segments yet.", fontName);
  }

  addPdfSection(document, "Meeting Summary", fontName);
  addPdfGeneratedText(document, applySpeakerMappingToText(meeting, meeting.summary) || "No summary generated yet.", fontName);

  addPdfSection(document, "Meeting Minutes", fontName);
  addPdfGeneratedText(
    document,
    cleanMeetingMinutes(applySpeakerMappingToText(meeting, meeting.minutes)) || "No meeting minutes generated yet.",
    fontName
  );

  addPdfSection(document, "Action Items", fontName);
  if (meeting.actionItems.length) {
    for (const [index, item] of meeting.actionItems.entries()) {
      const owner = item.owner ? applySpeakerMappingToText(meeting, item.owner) : "";
      const evidence = item.evidenceSegmentIds.length ? item.evidenceSegmentIds.join(", ") : "";
      addPdfParagraph(document, `${index + 1}. ${applySpeakerMappingToText(meeting, item.task)}`, fontName);
      if (owner) addPdfParagraph(document, `Owner: ${owner}`, fontName);
      if (item.deadline) addPdfParagraph(document, `Deadline: ${item.deadline}`, fontName);
      if (evidence) addPdfParagraph(document, `Evidence: ${evidence}`, fontName);
      document.moveDown(0.25);
    }
  } else {
    addPdfParagraph(document, "No action items generated yet.", fontName);
  }

  addPdfSection(document, "Custom Output", fontName);
  addPdfGeneratedText(document, applySpeakerMappingToText(meeting, meeting.customOutput) || "No custom output generated yet.", fontName);

  return pdfBuffer(document);
}

export function exportFileName(meeting: MeetingPayload, extension: string) {
  const base = (meeting.title || meeting.originalFileName || "meeting")
    .replace(/\.[^.]+$/, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return `${base || "meeting"}.${extension}`;
}
