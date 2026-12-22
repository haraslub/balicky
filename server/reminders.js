import { effectiveDeadline } from "../shared/deadline.js";
import webpush from "web-push";
import { hash } from "./parser.js";
import { scopeForEmail, canViewParcel } from "./scope.js";

export const defaultReminderPreferences = {
  enabled: true,
  arrival: true,
  hours: [24, 4],
  overdue: true,
};
export function validReminderPreferences(value) {
  return (
    value &&
    Object.keys(value).every((k) =>
      ["enabled", "arrival", "hours", "overdue"].includes(k),
    ) &&
    ["enabled", "arrival", "overdue"].every(
      (k) => typeof value[k] === "boolean",
    ) &&
    Array.isArray(value.hours) &&
    value.hours.length <= 4 &&
    new Set(value.hours).size === value.hours.length &&
    value.hours.every((h) => [48, 24, 4, 1].includes(h))
  );
}
export function reminderPreferenceKey(email) {
  return `reminderPreferences:${hash(email || "local")}`;
}
export function dueReminders(
  parcels,
  now = new Date(),
  preferences = defaultReminderPreferences,
) {
  if (!preferences.enabled) return [];
  const output = [];
  for (const p of parcels) {
    if (
      p.archived || p.manualDoneAt ||
      !["ready", "to_send"].includes(p.status) ||
      (p.direction === "outgoing" && p.status === "ready")
    )
      continue;
    const remaining = (effectiveDeadline(p) ?? Infinity) - now;
    // Date-only deadlines never claim a precise expiry time.
    const hour = [...preferences.hours]
      .sort((a, b) => a - b)
      .find((h) => remaining > 0 && remaining <= h * 3600000);
    const slot =
      remaining <= 0
        ? preferences.overdue
          ? "due"
          : null
        : hour
          ? `${hour}h`
          : preferences.arrival && now - new Date(p.lastEventAt) < 24 * 3600000
            ? "new"
            : null;
    if (!slot || remaining < -24 * 3600000) continue;
    const date = p.deadline
      ? new Intl.DateTimeFormat("cs-CZ", {
          timeZone: "Europe/Prague",
          day: "numeric",
          month: "numeric",
          ...(p.deadlinePrecision === "time"
            ? { hour: "2-digit", minute: "2-digit" }
            : {}),
        }).format(new Date(p.deadline))
      : null;
    output.push({
      key: `${p.id}:${slot === "new" ? "arrival" : p.deadline}:${slot}`,
      title:
        slot === "due"
          ? "Termín uplynul · zkontrolujte zásilku"
          : p.status === "to_send"
            ? "Nezapomeňte odeslat balíček"
            : "Balíček čeká na vyzvednutí",
      body: `${p.carrier} · ${date ? `termín ${date}` : "termín v e-mailu nebyl uveden"}${p.location ? ` · ${p.location}` : ""}`,
      tag: `parcel-${p.id}`,
      owner: p.owner || null,
      sharedWith: p.sharedWith || [],
    });
  }
  return output;
}
export function validSubscription(subscription) {
  if (
    !subscription ||
    typeof subscription.endpoint !== "string" ||
    !subscription.keys ||
    typeof subscription.keys.p256dh !== "string" ||
    typeof subscription.keys.auth !== "string"
  )
    return false;
  try {
    const url = new URL(subscription.endpoint);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === "443") &&
      [
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
      ].some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
      ) &&
      subscription.keys.p256dh.length < 200 &&
      subscription.keys.auth.length < 100
    );
  } catch {
    return false;
  }
}
export function createReminderWorker(store, getConfig) {
  let running = false;
  return async function deliver() {
    if (running) return;
    const vapid = getConfig().vapid;
    if (!vapid) return;
    running = true;
    try {
      webpush.setVapidDetails(
        "https://example.com/parcel-inbox",
        vapid.publicKey,
        vapid.privateKey,
      );
      for (const subscription of store.subscriptions()) {
        const preferences =
          store.meta.get(reminderPreferenceKey(subscription.ownerEmail)) ||
          defaultReminderPreferences;
        for (const reminder of dueReminders(
          store.list(),
          new Date(),
          preferences,
        )) {
          const email = subscription.ownerEmail;
          if (!email && process.env.ACCESS_OWNER_EMAIL) continue;
          if (
            !canViewParcel(
              scopeForEmail(
                email,
                (process.env.ACCESS_OWNER_EMAIL || "").toLowerCase(),
                getConfig().family || [],
              ),
              reminder,
            )
          )
            continue;
          const key = `${reminder.key}:${subscription.id}`;
          if (store.wasSent(key)) continue;
          try {
            await webpush.sendNotification(
              subscription.data,
              JSON.stringify({
                ...reminder,
                owner: undefined,
                sharedWith: undefined,
              }),
              { TTL: 3600, timeout: 10000 },
            );
            store.markSent(key);
          } catch (e) {
            if ([404, 410].includes(e.statusCode))
              store.unsubscribe(subscription.id);
            else
              console.error(
                "Push delivery failed:",
                e.statusCode || e.code || e.name,
              );
          }
        }
      }
    } finally {
      running = false;
    }
  };
}
export const subscriptionId = (s) => hash(s.endpoint);
