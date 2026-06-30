import { UploadPanel } from "@/components/upload-panel";
import { RecentMeetings } from "@/components/recent-meetings";
import { prisma } from "@/lib/db";
import { toMeetingPayload } from "@/lib/meeting-store";

export const dynamic = "force-dynamic";

async function getRecentMeetings() {
  const meetings = await prisma.meeting.findMany({
    orderBy: { updatedAt: "desc" },
    take: 6
  });

  return meetings.map(toMeetingPayload);
}

export default async function Home() {
  const recentMeetings = await getRecentMeetings();

  return (
    <main className="container py-6">
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h1 className="text-[28px] font-semibold leading-none">Transcribe</h1>
          <div className="mt-1 text-sm text-muted-foreground">Audio in. Transcript out.</div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_304px]">
        <UploadPanel />
        <RecentMeetings meetings={recentMeetings} />
      </div>
    </main>
  );
}
