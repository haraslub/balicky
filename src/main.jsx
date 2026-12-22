import DataProtection from './DataProtection.jsx';
import ImportHealth from './ImportHealth.jsx';
import ReminderSettings from './ReminderSettings.jsx';
import ParcelDetails from "./ParcelDetails.jsx";
import { api } from "./api.js";
import FamilyDashboard from "./FamilyDashboard.jsx";
import { FamilySettings, ParcelFamilyFields } from "./FamilySettings.jsx";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Package,
  Inbox,
  ArrowUpRight,
  ArrowDownLeft,
  Truck,
  Check,
  CheckCheck,
  Clock,
  MapPin,
  ChevronRight,
  Search,
  Mail,
  Settings,
  Bell,
  Plus,
  ArrowRight,
  LogOut,
  RefreshCw,
  X,
  Copy,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Archive,
  Lock,
  ChevronDown,
  Wifi,
  Smartphone,
} from "lucide-react";
import "@fontsource/dm-sans/400.css";
import "@fontsource/dm-sans/500.css";
import "@fontsource/dm-sans/600.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/manrope/800.css";
import "./styles.css";

const initialFilter = () =>
  window.matchMedia("(max-width: 600px)").matches ? "places" : "ready";

const names = {
  ready: "K vyzvednutí",
  to_send: "K odeslání",
  in_transit: "Na cestě",
  collected: "Vyzvednuto",
  returned: "Vráceno",
  unknown: "Ke kontrole",
};
const colors = {
  Zásilkovna: "#ca5547",
  PPL: "#385caf",
  GLS: "#5361a8",
  DPD: "#bd4151",
  Balíkovna: "#9d7623",
  "Allegro One": "#588548",
  Vinted: "#337f81",
};
const dateLabel = (date, precision = "time") =>
  new Intl.DateTimeFormat("cs-CZ", {
    timeZone: "Europe/Prague",
    day: "numeric",
    month: "long",
    ...(precision === "time" ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(new Date(date));
const dayKey = (date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Prague",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(date));
function urgency(p) {
  if (!p.deadline) return null;
  if (p.deadlinePrecision === "time" && new Date(p.deadline) < new Date())
    return "Termín uplynul";
  const today = dayKey(new Date()),
    day = dayKey(p.deadline);
  if (day < today) return "Termín uplynul";
  if (day === today) return "Dnes";
  if (new Date(p.deadline) - new Date() < 48 * 3600000) return "Brzy";
  return null;
}
function Carrier({ name }) {
  return (
    <span
      className="carrier-icon"
      style={{ "--carrier": colors[name] || "#617166" }}
    >
      {name === "Zásilkovna"
        ? "Z"
        : name === "Balíkovna"
          ? "B"
          : name === "Allegro One"
            ? "one"
            : name}
    </span>
  );
}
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
    [page, setPage] = useState("parcels"),
    [filter, setFilter] = useState(initialFilter);
  const [selected, setSelected] = useState(null),
    [messages, setMessages] = useState([]),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [subscribed, setSubscribed] = useState(false);
  useEffect(() => {
    if (selected && detailRef.current && !detailRef.current.open)
      detailRef.current.showModal();
  }, [selected]);
  async function refresh() {
    try {
      const sess = await api("/session");
      setSession(sess);
      if (demo) {
        setParcels((await api("/demo")).parcels);
      } else if (sess.authenticated) {
        const [data, config] = await Promise.all([
          api("/parcels"),
          api("/settings"),
        ]);
        setParcels(data.parcels);
        setSettings(config);
      }
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
    const timer = demo ? null : setInterval(refresh, 30000);
    const events = !demo ? new EventSource("/api/events") : null;
    if (events) events.onmessage = () => refresh();
    return () => {
      clearInterval(timer);
      events?.close();
    };
  }, [demo]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js")
        .then((r) => r.pushManager?.getSubscription())
        .then(async (s) => {
          if (s && session?.authenticated && !demo) {
            const result = await api("/push/status", {
              method: "POST",
              body: JSON.stringify({ endpoint: s.endpoint }),
            });
            setSubscribed(result.subscribed && Notification.permission === "granted");
          } else setSubscribed(false);
        })
        .catch(() => {});
  }, [session?.authenticated, session?.viewer?.email, demo, page]);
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
      setToast("Ukázková data se neukládají.");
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
  async function enablePush() {
    if (demo) {
      setToast("Upozornění nastavíte po přihlášení.");
      return;
    }
    if (!("PushManager" in window) || !("Notification" in window)) {
      setToast(
        "Na iPhonu přidejte aplikaci na plochu v Safari a otevřete ji z plochy. Vyžaduje HTTPS.",
      );
      return;
    }
    try {
      setBusy(true);
      const permission = await Notification.requestPermission();
      if (permission !== "granted")
        throw new Error("Povolte oznámení v nastavení prohlížeče.");
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const raw = atob(
          settings.pushKey.replace(/-/g, "+").replace(/_/g, "/"),
        );
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)),
        });
      }
      await api("/push/subscribe", {
        method: "POST",
        body: JSON.stringify(subscription),
      });
      setSubscribed(true);
      setToast("Upozornění pro toto zařízení jsou zapnutá.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const active = parcels.filter(
    (p) => !p.archived && !["collected", "returned"].includes(p.status),
  );
  async function patchParcel(parcel, patch) {
    try {
      if (demo) {
        setParcels((current) =>
          current.map((p) =>
            p.id === parcel.id
              ? {
                  ...p,
                  ...patch,
                  ...("collected" in patch
                    ? {
                        status: patch.collected ? "collected" : "ready",
                        manualPickup: patch.collected
                          ? { previousStatus: "ready", at: new Date().toISOString() }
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
        patch.collected ? "Vyzvednuto. Uloženo pro celou rodinu." : "Uloženo.",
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
        onDemo={() => setDemo(true)}
      />
    );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setPage("parcels");
            setFilter(initialFilter());
          }}
        >
          <span className="brand-icon">
            <Package size={24} />
          </span>
          balíčky<span className="brand-dot">.</span>
        </a>
        <div className="workspace">
          <span className="workspace-mark">D</span>
          <div>
            Domácnost<small>Váš společný přehled</small>
          </div>
          <ChevronDown size={15} />
        </div>
        <p className="nav-label">PŘEHLED</p>
        <nav aria-label="Hlavní navigace">
          <button
            className={
              page === "parcels" && filter !== "archive" ? "active" : ""
            }
            onClick={() => {
              setPage("parcels");
              setFilter(initialFilter());
            }}
          >
            <Inbox size={19} />
            Balíčky<span className="nav-count">{active.length}</span>
          </button>
          <button
            className={
              page === "parcels" && filter === "archive" ? "active" : ""
            }
            onClick={() => {
              setPage("parcels");
              setFilter("archive");
            }}
          >
            <Archive size={19} />
            Archiv
          </button>
          <button
            className={page === "notifications" ? "active" : ""}
            onClick={() => setPage("notifications")}
          >
            <Bell size={19} />
            Upozornění
          </button>
          <button
            className={page === "settings" ? "active" : ""}
            onClick={() => setPage("settings")}
          >
            <Settings size={19} />
            {session?.viewer?.admin === false ? "Účet" : "Nastavení"}
          </button>
        </nav>
        <div className="sidebar-bottom">
          {session?.viewer?.admin !== false && <div className="quiet-card">
            <Mail size={22} />
            <strong>Z e-mailu rovnou sem.</strong>
            <p>
              Balíčky se přidávají samy.
              <br />
              Vy už jen víte, kam zajít.
            </p>
            <button onClick={() => setPage("settings")}>
              Nastavit schránku <ArrowRight size={15} />
            </button>
          </div>}
          <div className="privacy">
            <ShieldCheck size={15} />
            Soukromý rodinný přehled
          </div>
        </div>
      </aside>
      <div className="main-shell">
        {demo && (
          <div className="demo-banner">
            <span>
              <span className="demo-dot" />
              Ukázkový režim · smyšlené zásilky, žádná připojená schránka
            </span>
            <button
              onClick={() => {
                setDemo(false);
                setPage("settings");
              }}
            >
              Přejít k nastavení <ArrowRight size={14} />
            </button>
          </div>
        )}
        <main>
          {error && (
            <div className="error" role="alert">
              <AlertCircle size={18} />
              {error}
              <button aria-label="Zavřít chybu" onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {page === "parcels" && (
            <FamilyDashboard
              parcels={parcels}
              settings={settings}
              filter={filter}
              setFilter={setFilter}
              openParcel={openParcel}
              onPatch={patchParcel}
              refresh={refresh}
              onNotifications={() => setPage("notifications")}
              busy={busy}
              demo={demo}
              viewer={session?.viewer}
              onError={setError}
              onSync={async () => {
                if (demo) return;
                setBusy(true);
                try {
                  if (session?.viewer?.admin !== false) await api("/sync", { method: "POST" });
                  await refresh();
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
          {page === "settings" && (
            <SettingsPage
              demo={demo}
              settings={settings}
              authMethod={session?.authMethod}
              viewer={session?.viewer}
              onSaved={async () => {
                await refresh();
                setToast("Nastavení schránky bylo uloženo.");
              }}
              onError={setError}
              onLogout={async () => {
                if (session?.authMethod === "cloudflare") {
                  window.location.assign("/cdn-cgi/access/logout");
                  return;
                }
                await api("/logout", { method: "POST" });
                setSession({ authenticated: false });
                setSettings(null);
                setParcels([]);
              }}
            />
          )}
          {page === "notifications" && (
            <>
              <div className="page-heading">
                <div className="eyebrow">NA DŮLEŽITÉ SE NEZAPOMÍNÁ</div>
                <h1>Upozornění, která pomohou.</h1>
                <p>Včasné připomenutí, i když máte zrovna jiné starosti.</p>
              </div>
              <div className="settings-grid">
                <section className="settings-card">
                  <div className="feature-icon">
                    <Bell size={25} />
                  </div>
                  <h2>
                    {subscribed
                      ? "Toto zařízení má upozornění zapnutá"
                      : "Připomenout na tomto zařízení"}
                  </h2>
                  <p>{typeof Notification === 'undefined' ? 'Tento prohlížeč nepodporuje upozornění.' : Notification.permission === 'denied' ? 'Upozornění jsou v nastavení tohoto prohlížeče blokována.' : subscribed ? 'Připojeno k tomuto účtu. Připomínáme i sdílené balíčky.' : 'Na tomto zařízení nejsou upozornění aktivní.'}</p>
                  {!demo && <ReminderSettings settings={settings} onSaved={refresh} onError={setError} />}

                  <button
                    className="button primary"
                    disabled={busy || subscribed}
                    onClick={enablePush}
                  >
                    {subscribed ? <CheckCheck size={17} /> : <Bell size={17} />}{" "}
                    {subscribed ? "Upozornění zapnuta" : "Povolit upozornění"}
                  </button>
                  {subscribed && (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const registration =
                            await navigator.serviceWorker.ready;
                          const subscription =
                            await registration.pushManager.getSubscription();
                          if (!subscription)
                            throw new Error("Nejprve povolte upozornění.");
                          await api("/push/test", {
                            method: "POST",
                            body: JSON.stringify({
                              endpoint: subscription.endpoint,
                            }),
                          });
                          setToast(
                            "Test předán službě oznámení. Zkontrolujte oznámení na tomto zařízení.",
                          );
                        } catch (e) {
                          setError(e.message);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Poslat testovací upozornění
                    </button>
                  )}
                  {subscribed && (
                    <button
                      className="text-button"
                      onClick={async () => {
                        try {
                          const r = await navigator.serviceWorker.ready;
                          const s = await r.pushManager.getSubscription();
                          if (s) {
                            await api("/push/unsubscribe", {
                              method: "POST",
                              body: JSON.stringify({ endpoint: s.endpoint }),
                            });
                            await s.unsubscribe();
                          }
                          setSubscribed(false);
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    >
                      Vypnout na tomto zařízení
                    </button>
                  )}
                </section>
                <section className="settings-card muted">
                  <Smartphone size={26} />
                  <h2>Na iPhonu jako aplikace</h2>
                  <ol>
                    <li>Otevřete zabezpečenou adresu v Safari.</li>
                    <li>Klepněte na Sdílet → Přidat na plochu.</li>
                    <li>Otevřete Balíčky z plochy a povolte upozornění.</li>
                  </ol>
                  <p className="fine-print">
                    Vyžaduje iOS 16.4 nebo novější a HTTPS. Soustředění a
                    nastavení oznámení mohou doručení ztišit.
                  </p>
                </section>
              </div>
            </>
          )}
        </main>
      </div>
      {selected && <ParcelDetails {...{selected, detailRef, setSelected, Carrier, session, settings, patchParcel, names, demo, dateLabel, setToast, messages, archive, refresh}} />}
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
      <a className="brand" href="/">
        <span className="brand-icon">
          <Package size={25} />
        </span>
        balíčky<span className="brand-dot">.</span>
      </a>
      <div className="login-card">
        <div className="feature-icon">
          <Inbox size={30} />
        </div>
        <p className="eyebrow">JEDNO MÍSTO PRO VŠECHNY ZÁSILKY</p>
        <h1>
          O balíček
          <br />
          méně starostí.
        </h1>
        <p>
          Vyzvednout. Odeslat. Mít přehled.
          <br />
          Vaše e-maily se postarají o zbytek.
        </p>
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
            {busy
              ? "Chvilku…"
              : setup
                ? "Vytvořit soukromý přehled"
                : "Přihlásit se"}
            <ArrowRight size={17} />
          </button>
          {setup && !session?.setupAllowed && (
            <p className="notice">
              První nastavení dokončete na serveru přes místní připojení.
            </p>
          )}
        </form>
        <button className="text-button" onClick={onDemo}>
          Nejprve si prohlédnout ukázku <ArrowUpRight size={16} />
        </button>
      </div>
      <p className="login-footer">
        <Lock size={14} /> Jen vaše domácnost. Jen vaše zásilky.
      </p>
    </div>
  );
}
function SettingsPage({
  demo,
  settings,
  authMethod,
  viewer,
  onSaved,
  onError,
  onLogout,
}) {
  const [host, setHost] = useState(settings?.mailbox?.host || "imap.seznam.cz"),
    [user, setUser] = useState(settings?.mailbox?.user || ""),
    [password, setPassword] = useState(""),
    [showPassword, setShowPassword] = useState(false),
    [busy, setBusy] = useState(false);
  if (viewer?.admin === false)
    return <div className="settings-card"><h1>Účet</h1><p>{viewer.email}</p><button className="text-button" onClick={onLogout}><LogOut size={16} /> Odhlásit se</button></div>;
  return (
    <>
      <div className="page-heading">
        <div className="eyebrow">JEDNOU NASTAVÍTE. PAK UŽ TO BĚŽÍ.</div>
        <h1>Nastavení</h1>
        <p>E-mail, rodina a přístup.</p>
      </div>
      <FamilySettings
        settings={settings}
        demo={demo}
        onSaved={onSaved}
        onError={onError}
      />
      <AgentMailSettings
        settings={settings}
        demo={demo}
        onSaved={onSaved}
        onError={onError}
      />
      <ImportHealth settings={settings} />
      {!demo && <DataProtection settings={settings} onSaved={onSaved} onError={onError} />}
      <details className="settings-help">
        <summary>Další připojení a nápověda</summary>
        <div className="settings-grid">
          <section className="settings-card">
            <div className="card-title">
              <Mail size={23} />
              <h2>
                {settings?.mailbox ? "Připojená schránka" : "Připojit schránku"}
              </h2>
            </div>
            {settings?.mailbox && (
              <div className="notice success">
                <Check size={17} /> {settings.mailbox.user}
              </div>
            )}
            <p>
              Použijte novou schránku určenou pro zásilky. Aplikace čte složku
              Doručené každé dvě minuty a zprávy nemění.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (demo) {
                  onError(
                    "V ukázce se schránka nepřipojuje. Přejděte k nastavení v horním pruhu.",
                  );
                  return;
                }
                setBusy(true);
                try {
                  await api("/mailbox", {
                    method: "POST",
                    body: JSON.stringify({ host, user, password }),
                  });
                  setPassword("");
                  await onSaved();
                } catch (e) {
                  onError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                E-mailová adresa
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={user}
                  onChange={(e) => setUser(e.target.value)}
                  placeholder="vase-balicky@example.test"
                />
              </label>
              <label>
                IMAP server
                <input
                  required
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder="imap.seznam.cz"
                />
              </label>
              <label>
                Heslo schránky nebo heslo aplikace
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Heslo se nikdy nezobrazuje zpět"
                />
              </label>
              <button
                type="button"
                className="text-button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? "Skrýt heslo" : "Zobrazit heslo"}
              </button>
              <p className="fine-print">
                <Lock size={12} /> Zabezpečené IMAP připojení · port 993
              </p>
              <button className="button primary" disabled={busy}>
                {busy ? (
                  <RefreshCw size={17} className="spin" />
                ) : (
                  <Wifi size={17} />
                )}{" "}
                {busy
                  ? "Ověřuji připojení…"
                  : settings?.mailbox || settings?.agentmail
                    ? "Ověřit a aktualizovat"
                    : "Ověřit a připojit"}
              </button>
            </form>
            {settings?.lastSync && (
              <p className={`notice ${settings.lastSync.ok ? "" : "warning"}`}>
                {settings.lastSync.ok
                  ? `Poslední kontrola: ${dateLabel(settings.lastSync.at)}`
                  : settings.lastSync.error}
              </p>
            )}
            {settings?.mailWarning && (
              <p className="notice warning">{settings.mailWarning}</p>
            )}
          </section>
          <div>
            <section className="settings-card muted">
              <h2>Z vaší schránky v Seznamu</h2>
              <ol className="setup-steps">
                <li>
                  <strong>Založte schránku pro zásilky</strong>
                  <span>
                    Použijte ji v připojení vlevo. Původní adresu na Vinted
                    můžete ponechat.
                  </span>
                </li>
                <li>
                  <strong>Nastavte přeposílání kopií</strong>
                  <span>
                    V Seznamu otevřete Nastavení → Pravidla. E-maily z Vinted a
                    od vašich dopravců posílejte v kopii na novou adresu.
                  </span>
                </li>
                <li>
                  <strong>První zprávy se načtou samy</strong>
                  <span>
                    Načítáme až 30 dní historie z nové schránky. Nejasné zprávy
                    označíme ke kontrole.
                  </span>
                </li>
              </ol>
              <a
                className="map-link"
                href="https://o-seznam.cz/napoveda/email/prace-se-zpravami/"
                target="_blank"
                rel="noreferrer"
              >
                Nápověda Seznamu <ExternalLink size={14} />
              </a>
            </section>
            <section className="settings-card small-card">
              <ShieldCheck size={22} />
              <h3>Co aplikace umí v první verzi</h3>
              <p>
                Stav, termíny a kódy čte z e-mailů. Změna u dopravce se projeví
                až po další zprávě. Přímé sledování u dopravců zatím není
                připojené.
              </p>
            </section>
            {!demo && authMethod !== "tailscale" && (
              <button className="text-button" onClick={onLogout}>
                <LogOut size={16} /> Odhlásit se
              </button>
            )}
          </div>
        </div>
      </details>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);

function AgentMailSettings({ settings, demo, onSaved, onError }) {
  const [inboxId, setInboxId] = useState(settings?.agentmail?.inboxId || "");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  return (
    <section className="settings-card" style={{ marginBottom: 24 }}>
      <h2>AgentMail · živé aktualizace</h2>
      <p>
        Přeposílejte kopie zásilkových e-mailů na tuto adresu. Nové zprávy
        načítáme při přijetí; spojení a zmeškané zprávy kontrolujeme
        automaticky.
      </p>
      {settings?.agentmail && (
        <p className="notice">
          {settings.agentmail.inboxId} ·{" "}
          {settings.agentmail.connected
            ? "Živé spojení aktivní"
            : "Navazujeme živé spojení"}
          {settings.agentmail.syncing ? " · Načítáme zprávy" : ""}
        </p>
      )}
      {settings?.agentmail?.error && (
        <p className="notice warning">{settings.agentmail.error}</p>
      )}
      {settings?.agentmail && settings?.lastSync?.ok && (
        <p className="notice">
          Poslední kontrola: {dateLabel(settings.lastSync.at)}. Nově přidané
          zásilky: {settings.lastSync.imported || 0}. Nerozpoznané e-maily v
          této kontrole: {settings.lastSync.ignored || 0}.
          {settings.lastSync.ignored > 0 &&
            " Některé zprávy nebyly rozpoznány jako zásilky; mohou potřebovat doplnit pravidla čtení."}
        </p>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (demo) return onError("V ukázce nelze připojit schránku.");
          setBusy(true);
          setConnectionError("");
          try {
            await api("/agentmail", {
              method: "POST",
              body: JSON.stringify({ apiKey, inboxId }),
            });
            setApiKey("");
            setVisible(false);
            await onSaved();
          } catch (e) {
            setConnectionError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Adresa schránky AgentMail
          <input
            type="email"
            required
            value={inboxId}
            onChange={(e) => setInboxId(e.target.value)}
            placeholder="vase-balicky@example.test"
          />
        </label>
        <label>
          API klíč
          <input
            type={visible ? "text" : "password"}
            required
            autoComplete="new-password"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Vložte klíč z AgentMail"
          />
        </label>
        <button
          type="button"
          className="text-button"
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? "Skrýt API klíč" : "Zobrazit API klíč"}
        </button>
        {connectionError && (
          <p className="notice warning" role="alert">
            {connectionError}
          </p>
        )}
        <p className="fine-print">
          Klíč ověříme a uložíme pouze na serveru. Uložený klíč se nezobrazuje.
          Připojením AgentMail pozastavíte pravidelné IMAP kontroly.
        </p>
        <button className="button primary" disabled={busy}>
          {busy ? "Ověřuji…" : "Ověřit a připojit AgentMail"}
        </button>
      </form>
      {settings?.agentmail && (
        <button
          className="text-button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api("/agentmail", { method: "DELETE" });
              setApiKey("");
              await onSaved();
            } catch (e) {
              onError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Odpojit AgentMail a odstranit klíč
        </button>
      )}
    </section>
  );
}
