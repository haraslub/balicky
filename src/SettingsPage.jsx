import React, { useState, useEffect } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Wifi,
} from "lucide-react";
import { api } from "./api.js";
import DataProtection from "./DataProtection.jsx";
import ImportHealth from "./ImportHealth.jsx";
import ReminderSettings from "./ReminderSettings.jsx";
import { FamilySettings } from "./FamilySettings.jsx";

export default function SettingsPage({
  demo,
  settings,
  session,
  refresh,
  onError,
  setToast,
  dateLabel,
  onLogout,
}) {
  const [syncing, setSyncing] = useState(false);
  const admin = session?.viewer?.admin !== false;
  async function onSaved() {
    await refresh();
    setToast("Nastavení uloženo.");
  }
  async function sync() {
    setSyncing(true);
    try {
      await api("/sync", { method: "POST" });
      await refresh();
      setToast("Kontrola dokončena.");
    } catch (e) {
      onError(e.message);
    } finally {
      setSyncing(false);
    }
  }
  const connection = settings?.agentmail
    ? settings.agentmail.connected
      ? "AgentMail připojen"
      : "Obnovuji spojení"
    : settings?.mailbox
      ? "IMAP připojen"
      : "Připojit schránku";
  return (
    <>
      <div className="card preferences">
        <Notifications
          {...{ session, demo, settings, refresh, onError, setToast }}
        />
        {admin && (
          <>
            <details name="preferences">
              <summary>
                <Mail />
                <span>
                  E-mail<small>{demo ? "IMAP a AgentMail" : connection}</small>
                </span>
              </summary>
              {demo ? (
                <p>
                  Po přihlášení můžete připojit schránku přes IMAP nebo
                  AgentMail.
                </p>
              ) : (
                <>
                  <ImportHealth settings={settings} />
                  {(settings?.agentmail || settings?.mailbox) && (
                    <button
                      className="button"
                      disabled={syncing}
                      onClick={sync}
                    >
                      <RefreshCw className={syncing ? "spin" : ""} size={17} />{" "}
                      Zkontrolovat zprávy
                    </button>
                  )}
                  <ImapSettings
                    {...{ settings, onSaved, onError, dateLabel }}
                  />
                  <AgentMailSettings
                    {...{ settings, onSaved, onError, dateLabel }}
                  />
                </>
              )}
            </details>
            <FamilySettings {...{ settings, demo, onSaved, onError }} />
            <DataProtection {...{ settings, demo, onSaved, onError }} />
          </>
        )}
      </div>
      {demo ? (
        <a href="/" className="text-button exit">
          <LogOut size={18} />
          Ukončit ukázku
        </a>
      ) : (
        <div className="account">
          {session?.viewer?.email && <p>{session.viewer.email}</p>}
          {session?.authMethod !== "tailscale" && (
            <button className="text-button" onClick={onLogout}>
              <LogOut size={18} />
              Odhlásit se
            </button>
          )}
        </div>
      )}
    </>
  );
}

function Notifications({
  session,
  demo,
  settings,
  refresh,
  onError,
  setToast,
}) {
  const [busy, setBusy] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  useEffect(() => {
    if (!demo && "serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js")
        .then((r) => r.pushManager?.getSubscription())
        .then(async (s) => {
          if (s && session?.authenticated) {
            const result = await api("/push/status", {
              method: "POST",
              body: JSON.stringify({ endpoint: s.endpoint }),
            });
            setSubscribed(
              result.subscribed && Notification.permission === "granted",
            );
          } else setSubscribed(false);
        })
        .catch(() => {});
  }, [session?.authenticated, session?.viewer?.email, demo]);
  async function enablePush() {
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
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details name="preferences">
      <summary>
        <Bell />
        <span>
          Upozornění
          <small>
            {demo
              ? "Příchod a termíny zásilek"
              : subscribed
                ? "Zapnuto na tomto zařízení"
                : "Vypnuto na tomto zařízení"}
          </small>
        </span>
      </summary>
      {demo ? (
        <p>Připomínky si nastavíte po přihlášení.</p>
      ) : (
        <>
          <p>
            {typeof Notification === "undefined"
              ? "Tento prohlížeč nepodporuje upozornění."
              : Notification.permission === "denied"
                ? "Upozornění jsou v nastavení tohoto prohlížeče blokována."
                : subscribed
                  ? "Připojeno k tomuto účtu. Připomínáme i sdílené balíčky."
                  : "Na tomto zařízení nejsou upozornění aktivní."}
          </p>
          <ReminderSettings
            settings={settings}
            onSaved={refresh}
            onError={onError}
          />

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
                  const registration = await navigator.serviceWorker.ready;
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
                  onError(e.message);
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
                  onError(e.message);
                }
              }}
            >
              Vypnout na tomto zařízení
            </button>
          )}
        </>
      )}
      <p className="fine-print">
        Na iPhonu otevřete Balíčky v Safari. Klepněte na Sdílet → Přidat na
        plochu a povolte upozornění v aplikaci z plochy.
      </p>
    </details>
  );
}

function ImapSettings({ settings, onSaved, onError, dateLabel }) {
  const [host, setHost] = useState(settings?.mailbox?.host || "imap.seznam.cz"),
    [user, setUser] = useState(settings?.mailbox?.user || ""),
    [password, setPassword] = useState(""),
    [showPassword, setShowPassword] = useState(false),
    [busy, setBusy] = useState(false);

  return (
    <details>
      <summary>
        {settings?.mailbox ? "Připojená schránka" : "Připojit schránku"} · IMAP
      </summary>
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
          {busy ? <RefreshCw size={17} className="spin" /> : <Wifi size={17} />}{" "}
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

      <p className="fine-print">
        Nastavte si přeposílání kopií zpráv od dopravců na tuto adresu. První
        kontrola načte až 30 dní historie.
      </p>
    </details>
  );
}
function AgentMailSettings({ settings, onSaved, onError, dateLabel }) {
  const [inboxId, setInboxId] = useState(settings?.agentmail?.inboxId || "");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  return (
    <details>
      <summary>AgentMail · živé aktualizace</summary>
      <p>
        Přeposílejte kopie zásilkových e-mailů na tuto adresu. Nové zprávy
        načítáme při přijetí. Spojení a zmeškané zprávy kontrolujeme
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
            " Některé zprávy nebyly rozpoznány jako zásilky."}
        </p>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();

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
    </details>
  );
}
