const INTERNAL_EVIDENCE_ANNOTATION =
  /\s*\[\s*profileItemIds?\s*:\s*[^\]]+\]/gi;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PARENTHESIZED_EVIDENCE_ANNOTATION = new RegExp(
  `\\s*\\(\\s*(?:referenced\\s+in\\s+(?:my\\s+)?profile\\s+summary\\s+)?IDs?\\s*:\\s*${UUID}(?:\\s*(?:,|;)?\\s*(?:and\\s+)?${UUID})*\\s*\\)`,
  "gi"
);

/** Remove internal evidence metadata before text reaches an employer-facing document. */
export function cleanDocumentText(value: string) {
  return value
    .replace(INTERNAL_EVIDENCE_ANNOTATION, "")
    .replace(PARENTHESIZED_EVIDENCE_ANNOTATION, "")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ");
}

/** The PDF already renders section.title, so discard a repeated first content line. */
export function cleanSectionContent(title: string, content: string) {
  const cleaned = cleanDocumentText(content);
  const lines = cleaned.split("\n");
  const normalizedTitle = title.trim().replace(/^#+\s*/, "").toLocaleLowerCase();
  const normalizedFirstLine = (lines[0] ?? "").trim().replace(/^#+\s*/, "").toLocaleLowerCase();
  if (normalizedFirstLine === normalizedTitle) lines.shift();
  return lines.join("\n").replace(/^\s*\n/, "");
}
