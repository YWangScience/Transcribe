import { notFound } from "next/navigation";
import { TranscriptEditor } from "@/components/transcript-editor";
import { getMeetingPayload } from "@/lib/meeting-store";

export const dynamic = "force-dynamic";

export default async function TranscriptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const meeting = await getMeetingPayload(id);
  if (!meeting) notFound();
  return <TranscriptEditor initialMeeting={meeting} />;
}
