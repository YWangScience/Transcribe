import { NextResponse } from "next/server";
import { generateActionItems, generateCustomOutput, generateMeetingMinutes, generateMeetingSummary } from "@/lib/ai-generation";
import { prisma } from "@/lib/db";
import { getMeetingPayload, toMeetingPayload } from "@/lib/meeting-store";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const { type, prompt } = await request.json();
    const meeting = await getMeetingPayload(id);
    if (!meeting) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });
    if (!meeting.segments.length) return NextResponse.json({ error: "Create documents after transcription completes." }, { status: 400 });

    if (type === "summary") {
      const summary = await generateMeetingSummary(meeting);
      const updated = await prisma.meeting.update({ where: { id }, data: { summary } });
      return NextResponse.json(toMeetingPayload(updated));
    }

    if (type === "minutes") {
      const minutes = await generateMeetingMinutes(meeting);
      const updated = await prisma.meeting.update({ where: { id }, data: { minutes } });
      return NextResponse.json(toMeetingPayload(updated));
    }

    if (type === "actionItems") {
      const actionItems = await generateActionItems(meeting);
      const updated = await prisma.meeting.update({
        where: { id },
        data: { actionItemsJson: JSON.stringify(actionItems) }
      });
      return NextResponse.json(toMeetingPayload(updated));
    }

    if (type === "custom") {
      const customPrompt = typeof prompt === "string" && prompt.trim() ? prompt.trim() : meeting.customPrompt || "";
      const customOutput = await generateCustomOutput(meeting, customPrompt);
      const updated = await prisma.meeting.update({
        where: { id },
        data: { customPrompt, customOutput }
      });
      return NextResponse.json(toMeetingPayload(updated));
    }

    return NextResponse.json({ error: "Unknown document type." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Document draft failed." },
      { status: 500 }
    );
  }
}
