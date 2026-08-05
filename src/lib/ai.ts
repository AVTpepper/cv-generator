import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

export async function callAi<T>(name: "generateDocument" | "extractJob" | "analyzeJob" | "learnFromEdits" | "importProfile" | "suggestProfessionalTitles" | "deleteAccount", payload: unknown): Promise<T> {
  if (!functions) throw new Error("Firebase is not configured. Follow the README setup checklist.");
  const timeout = name === "generateDocument" ? 300_000
    : name === "learnFromEdits" || name === "importProfile" ? 240_000
      : name === "extractJob" ? 180_000
      : 70_000;
  const callable = httpsCallable(functions, name, { timeout });
  const response = await callable(payload);
  return response.data as T;
}
