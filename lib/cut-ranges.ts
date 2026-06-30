import type { CutRange } from "@/lib/types";

const MIN_CUT_SECONDS = 0.05;

function asNumber(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

export function normalizeCutRanges(value: unknown, duration?: number | null): CutRange[] {
  if (!Array.isArray(value)) return [];

  const max = typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  const sorted = value
    .map((range, index): CutRange | null => {
      if (!range || typeof range !== "object") return null;
      const record = range as Record<string, unknown>;
      const rawStart = asNumber(record.start);
      const rawEnd = asNumber(record.end);
      if (rawStart === null || rawEnd === null) return null;
      const start = Math.max(0, Math.min(rawStart, rawEnd));
      const end = Math.min(max, Math.max(rawStart, rawEnd));
      if (end - start < MIN_CUT_SECONDS) return null;
      return {
        id: typeof record.id === "string" && record.id ? record.id : `cut_${index + 1}`,
        start,
        end
      };
    })
    .filter((range): range is CutRange => Boolean(range))
    .sort((a, b) => a.start - b.start);

  const merged: CutRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end + MIN_CUT_SECONDS) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push({ ...range, id: range.id || `cut_${merged.length + 1}` });
    }
  }

  return merged.map((range, index) => ({ ...range, id: range.id || `cut_${index + 1}` }));
}

export function remainingRangesAfterCuts(start: number, end: number, cutRanges: CutRange[], minDuration = MIN_CUT_SECONDS) {
  const safeStart = Math.max(0, Math.min(start, end));
  const safeEnd = Math.max(start, end);
  const result: Array<{ start: number; end: number }> = [];
  let cursor = safeStart;

  for (const cut of cutRanges) {
    const cutStart = Math.max(safeStart, cut.start);
    const cutEnd = Math.min(safeEnd, cut.end);
    if (cutEnd <= cursor || cutEnd <= safeStart || cutStart >= safeEnd) continue;
    if (cutStart - cursor >= minDuration) {
      result.push({ start: cursor, end: cutStart });
    }
    cursor = Math.max(cursor, cutEnd);
  }

  if (safeEnd - cursor >= minDuration) {
    result.push({ start: cursor, end: safeEnd });
  }

  return result;
}

export function remainingDurationAfterCuts(start: number, end: number, cutRanges: CutRange[]) {
  return remainingRangesAfterCuts(start, end, cutRanges).reduce((total, range) => total + Math.max(0, range.end - range.start), 0);
}
