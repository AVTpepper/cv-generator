import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, subtitle, action }: { eyebrow?: string; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <Box sx={{ display: "flex", alignItems: { xs: "flex-start", sm: "center" }, flexDirection: { xs: "column", sm: "row" }, gap: 2, mb: 4 }}>
      <Box sx={{ flex: 1, minWidth: 0, maxWidth: "100%" }}>
        {eyebrow && <Typography color="primary" variant="overline" fontWeight={800}>{eyebrow}</Typography>}
        <Typography variant="h4" component="h1" fontWeight={760} sx={{ fontSize: { xs: "1.85rem", sm: "2.125rem" } }}>{title}</Typography>
        {subtitle && <Typography color="text.secondary" sx={{ mt: .5, maxWidth: 720 }}>{subtitle}</Typography>}
      </Box>
      {action && <Box sx={{ width: { xs: "100%", sm: "auto" }, maxWidth: "100%", "& > .MuiButton-root": { width: { xs: "100%", sm: "auto" } } }}>{action}</Box>}
    </Box>
  );
}
