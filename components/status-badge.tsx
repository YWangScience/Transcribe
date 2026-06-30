import { Badge } from "@/components/ui/badge";
import type { MeetingStatus } from "@/lib/types";

const statusTone: Record<MeetingStatus, string> = {
  uploaded: "border-border bg-background text-muted-foreground",
  processing: "border-border bg-muted text-foreground",
  transcribing: "border-border bg-muted text-foreground",
  completed: "border-border bg-background text-foreground",
  failed: "border-destructive/40 bg-background text-destructive"
};

export function StatusBadge({ status }: { status: MeetingStatus }) {
  return (
    <Badge variant="outline" className={statusTone[status] || statusTone.uploaded}>
      {status}
    </Badge>
  );
}
