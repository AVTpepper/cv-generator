import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { useAuth } from "../auth/AuthContext";
import { db } from "../lib/firebase";

const palettes = {
  violet: { primary: "#6758d9", secondary: "#e66d50" },
  forest: { primary: "#26715f", secondary: "#d88c36" },
  ocean: { primary: "#176b87", secondary: "#d65d72" }
};
type PaletteName = keyof typeof palettes;
type ThemeSettings = {
  mode: "light" | "dark";
  paletteName: PaletteName;
  setMode: (mode: "light" | "dark") => void;
  setPaletteName: (name: PaletteName) => void;
};
const ThemeSettingsContext = createContext<ThemeSettings | null>(null);

export function AppThemeProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const [mode, setModeState] = useState<"light" | "dark">(() => localStorage.getItem("careerCanvas.mode") === "dark" ? "dark" : "light");
  const [paletteName, setPaletteNameState] = useState<PaletteName>(() => {
    const saved = localStorage.getItem("careerCanvas.palette");
    return saved && saved in palettes ? saved as PaletteName : "violet";
  });

  useEffect(() => {
    if (!db || !user) return;
    void getDoc(doc(db, "users", user.uid, "settings", "appearance")).then((snapshot) => {
      if (!snapshot.exists()) return;
      const saved = snapshot.data();
      if (saved.mode === "light" || saved.mode === "dark") {
        setModeState(saved.mode);
        localStorage.setItem("careerCanvas.mode", saved.mode);
      }
      if (typeof saved.paletteName === "string" && saved.paletteName in palettes) {
        setPaletteNameState(saved.paletteName as PaletteName);
        localStorage.setItem("careerCanvas.palette", saved.paletteName);
      }
    });
  }, [user]);

  const persist = useCallback((nextMode: "light" | "dark", nextPalette: PaletteName) => {
    localStorage.setItem("careerCanvas.mode", nextMode);
    localStorage.setItem("careerCanvas.palette", nextPalette);
    if (db && user) void setDoc(doc(db, "users", user.uid, "settings", "appearance"), { mode: nextMode, paletteName: nextPalette }, { merge: true });
  }, [user]);
  const setMode = useCallback((next: "light" | "dark") => {
    setModeState(next);
    persist(next, paletteName);
  }, [paletteName, persist]);
  const setPaletteName = useCallback((next: PaletteName) => {
    setPaletteNameState(next);
    persist(mode, next);
  }, [mode, persist]);
  const colors = palettes[paletteName];
  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode,
          primary: { main: colors.primary },
          secondary: { main: colors.secondary },
          background: { default: mode === "light" ? "#f7f7fb" : "#111118", paper: mode === "light" ? "#fff" : "#1b1b24" }
        },
        shape: { borderRadius: 14 },
        typography: {
          fontFamily: '"Inter", "Segoe UI", sans-serif',
          h1: { fontWeight: 750, letterSpacing: "-0.04em" },
          h2: { fontWeight: 720, letterSpacing: "-0.035em" },
          h3: { fontWeight: 700, letterSpacing: "-0.025em" },
          button: { textTransform: "none", fontWeight: 650 }
        },
        components: {
          MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { borderRadius: 10 } } },
          MuiCard: { styleOverrides: { root: { borderRadius: 18, boxShadow: "0 8px 30px rgba(30, 30, 60, .06)" } } },
          MuiTextField: { defaultProps: { size: "small" } },
          MuiChip: { styleOverrides: { root: { fontWeight: 600, maxWidth: "100%" } } },
          MuiMenuItem: { styleOverrides: { root: { whiteSpace: "normal", overflowWrap: "anywhere" } } },
          MuiDialog: { styleOverrides: { paper: ({ theme }) => ({
            minWidth: 0,
            overflowWrap: "anywhere",
            [theme.breakpoints.down("sm")]: { margin: 12, maxWidth: "calc(100% - 24px)" }
          }) } },
          MuiDialogActions: { styleOverrides: { root: {
            flexWrap: "wrap", gap: 8, "& > :not(style) ~ :not(style)": { marginLeft: 0 }
          } } },
          MuiAlert: { styleOverrides: { root: ({ theme }) => ({
            overflowWrap: "anywhere",
            "& .MuiAlert-message": { minWidth: 0 },
            [theme.breakpoints.down("sm")]: {
              flexWrap: "wrap",
              "& .MuiAlert-message": { flex: "1 1 75%" },
              "& .MuiAlert-action": { marginRight: 0, paddingLeft: 0 }
            }
          }) } }
        }
      }),
    [mode, colors]
  );
  return (
    <ThemeSettingsContext.Provider value={{ mode, paletteName, setMode, setPaletteName }}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </ThemeSettingsContext.Provider>
  );
}

export function useThemeSettings() {
  const value = useContext(ThemeSettingsContext);
  if (!value) throw new Error("useThemeSettings must be used inside AppThemeProvider");
  return value;
}
