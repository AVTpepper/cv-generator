import { useState } from "react";
import { AutoAwesomeRounded, Google } from "@mui/icons-material";
import { Alert, Avatar, Box, Button, Card, CardContent, Divider, Stack, Typography } from "@mui/material";
import { TextField } from "../components/AccessibleTextField";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { friendlyError } from "../lib/errors";

export function Login() {
  const { configured, signInGoogle, signInEmail, registerEmail } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const run = async (action: () => Promise<void>) => {
    setError("");
    try { await action(); window.location.assign("/"); } catch (reason) { setError(friendlyError(reason, "Sign-in failed. Check your details and try again.")); }
  };
  return <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", p: 2, background: (t) => `radial-gradient(circle at 20% 10%, ${t.palette.primary.main}22, transparent 35%), ${t.palette.background.default}` }}>
    <Card sx={{ width: "100%", maxWidth: 440 }}><CardContent sx={{ p: { xs: 3, sm: 5 } }}>
      <Avatar sx={{ bgcolor: "primary.main", mx: "auto", mb: 2 }}><AutoAwesomeRounded /></Avatar>
      <Typography variant="h4" textAlign="center" fontWeight={780}>Welcome back</Typography><Typography color="text.secondary" textAlign="center" sx={{ mb: 3 }}>Your next opportunity, thoughtfully organised.</Typography>
      {!configured && <Alert severity="info" sx={{ mb: 2 }}>Local preview mode is active until Firebase configuration is added.</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Button component={configured ? "button" : Link} to={configured ? undefined : "/"} onClick={configured ? () => run(signInGoogle) : undefined} variant="outlined" fullWidth startIcon={<Google />} size="large">Continue with Google</Button>
      <Divider sx={{ my: 2 }}>or</Divider>
      <Stack spacing={2}><TextField id="login-email" name="email" autoComplete="email" label="Email address" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /><TextField id="login-password" name="password" autoComplete="current-password" label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button component={configured ? "button" : Link} to={configured ? undefined : "/"} onClick={configured ? () => run(() => signInEmail(email, password)) : undefined} variant="contained" size="large">Sign in</Button></Stack>
      <Typography variant="body2" textAlign="center" sx={{ mt: 2 }}>New here? <Button size="small" onClick={() => run(() => registerEmail(email, password))}>Create an account</Button></Typography>
    </CardContent></Card>
  </Box>;
}
