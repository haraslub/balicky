import { effectiveDeadline } from "../shared/deadline.js";
import { isTerminal } from "../shared/parcel-status.js";
import { randomUUID } from "node:crypto";
import { pickupPlace } from "../shared/location.js";
import { previewReprocess, selectedCorrections } from "./reprocess.js";
export function registerParcelRoutes(
  app,
  { store, visible, viewer, readConfig, changed },
) {
  app.post("/api/parcels/collect-group", async (req, res) => {
    const { ids, action, batchId } = req.body || {};
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      ids.length > 50 ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => typeof id !== "string") ||
      !["collect", "undo"].includes(action) ||
      (action === "undo" &&
        (typeof batchId !== "string" || batchId.length > 80))
    )
      return res.status(400).json({ error: "Neplatná skupina zásilek." });
    const byId = new Map(store.list().map((p) => [p.id, p]));
    const parcels = ids.map((id) => byId.get(id));
    if (parcels.some((p) => !p || !visible(req, p)))
      return res.status(404).json({ error: "Zásilka není dostupná." });
    if (action === "collect") {
      const places = parcels.map((p) => pickupPlace(p.location)?.key);
      if (
        !places[0] ||
        places.some((key) => key !== places[0]) ||
        parcels.some(
          (p) =>
            p.status !== "ready" ||
            p.direction !== "incoming" ||
            (effectiveDeadline(p) ?? Infinity) <= Date.now() ||
            p.archived ||
            p.manualDoneAt,
        )
      )
        return res
          .status(409)
          .json({ error: "Skupina se změnila. Obnovte přehled." });
    }
    const token = action === "collect" ? randomUUID() : batchId;
    try {
      const updated = store.collectGroup(ids, token, action === "undo");
      await changed();
      res.json({ ids: updated, batchId: token });
    } catch {
      res.status(409).json({ error: "Skupina se změnila. Obnovte přehled." });
    }
  });
  app.get("/api/parcels", (req, res) =>
    res.json({ parcels: store.list().filter((p) => visible(req, p)) }),
  );
  app.get("/api/parcels/:id/messages", (req, res) => {
    const parcel = store.list().find((p) => p.id === req.params.id);
    if (!parcel || !visible(req, parcel))
      return res.status(404).json({ error: "Zásilka nebyla nalezena." });
    res.json({ messages: store.messages(req.params.id) });
  });
  app.post("/api/parcels/:id/reprocess", async (req, res) => {
    if (!viewer(req).admin)
      return res
        .status(403)
        .json({ error: "Jen správce může znovu zpracovat e-maily." });
    const parcel = store.list().find((p) => p.id === req.params.id);
    if (!parcel || !visible(req, parcel))
      return res.status(404).json({ error: "Zásilka nebyla nalezena." });
    const preview = previewReprocess(parcel, store.messages(parcel.id));
    if (req.body?.action === "preview")
      return res.json({ changes: preview.changes, token: preview.token });
    if (req.body?.action !== "apply")
      return res.status(400).json({ error: "Neplatná akce." });
    if (req.body.token !== preview.token)
      return res
        .status(409)
        .json({ error: "Zásilka se změnila. Obnovte náhled." });
    const patch = selectedCorrections(preview, req.body.fields);
    if (!patch)
      return res.status(400).json({ error: "Vyberte změny z náhledu." });
    store.updateExtraction(parcel.id, patch);
    await changed();
    res.json({ ok: true });
  });
  app.patch("/api/parcels/:id", async (req, res) => {
    const existing = store.list().find((p) => p.id === req.params.id);
    if (!existing || !visible(req, existing))
      return res.status(404).json({ error: "Zásilka nebyla nalezena." });
    const patch = req.body || {};
    if (typeof patch !== "object" || Array.isArray(patch))
      return res.status(400).json({ error: "Neplatná změna." });
    if ("collected" in patch) {
      if (
        typeof patch.collected !== "boolean" ||
        Object.keys(patch).some(
          (k) => !["collected", "lastEventAt", "pickupAt"].includes(k),
        )
      )
        return res.status(400).json({ error: "Neplatná změna." });
      const invalid = patch.collected
        ? existing.status !== "ready" ||
          existing.direction !== "incoming" ||
          existing.manualDoneAt ||
          (effectiveDeadline(existing) ?? Infinity) <= Date.now()
        : !existing.manualPickup || existing.manualPickup.at !== patch.pickupAt;
      if (
        existing.archived ||
        existing.lastEventAt !== patch.lastEventAt ||
        invalid
      )
        return res
          .status(409)
          .json({ error: "Zásilka se změnila. Zkontrolujte aktuální stav." });
      store.updateDetails(existing.id, { collected: patch.collected });
      await changed();
      return res.json({ ok: true });
    }
    if ("done" in patch) {
      if (
        typeof patch.done !== "boolean" ||
        typeof patch.lastEventAt !== "string" ||
        Object.keys(patch).length !== 2
      )
        return res.status(400).json({ error: "Neplatná změna." });
      if (
        existing.archived ||
        isTerminal(existing.status) ||
        existing.lastEventAt !== patch.lastEventAt ||
        !!existing.manualDoneAt === patch.done
      )
        return res
          .status(409)
          .json({ error: "Zásilka se změnila. Obnovte přehled." });
      store.updateDetails(existing.id, { done: patch.done });
      await changed();
      return res.json({ ok: true });
    }
    if (
      !viewer(req).admin &&
      ("owner" in patch || "source" in patch || "sharedWith" in patch)
    )
      return res
        .status(403)
        .json({ error: "Tuto změnu může provést jen správce." });
    if (
      !Object.keys(patch).length ||
      Object.keys(patch).some(
        (k) => !["archived", "owner", "source", "sharedWith"].includes(k),
      ) ||
      ("sharedWith" in patch &&
        (!Array.isArray(patch.sharedWith) ||
          patch.sharedWith.length > 20 ||
          patch.sharedWith.some(
            (name) =>
              typeof name !== "string" ||
              !(readConfig().family || []).some((m) => m.name === name),
          ))) ||
      ["owner", "source"].some(
        (k) =>
          k in patch && (typeof patch[k] !== "string" || patch[k].length > 80),
      ) ||
      ("archived" in patch && typeof patch.archived !== "boolean")
    )
      return res.status(400).json({ error: "Neplatná změna." });
    const parcel = store.updateDetails(req.params.id, patch);
    if (!parcel)
      return res.status(404).json({ error: "Zásilka nebyla nalezena." });
    if ("archived" in patch) store.archive(req.params.id, patch.archived);
    await changed();
    res.json({ ok: true });
  });
}
