import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword,
  signInWithPopup, signOut, type User
} from "firebase/auth";
import { auth, firebaseConfigured } from "../lib/firebase";

type AuthValue = {
  user: User | null;
  loading: boolean;
  configured: boolean;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};
const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(firebaseConfigured);
  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (next) => { setUser(next); setLoading(false); });
  }, []);
  const value = useMemo<AuthValue>(() => ({
    user, loading, configured: firebaseConfigured,
    signInGoogle: async () => { if (!auth) return; await signInWithPopup(auth, new GoogleAuthProvider()); },
    signInEmail: async (email, password) => { if (!auth) return; await signInWithEmailAndPassword(auth, email, password); },
    registerEmail: async (email, password) => { if (!auth) return; await createUserWithEmailAndPassword(auth, email, password); },
    logout: async () => { if (auth) await signOut(auth); }
  }), [user, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
