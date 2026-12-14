export const UTILITY_MODEL = "gpt-6-luna";
export const DRAFT_MODEL = "gpt-5.1";

export function buildResponseRequest(prompt: string, instructions: string, model = UTILITY_MODEL) {
  return {
    model,
    instructions,
    input: `Return the result as valid JSON matching the structure described in the instructions.\n\n${prompt}`,
    text: { format: { type: "json_object" as const } },
    ...(model === UTILITY_MODEL ? { reasoning: { effort: "low" as const } } : {})
  };
}
