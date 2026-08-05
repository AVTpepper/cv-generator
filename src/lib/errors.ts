type ErrorLike = { code?: string; message?: string };

export function friendlyError(reason: unknown, fallback: string) {
  console.error(reason);
  const error = reason && typeof reason === "object" ? reason as ErrorLike : {};
  const code = (error.code ?? "").toLowerCase();
  const message = (error.message ?? "").toLowerCase();

  if (code.includes("permission-denied")) return "You do not have permission to perform this action. If this is an AI feature, ask the account owner to enable AI access.";
  if (code.includes("unauthenticated") || code.includes("auth/user-token-expired")) return "Your session has expired. Sign in again and retry.";
  if (code.includes("network") || message.includes("network") || message.includes("failed to fetch")) return "The service could not be reached. Check your connection and try again.";
  if (code.includes("resource-exhausted") || message.includes("quota")) return "The service is temporarily at capacity. Wait a moment and try again.";
  if (code.includes("storage/unauthorized")) return "You do not have permission to access this file.";
  if (code.includes("storage/quota-exceeded")) return "File storage is currently full. Delete an older source file or try again later.";
  if (code.includes("storage/invalid-format") || code.includes("storage/invalid-argument")) return "This file format is not supported. Choose a PDF or text file.";
  if (message.includes("maximum of four")) return "This career track already has four saved source CVs. Delete one before importing another.";
  if (message.includes("unsupported field value") || message.includes("setdoc()")) return "The information could not be saved because one of its fields was invalid. Review the entry and try again.";
  if (code.includes("invalid-argument")) return "Some submitted information is invalid or incomplete. Review the form and try again.";
  if (code.includes("internal")) return "The AI service could not complete this request. Please try again.";
  return fallback;
}
