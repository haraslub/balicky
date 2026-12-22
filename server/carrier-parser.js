import { fold, hash } from "./parser-utils.js";
import { extractDeadline } from "./email-deadline.js";
const carriers = [
  ["Zásilkovna", /zasilkovna|packeta|z-box/],
  ["PPL", /\bppl\b|parcelshop\.cz/],
  ["DHL", /\bdhl\b/],
  ["GLS", /\bgls\b/],
  ["DPD", /\bdpd\b/],
  ["Balíkovna", /balikovna|ceskaposta/],
  ["Allegro One", /allegro|\bwe[.|-]?do\b|one box/],
];

export function parseCarrierEmail({
  from,
  subject,
  text,
  body,
  rawText = text,
  normalized,
  all,
  receivedAt,
  recipientEmails,
  forwarded,
  messageId,
  input,
}) {
  // Compact Packeta pickup notices may be forwarded without a carrier sender.
  // Require the complete template before inferring a carrier or bare password.
  const compactPickup = body.match(
    /(?:připraven[oa]|pripraven[oa])\s+k\s+(?:výdeji|vydeji)!\s*heslo\s+([A-Z0-9]{4,12})\.\s*(?:zásilka|zasilka)\s+(Z\d{8,14})\.\s*((?:Po|Út|Ut|St|Čt|Ct|Pá|Pa|So|Ne)[^.\n]{1,100})\.\s*([^\n]{5,200})/i,
  );
  const packetaIds = new Set(
    Array.from(
      rawText.matchAll(
        /https?:\/\/tracking\.(?:packeta\.com|zasilkovna\.cz)(?=[/?])[^\s<>]*?[?&]id=(Z?\d{8,14})\b/gi,
      ),
      (m) => m[1].toUpperCase(),
    ),
  );
  const packetaId = packetaIds.size === 1 ? [...packetaIds][0] : null;
  const carrier =
    carriers.find(([, r]) => r.test(fold(from)))?.[0] ||
    carriers.find(([, r]) => r.test(all))?.[0] ||
    (compactPickup || packetaId ? "Zásilkovna" : null);
  const isVinted = /vinted/.test(all);
  const explicitSource = body
    .match(
      /(?:obchod|e-shop|prodejce|odesílatel|merchant|shop)\s*:\s*([^\n]{2,80})/i,
    )?.[1]
    ?.trim();
  const senderDomain = from
    .match(/@([a-z0-9.-]+\.[a-z]{2,})/i)?.[1]
    ?.toLowerCase();
  const source = /iherb/i.test(from)
    ? "iHerb"
    : /brain\s*market|brainmarket\.cz/i.test(from + " " + body)
      ? "Brain Market"
      : isVinted
        ? "Vinted"
        : explicitSource ||
          (carrier === "Zásilkovna"
            ? body
                .match(
                  /od odes[ií]latele\s+([^\n[\]]{2,80}?)(?=\s*\[|\s+je pro)/i,
                )?.[1]
                ?.trim()
            : null) ||
          body
            .match(
              /(?:od|u)\s+odesílatele\s+(.+?)(?: a vezeme| byla | je připraven|\n)/i,
            )?.[1]
            ?.trim() ||
          (!carriers.some(([, r]) => r.test(fold(from))) &&
          !/^(gmail\.com|seznam\.cz|email\.cz|post\.cz|icloud\.com|outlook\.com|agentmail\.to)$/i.test(
            senderDomain || "",
          )
            ? senderDomain
            : null);
  // Vinted's transaction-complete notice has an item name but no carrier ID.
  // Keep it as a separate event; the store may apply it only to one exact outgoing match.
  const completionTitle =
    /(?:^|\n)kupujici potvrdil\/a, ze predmet (.+?) v poradku dorazil\./
      .exec(normalized)?.[1]
      ?.trim() || null;
  if (
    /@vinted\.(?:cz|com)(?:>|\s|$)/i.test(from) &&
    fold(subject).trim() === "objednavka byla dokoncena" &&
    completionTitle
  ) {
    return {
      kind: "vinted_completion",
      completionTitle,
      recipientEmails,
      source: "Vinted",
      receivedAt,
      importedAt: input.receivedAt || receivedAt,
      forwarded,
      subject,
      sourceText: body,
      fingerprint: hash(`vinted-completion|${subject}|${text}`),
      messageId,
    };
  }
  if (
    !carrier &&
    !isVinted &&
    !/zasilka|balik|shipment|parcel|package/.test(normalized)
  )
    return null;
  if (
    !/zasilk|balik|vyzved|odesl|prodali|prodala|prodano|shipping|parcel|package|tracking|sold|shipment/.test(
      normalized,
    )
  )
    return null;
  // The number after glscz# is a support ticket, not the parcel ID.
  const glsReply =
    /@(?:[a-z0-9.-]+\.)?gls-czech\.com(?:>|\s|$)/i.test(from) &&
    fold(subject).match(
      /^re:\s*(?:balik cislo|prijmuti zasilky c\.?)\s*-?\s*(\d{10,11})\s+\[glscz#\d+\]$/,
    );
  const labeled = body.match(
    /(?:číslo\s+(?:zásilky|balíku)|sledovací\s+číslo|tracking\s*(?:number|id)|shipment\s*(?:number|id)|zásilka\s+č\.?|balíku?\s+č\.?|nákladov(?:ý\s+list|ým\s+listem)\s+č\.?|waybill\s+(?:number|no\.?))[\s:#]*(?:allegro\s+)?(?=[A-Z0-9-]{0,34}\d)([A-Z0-9][A-Z0-9-]{5,34})\b/i,
  )?.[1];
  // A Czech preposition ("z 123 456 789") is not a Packeta prefix.
  // Ignore bare words left behind after stripping a tracking link.
  let number =
    glsReply?.[1] ||
    labeled ||
    body.match(/\bZ[ \t]*\d(?:[ \t]*\d){7,13}\b/)?.[0]?.replace(/\s/g, "") ||
    body.match(/\bz\d{8,14}\b/)?.[0]?.toUpperCase() ||
    (carrier === "Zásilkovna" && packetaId) ||
    body.match(/\b(?:NB|RR|DR)\d{8,14}[A-Z]{1,2}\b/)?.[0] ||
    rawText.match(/[?&]parcelNumber=(\d{10,20})/i)?.[1] ||
    body.match(/(?:balík|zásilka)\s+(\d{9,20})\b/i)?.[1] ||
    null;
  if (
    !carrier &&
    !isVinted &&
    (!number ||
      !/vyzved|odeslan|na ceste|shipped|in transit|ready for|tracking/.test(
        normalized,
      ))
  )
    return null;
  if (carrier === "Zásilkovna" && /^z\d{8,14}$/.test(number || ""))
    number = number.toUpperCase();
  if (carrier === "Zásilkovna" && /^\d{10}$/.test(number || ""))
    number = `Z${number}`;
  const orderNumber =
    body.match(
      /(?:číslo objednávky|order number)\s*:?\s*([A-Z0-9-]{5,35})/i,
    )?.[1] || null;
  const shippingLabel =
    /@(?:[a-z0-9.-]+\.)?vinted\.(?:cz|com)(?:>|\s|$)/i.test(from) &&
    /kod pro odeslani \/ prepravni stitek/.test(fold(subject));
  const outgoing =
    shippingLabel ||
    (carrier === "Zásilkovna" &&
      /bude dorucovana zvolenemu prijemci/.test(normalized)) ||
    /kod pro odeslani predmetu|bezstitkove odeslani|pin pro ulozeni baliku|pin kod pro oznaceni|prodali jste|prodala jste|predmet jste prodal|predmet je prodan|prodal se|item (?:has )?sold|you.?ve sold|odeslete|poslete|podejte|ship (?:the|your)/.test(
      normalized,
    );
  // Delivery to a pickup point still requires the recipient to collect it.
  const atPickupPoint =
    /\b(?:byla dorucena|byl dorucen|(?:dorucili jsme|jsme vam dorucili)[^.!?\n]{0,60})\s+(?:do|na)\s+(?:(?:vaseho|vydejniho|vydejni|zvoleneho|zvolene)\s+)*(?:z-?box|alzabox|parcelbox|box|mist[oa]\b|pobock|balikovn|parcelshop)|\bhas been delivered to (?:a |the |your )?(?:locker|pickup point|parcel shop)/.test(
      normalized,
    );
  // A standalone handoff phrase may also occur inside a failed-delivery notice.
  const affirmative = normalized
    .split(/[.!?\n]+/)
    .filter(
      (clause) => !/\b(?:nebyl[ao]?|neni|nepodarilo|not|never)\b/.test(clause),
    )
    .join("\n");
  let status = "unknown";
  if (
    /\b(?:vraci se|se vraci|byla vracena odesilateli|bylo vraceno odesilateli|has been returned to sender|returning to sender)\b/.test(
      normalized,
    )
  )
    status = "returned";
  else if (
    /\b(?:nyni je balik ve vasich rukou|byla vyzvednuta|byl vyzvednut|uspesne vyzvedn\w*|byla vydana|predana prijemci|collected by|has been collected|delivered to recipient)\b/.test(
      affirmative,
    )
  )
    status = "collected";
  else if (atPickupPoint) status = "ready";
  else if (
    /\b(?:dorucili jsme (?:vam|vas\w*)|jsme vam dorucili|byla dorucena|has been delivered)\b/.test(
      affirmative,
    )
  )
    status = "collected";
  else if (
    /pripraven[aoy]? (?:ve vydejnim boxu|k vyzvednuti|k vydeji)|na vas ceka|ceka na (?:vas|vyzvednuti)|muzete (?:si )?vyzvednout|ready (?:for|to) (?:pick|collect)|vyzvednete/.test(
      normalized,
    )
  )
    status = "ready";
  else if (
    /prevzali.*(?:preprav|zasilk|balik)|prevzeti vaseho baliku[\s\S]{0,45}do prepravy|prijata k preprave|prevzata do (?:dopravy|prepravy)|vezeme ho|je na ceste|byla odeslana|in transit|has been shipped/.test(
      normalized,
    )
  )
    status = "in_transit";
  else if (outgoing) status = "to_send";
  if (
    outgoing &&
    /bezstitkove|pin pro ulozeni|pin kod pro oznaceni/.test(
      fold(subject + "\n" + text.slice(0, 900)),
    )
  )
    status = "to_send";
  if (/uz vezeme do vydejniho boxu/.test(fold(subject))) status = "in_transit";
  // PPL's acceptance notice describes a future pickup notification in its footer.
  // That quoted future state must not put an in-transit parcel in the pickup list.
  if (
    carrier === "PPL" &&
    /prevzali jsme vasi zasilku/.test(fold(subject)) &&
    /budeme dorucovat/.test(normalized) &&
    status === "ready"
  )
    status = "in_transit";
  if (
    carrier === "Zásilkovna" &&
    /^vase zasilka byla prijata k preprave/.test(fold(subject)) &&
    status === "ready"
  )
    status = "in_transit";
  if (shippingLabel) status = "to_send";
  if (glsReply) {
    // Support threads often quote earlier delivery attempts and instructions.
    const reply = fold(text).split(/\n(?:>|od:|from:|predmet:|---)/)[0];
    status = /vas balik byl (?:jiz )?vracen odesilateli[.!]/.test(
      reply.slice(0, 350),
    )
      ? "returned"
      : "unknown";
  }
  const deadline = extractDeadline(body, receivedAt);
  const code =
    (carrier === "Zásilkovna" ? compactPickup?.[1]?.toUpperCase() : null) ||
    (carrier === "Zásilkovna"
      ? body
          .match(/Heslo pro vydání zásilky je\s+([A-Z0-9]{4,12})\b/i)?.[1]
          ?.toUpperCase()
      : null) ||
    body.match(/Kód pro otevření schránky:\s*([A-Z0-9]{4,12})/i)?.[1] ||
    body.match(
      /PIN (?:pro převzetí zásilky|kód pro označení vašeho balíku)(?: je)?\s*[:：]?\s*([A-Z0-9]{4,12})/i,
    )?.[1] ||
    body.match(/(?:PIN kód je|PIN code is)\s+([A-Z0-9]{4,12})/i)?.[1] ||
    body
      .match(/nebo\s+kódu:\s*((?:\d\s*){6})(?!\d)/i)?.[1]
      ?.replace(/\s/g, "") ||
    body
      .match(
        /(?:kód\s+(?:pro|k)\s+vyzvednutí|heslo\s+(?:pro|k)\s+vyzvednutí|pin(?:\s+kód)?|pickup\s+code)\s*[:：]?\s*([A-Z0-9][A-Z0-9 -]{2,18})(?=[\n.,;]|$)/im,
      )?.[1]
      ?.trim() ||
    null;
  const location =
    (carrier === "Zásilkovna" ? compactPickup?.[4]?.trim() : null) ||
    (carrier === "Zásilkovna"
      ? body
          .match(
            /^Adresa:\s*\n([^\n]{3,100})\n([^\n]{3,100})\n(\d{3}\s*\d{2}\s+[^\n]{2,80})/im,
          )
          ?.slice(1)
          .join(", ")
      : null) ||
    (carrier === "DPD" ? body.match(/^DPD_box [^\n]+/im)?.[0] : null) ||
    (carrier === "PPL"
      ? body
          .match(/Název:\s*([^\n]+)\s*Adresa:\s*([^\n]+)\n([^\n]+)/i)
          ?.slice(1)
          .join(", ")
      : null) ||
    body.match(/^Z-BOX [^\n]{3,150}/im)?.[0] ||
    body
      .match(
        /Adresa pro vyzvednutí:\s*([^\n]+)(?:\n(?!\(|Číslo|Odesílatel)([^\n]+))?/i,
      )
      ?.slice(1)
      .filter(Boolean)
      .join(" ") ||
    body
      .match(
        /Adresa ServicePointu \/ DHL lockeru\s*\n([^\n]+)\n([^\n]+)\n([^\n]+)/i,
      )
      ?.slice(1)
      .join(", ") ||
    body
      .match(
        /(?:výdejní místo|místo vyzvednutí|adresa (?:boxu|výdejního místa)|pickup location)\s*:\s*([^\n]{3,160})/i,
      )?.[1]
      ?.trim() ||
    null;
  const title =
    body
      .match(/(?:předmět|název položky|item)\s*:\s*([^\n]{2,100})/i)?.[1]
      ?.trim() ||
    (isVinted ? "Zásilka z Vinted" : `${carrier || "Nová"} zásilka`);
  const reasons = [];
  if (!number)
    reasons.push(
      "Chybí sledovací číslo — zprávu nelze bezpečně spojit se zásilkou.",
    );
  if (status === "unknown") reasons.push("Stav zásilky není jednoznačný.");
  if (["ready", "to_send"].includes(status) && !deadline)
    reasons.push("E-mail neobsahuje jednoznačný termín.");
  return {
    carrier: carrier || "Neznámý dopravce",
    source: source || null,
    recipientEmails,
    tracking: number,
    orderNumber,
    title,
    direction: outgoing ? "outgoing" : "incoming",
    directionExplicit: outgoing,
    status,
    deadline: deadline?.at || null,
    deadlinePrecision: deadline?.precision || null,
    deadlineEvidence: deadline?.evidence || null,
    pickupCode: code,
    location,
    openingHours:
      compactPickup?.[3]?.trim() ||
      (carrier === "Zásilkovna"
        ? body.match(
            /Otevírací doba:\s*\n([^\n]+(?:\n\d{1,2}\.\d{1,2}\.\d{4}[^\n]+)?)/i,
          )?.[1]
        : null) ||
      null,
    receivedAt,
    forwarded,
    importedAt: input.receivedAt || receivedAt,
    subject,
    sourceText: body,
    reviewReasons: reasons,
    fingerprint: hash(
      `${carrier}|${number}|${subject}|${text}`.replace(/\r/g, "").trim(),
    ),
    messageId,
  };
}
