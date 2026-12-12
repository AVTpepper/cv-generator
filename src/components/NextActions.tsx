import { Box, Button, Card, CardContent, Chip, Stack, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { buildNextActions, dateLabel } from "../lib/nextActions";
import type { Application, Reminder, Track } from "../types";

export function NextActions({ applications, reminders, tracks }: { applications: Application[]; reminders: Reminder[]; tracks: Track[] }) {
  const actions = buildNextActions(applications, reminders);
  const trackNames = new Map(tracks.map((track) => [track.id, track.name]));
  return (
    <Card component="section" aria-labelledby="next-actions-heading">
      <CardContent sx={{ p: 3 }}>
        <Typography id="next-actions-heading" component="h2" variant="h6" fontWeight={750}>Next actions</Typography>
        <Typography variant="body2" color="text.secondary">
          Overdue and upcoming deadlines and reminders for the next seven days, plus jobs without a deadline.
        </Typography>
        {actions.length ? (
          <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", p: 0, m: 0, mt: 2 }}>
            {actions.slice(0, 5).map((action) => {
              const trackName = action.trackId && trackNames.get(action.trackId);
              return (
                <Box component="li" key={action.id} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, py: 1, borderTop: 1, borderColor: "divider" }}>
                  <Box sx={{ flex: "1 1 14rem", minWidth: 0 }}>
                    <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>{action.role}</Typography>
                    <Typography variant="body2" color="text.secondary">{[action.company, trackName, action.detail].filter(Boolean).join(" · ")}</Typography>
                  </Box>
                  <Chip size="small" variant="outlined" color={action.timing === "Overdue" ? "error" : "default"} label={[action.timing, action.dueDate && dateLabel(action.dueDate)].filter(Boolean).join(" · ")} />
                  {action.kind === "reminder" ?
                    <Button size="small" href={action.href} aria-label={`Reminders for ${action.role}`}>{action.linkLabel}</Button> :
                    <Button size="small" component={Link} to={action.href} aria-label={`${action.linkLabel} for ${action.role}`}>{action.linkLabel}</Button>}
                </Box>
              );
            })}
          </Stack>
        ) : <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>Nothing needs your attention this week.</Typography>}
        {actions.length > 5 && <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
          Showing 5 of {actions.length}. See <Link to="/applications">all applications</Link> or <a href="#application-reminders">all reminders</a>.
        </Typography>}
      </CardContent>
    </Card>
  );
}
