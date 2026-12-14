import { describe, expect, it } from "vitest";
import { buildResponseRequest, DRAFT_MODEL } from "../../functions/src/responseRequest";

describe("Functions Responses API request", () => {
  it("uses the current low-cost model for structured utility calls", () => {
    expect(buildResponseRequest("Example vacancy", "Extract the role")).toEqual({
      model: "gpt-6-luna",
      instructions: "Extract the role",
      input: "Return the result as valid JSON matching the structure described in the instructions.\n\nExample vacancy",
      text: { format: { type: "json_object" } },
      reasoning: { effort: "low" }
    });
  });
  it("preserves the drafting and profile-import request contract", () => {
    const request = buildResponseRequest("Synthetic profile", "Write a draft", DRAFT_MODEL);
    expect(request.model).toBe("gpt-5.1");
    expect(request.text).toEqual({ format: { type: "json_object" } });
    expect(request).not.toHaveProperty("reasoning");
  });
});
