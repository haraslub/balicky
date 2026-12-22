import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  Package,
  X,
} from "lucide-react";
import { api } from "./api.js";
import Inbox from "./Inbox.jsx";
import ParcelDetails from "./ParcelDetails.jsx";
import SettingsPage from "./SettingsPage.jsx";
import "./styles.css";

const dateLabel = (date, precision = "time") =>
  new Intl.DateTimeFormat("cs-CZ", {
    timeZone: "Europe/Prague",
    day: "numeric",
    month: "long",
    ...(precision === "time" ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(new Date(date));
function App() {
  const detailRef = useRef(null);

  const [session, setSession] = useState(null),
    [demo, setDemo] = useState(
      new URLSearchParams(location.search).has("demo"),
    );
  useEffect(() => {
    history.replaceState(null, "", demo ? "/?demo=1" : "/");
  }, [demo]);
  const [parcels, setParcels] = useState([]),
    [settings, setSettings] = useState(null),
    [page, setPage] = useState("parcels");
  const [selected, setSelected] = useState(null),
    [messages, setMessages] = useState([]),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    if (selected && detailRef.current && !detailRef.current.open)
      detailRef.current.showModal();
  }, [selected]);
  async function refresh() {
    try {
      if (demo) {
        setParcels((await api("/demo")).parcels);
        return;
      }
      const sess = await api("/session");
      if (sess.authenticated) {
        const [data, config] = await Promise.all([
          api("/parcels"),
          api("/settings"),
        ]);
        setParcels(data.parcels);
        setSettings(config);
      } else {
        setParcels([]);
        setSettings(null);
        setSelected(null);
      }
      setSession(sess);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
  }, [demo]);
  useEffect(() => {
    if (demo || !session?.authenticated) return;
    const timer = setInterval(refresh, 30000);
    const events = new EventSource("/api/events");
    events.onmessage = refresh;
    return () => {
      clearInterval(timer);
      events.close();
    };
  }, [demo, session?.authenticated]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  async function openParcel(p) {
    setSelected(p);
    setMessages([]);
    if (!demo)
      try {
        setMessages((await api(`/parcels/${p.id}/messages`)).messages);
      } catch (e) {
        setError(e.message);
      }
  }
  async function archive(p) {
    if (demo) {
      await patchParcel(p, { archived: !p.archived });
      return;
    }
    try {
      await api(`/parcels/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({ archived: !p.archived }),
      });
      setSelected(null);
      await refresh();
      setToast(
        p.archived ? "Zásilka byla obnovena." : "Zásilka byla archivována.",
      );
    } catch (e) {
      setError(e.message);
    }
  }
  async function patchParcel(parcel, patch) {
    try {
      if (demo) {
        setParcels((current) =>
          current.map((p) =>
            p.id === parcel.id
              ? {
                  ...p,
                  ...patch,
                  ...("done" in patch
                    ? {
                        manualDoneAt: patch.done
                          ? new Date().toISOString()
                          : null,
                      }
                    : {}),
                  ...("collected" in patch
                    ? {
                        status: patch.collected ? "collected" : "ready",
                        manualPickup: patch.collected
                          ? {
                              previousStatus: "ready",
                              at: new Date().toISOString(),
                            }
                          : null,
                      }
                    : {}),
                }
              : p,
          ),
        );
        setSelected(null);
        return true;
      }
      await api("/parcels/" + parcel.id, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      await refresh();
      setSelected(null);
      setToast(
        patch.done
          ? "Přesunuto do Vyřízených."
          : patch.collected
            ? "Vyzvednuto. Uloženo pro celou rodinu."
            : "Uloženo.",
      );
      return true;
    } catch (e) {
      setError(e.message);
    }
  }
  if (loading)
    return (
      <div className="loading">
        <Package size={38} />
        <p>Načítám balíčky…</p>
      </div>
    );
  if (!demo && !session?.authenticated)
    return (
      <Login
        session={session}
        error={error}
        onLogin={refresh}
        onDemo={() => {
          setLoading(true);
          setError("");
          setDemo(true);
        }}
      />
    );
  return (
    <div className="app-shell">
      {error && (
        <div className="error banner" role="alert">
          <AlertCircle size={18} />
          {error}
          <button
            className="icon-button"
            aria-label="Zavřít chybu"
            onClick={() => setError("")}
          >
            <X size={18} />
          </button>
        </div>
      )}
      <Inbox
        {...{ parcels, page, setPage, demo, openParcel, refresh }}
        onPatch={patchParcel}
        onError={setError}
      >
        <SettingsPage
          {...{ demo, settings, session, refresh, setToast, dateLabel }}
          onError={setError}
          onLogout={async () => {
            if (session?.authMethod === "cloudflare") {
              window.location.assign("/cdn-cgi/access/logout");
              return;
            }
            try {
              await api("/logout", { method: "POST" });
              setSession({ authenticated: false });
              setSettings(null);
              setParcels([]);
              setPage("parcels");
            } catch (e) {
              setError(e.message);
            }
          }}
        />
      </Inbox>
      {selected && (
        <ParcelDetails
          {...{
            selected,
            detailRef,
            setSelected,
            session,
            settings,
            patchParcel,
            demo,
            dateLabel,
            setToast,
            messages,
            archive,
            refresh,
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
        </div>
      )}
    </div>
  );
}

function Login({ session, error, onLogin, onDemo }) {
  const [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [localError, setLocalError] = useState("");
  if (session?.authMethod === "cloudflare")
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Přihlášení do Balíčků</h1>
          <p>Přihlaste se povoleným e-mailem domácnosti.</p>
          <a className="button primary" href="/cdn-cgi/access/login">
            Přihlásit se
          </a>
        </div>
      </div>
    );
  if (session?.authMethod === "tailscale")
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>Soukromý přístup</h1>
          <p>
            Zapněte Tailscale a připojte se pomocí povoleného účtu. Potom
            stránku obnovte.
          </p>
        </div>
      </div>
    );
  const setup = session?.setupRequired;
  return (
    <div className="login-page">
      <div className="login-card">
        <Package size={36} />
        <h1>Balíčky</h1>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await api(setup ? "/setup" : "/login", {
                method: "POST",
                body: JSON.stringify({ password }),
              });
              await onLogin();
            } catch (e) {
              setLocalError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            {setup ? "Vytvořte heslo pro domácnost" : "Heslo domácnosti"}
            <input
              autoComplete={setup ? "new-password" : "current-password"}
              type="password"
              minLength={setup ? 12 : 1}
              maxLength={128}
              required
              value={password}
              placeholder={setup ? "Alespoň 12 znaků" : "Vaše heslo"}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {(error || localError) && (
            <p className="error" role="alert">
              {localError || error}
            </p>
          )}
          <button
            className="button primary full-width"
            disabled={busy || (setup && !session?.setupAllowed)}
          >
            {busy ? "Chvilku…" : setup ? "Vytvořit heslo" : "Přihlásit se"}
            <ArrowRight size={17} />
          </button>
          {setup && !session?.setupAllowed && (
            <p className="notice">
              První nastavení dokončete na serveru přes místní připojení.
            </p>
          )}
        </form>
        <button className="text-button" onClick={onDemo}>
          Prohlédnout ukázku <ArrowUpRight size={16} />
        </button>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
