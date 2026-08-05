import { describe, expect, it } from "vitest";
import { cleanDocumentText, cleanSectionContent } from "../lib/documentText";

describe("cleanDocumentText", () => {
  it("removes internal profile evidence annotations", () => {
    expect(cleanDocumentText(
      "Teaching [profileItemId: abc-123] and APIs [profileItemIds: def-456; ghi-789], together."
    )).toBe("Teaching and APIs, together.");
  });

  it("preserves ordinary square-bracketed text", () => {
    expect(cleanDocumentText("Experience with [React] and TypeScript"))
      .toBe("Experience with [React] and TypeScript");
  });

  it("removes parenthesized ID variants emitted by the model", () => {
    expect(cleanDocumentText(
      "Wishlist Tracker (ID: 1854366a-b729-4841-9c08-4f50d263805d) was followed by mentoring (referenced in profile summary IDs: 7a2cbad2-624f-4137-9a4e-77fa4f58701b, 937dc455-5314-44b6-bf0d-77d99e95331c, and f80e824f-2164-4300-986c-9f3d37c03bf7)."
    )).toBe("Wishlist Tracker was followed by mentoring.");
  });
});

describe("cleanSectionContent", () => {
  it("removes a duplicated section title from the first line", () => {
    expect(cleanSectionContent("Experience", "Experience\nTeacher | School | 2020 - 2024"))
      .toBe("Teacher | School | 2020 - 2024");
  });
});
