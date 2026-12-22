import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient.js";
import { retryDelay } from "../lib/resilience.js";

export default function ProtectedRoute() {
  const location = useLocation();
  const [state, setState] = useState({ loading: true, session: null, error: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let mounted = true, timer, failures = 0, version = 0;
    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!mounted || event === "INITIAL_SESSION") return;
      if (newSession || event === "SIGNED_OUT") {
        version++;
        clearTimeout(timer);
        setState({ loading: false, session: newSession || null, error: false });
      }
    });
    async function check() {
      const current = ++version;
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!mounted || current !== version) return;
        if (error) throw error;
        setState({ loading: false, session: data.session || null, error: false });
        failures = 0;
      } catch {
        if (!mounted || current !== version) return;
        // A temporary network error must not be interpreted as a logout.
        setState(previous => ({ ...previous, loading: false, error: true }));
        timer = setTimeout(check, retryDelay(++failures));
      }
    }
    check();
    return () => { mounted = false; clearTimeout(timer); listener.subscription.unsubscribe(); };
  }, [attempt]);

  if (!isSupabaseConfigured) return <div className="auth-page"><div className="auth-card compact-card"><h1>Configurazione mancante</h1><p>Contatta l'assistenza Orchidea.</p></div></div>;
  if (state.loading) return <div className="screen-loader">Caricamento mondo Orchidea…</div>;
  if (!state.session && state.error) return <div className="auth-page"><div className="auth-card compact-card" role="status"><img src="/assets/logo.png" alt="Orchidea" className="auth-logo" /><h2>Connessione temporaneamente instabile</h2><p>Stiamo ripristinando l’accesso. Non serve cambiare password.</p><button className="primary-btn" onClick={()=>setAttempt(a=>a+1)}>Riprova accesso</button></div></div>;
  if (!state.session) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet context={{ session: state.session }} />;
}
