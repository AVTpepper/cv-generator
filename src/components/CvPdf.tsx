import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { DocumentDraft, TextStyle } from "../types";
import { cleanDocumentText, cleanSectionContent } from "../lib/documentText";

function createStyles(template: string) {
  const compact = template === "Compact Technical";
  const modern = template === "Modern Professional";
  return StyleSheet.create({
  page: { padding: compact ? 32 : 44, fontFamily: "Helvetica", fontSize: compact ? 9 : 10, color: "#111", lineHeight: compact ? 1.3 : 1.45 },
  name: { fontSize: modern ? 25 : compact ? 19 : 22, fontFamily: "Helvetica-Bold", marginBottom: 10 },
  subtitle: { fontSize: 10, color: "#444", marginBottom: 22 },
  contact: { fontSize: 8.5, color: "#444", marginTop: -14, marginBottom: 22 },
  section: { marginBottom: compact ? 10 : 16 },
  heading: { fontSize: 10, fontFamily: "Helvetica-Bold", textTransform: "uppercase", letterSpacing: modern ? 0.4 : 1.2, borderBottomWidth: modern ? 2 : 1, paddingBottom: 4, marginBottom: 7 },
  body: { whiteSpace: "pre-wrap" },
  entryHeader: { fontFamily: "Helvetica-Bold", marginTop: 3, marginBottom: 2 },
  subheading: { fontFamily: "Helvetica-Bold", fontSize: 10, marginTop: 4, marginBottom: 2 },
  bold: { fontFamily: "Helvetica-Bold" }
  });
}
function normalizePunctuation(value: string) {
  return cleanDocumentText(value.replace(/[–—]/g, "-"));
}
function InlineText({ value, styles }: { value: string; styles: ReturnType<typeof createStyles> }) {
  return <>{normalizePunctuation(value).split(/(\*\*.*?\*\*)/g).filter(Boolean).map((part, index) =>
    part.startsWith("**") && part.endsWith("**")
      ? <Text key={index} style={styles.bold}>{part.slice(2, -2)}</Text>
      : <Text key={index}>{part}</Text>
  )}</>;
}
function SectionBody({ content, structured, styles, textStyle }: { content: string; structured: boolean; styles: ReturnType<typeof createStyles>; textStyle?: TextStyle }) {
  const customStyle = {
    fontFamily: textStyle?.fontFamily ?? "Helvetica",
    fontSize: textStyle?.fontSize,
    textAlign: textStyle?.textAlign ?? "left"
  } as const;
  return <View>{normalizePunctuation(content).split("\n").map((line, index) => {
    const trimmed = line.trim();
    const isHeading = trimmed.startsWith("## ");
    const isBullet = trimmed.startsWith("- ");
    const isEntryHeader = structured && trimmed.includes("|") && trimmed.split("|").length >= 2;
    const value = isHeading ? trimmed.slice(3) : isBullet ? `- ${trimmed.slice(2)}` : line || " ";
    return <Text key={`${index}-${trimmed}`} style={[isHeading ? styles.subheading : isEntryHeader ? styles.entryHeader : styles.body, customStyle]}>
      <InlineText value={value} styles={styles} />
    </Text>;
  })}</View>;
}
export function CvPdf({ draft, candidateName, template }: { draft: DocumentDraft; candidateName: string; template: string }) {
  const styles = createStyles(template);
  return <Document title={draft.title}><Page size="A4" style={styles.page}>
    <Text style={styles.name}>{normalizePunctuation((draft.candidateName || candidateName).toUpperCase())}</Text><Text style={styles.subtitle}>{normalizePunctuation(draft.title)}</Text>
    {draft.contactLine && <Text style={styles.contact}>{normalizePunctuation(draft.contactLine)}</Text>}
    {draft.sections.map((section) => <View style={styles.section} key={section.id}>
      <Text style={styles.heading}>{normalizePunctuation(section.title)}</Text><SectionBody content={cleanSectionContent(section.title, section.content)} structured={/experience|education|certification/i.test(`${section.id} ${section.title}`)} styles={styles} textStyle={section.style} />
    </View>)}
  </Page></Document>;
}
