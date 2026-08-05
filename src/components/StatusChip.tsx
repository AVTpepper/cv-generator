import { Chip } from "@mui/material";
import type { ApplicationStatus } from "../types";

const colors: Record<ApplicationStatus, "default" | "primary" | "secondary" | "success" | "error" | "warning" | "info"> = {
  "Job added": "default", "Generating documents": "secondary", "Documents generated": "info", Applied: "primary", Interviewing: "warning",
  Offer: "success", Rejected: "error", Withdrawn: "default"
};
export function StatusChip({ status }: { status: ApplicationStatus }) {
  return <Chip size="small" label={status} color={colors[status]} variant="outlined" />;
}
