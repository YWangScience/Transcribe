function removeEvidenceColumnFromTables(text: string) {
  const lines = text.split("\n");
  let strippingEvidenceColumn = false;

  return lines
    .map((line) => {
      const trimmed = line.trim();
      const isTableRow = trimmed.startsWith("|") && trimmed.endsWith("|");

      if (!isTableRow) {
        strippingEvidenceColumn = false;
        return line;
      }

      const cells = trimmed
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());

      if (cells.some((cell) => /^evidence$/i.test(cell))) {
        strippingEvidenceColumn = true;
      }

      if (!strippingEvidenceColumn || cells.length < 4) {
        return line;
      }

      const indentation = line.match(/^\s*/)?.[0] || "";
      return `${indentation}| ${cells.slice(0, -1).join(" | ")} |`;
    })
    .join("\n");
}

export function cleanMeetingMinutes(text?: string | null) {
  if (!text) return "";

  const withoutEvidenceLines = text
    .split("\n")
    .filter((line) => !/^\s*(?:[-*]\s*)?(?:\*\*)?Evidence(?:\*\*)?\s*:/i.test(line))
    .join("\n");

  return removeEvidenceColumnFromTables(withoutEvidenceLines)
    .replace(/\s*\[(?:seg(?:ment)?[\s_-]?[A-Za-z0-9-]+)\]/gi, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
