const CARD_TYPE = "hgsmart-feeder-card-mini";
const EDITOR_TYPE = `${CARD_TYPE}-editor`;
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const WEEKDAY_SHORT = ["M", "T", "W", "T", "F", "S", "S"];

const DEFAULT_SECTIONS = [
  { id: "meal_progress", label: "Daily Progress & KPIs", enabled: true, collapsible: false, collapsed: false },
  { id: "eating_stats", label: "Today's Eating Stats", enabled: true, collapsible: true, collapsed: false },
  { id: "activity_log", label: "Activity Timeline", enabled: true, collapsible: true, collapsed: false },
  { id: "quick_actions", label: "Bottom Quick-Action Bar", enabled: true, collapsible: false, collapsed: false },
];
const SECTION_META = Object.fromEntries(DEFAULT_SECTIONS.map((s) => [s.id, s]));
const LEGACY_REMOVED_IDS = new Set(["status_chips", "lid_controls", "settings", "manual_feed", "schedules"]);

const DEFAULT_CONFIG = {
  title: "",
  device_id: "",
  avatar: "",
  avatar_entity: "",
  icon: "mdi:cat",
  show_grams: true,
  confirm_manual_feed: false,
  show_disabled_schedules: false,
  activity_log_limit: 8,
  use_24h_time: false,
  bowls: { left: "", right: "" },
};

const EVENT_MAP = {
  "1_1": { icon: "mdi:calendar-clock", cls: "ev-sched" },
  "1_2": { icon: "mdi:hand-pointing-down", cls: "ev-manual" },
  "1_51": { icon: "mdi:silverware-fork-knife", cls: "ev-eat" },
  "1_9": { icon: "mdi:alpha-l-circle", cls: "ev-left" },
  "1_10": { icon: "mdi:alpha-r-circle", cls: "ev-right" },
};

const SETTING_KEYS = [
  "lid_mode",
  "lid_close_speed",
  "lid_close_delay",
  "meal_call",
  "meal_call_sound",
  "grams_per_portion",
  "set_food_remaining",
  "button_lockout",
  "reset_desiccant",
];

function normalizeSections(config) {
  const cfg = config || {};
  if (Array.isArray(cfg.sections) && cfg.sections.length > 0) {
    const seen = new Set();
    const out = [];
    for (const raw of cfg.sections) {
      let id = typeof raw === "string" ? raw : raw?.id;
      if (id === "daily_progress") id = "meal_progress";
      if (LEGACY_REMOVED_IDS.has(id)) continue;
      const meta = SECTION_META[id];
      if (!meta || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : meta.enabled,
        collapsible: raw?.collapsible !== undefined ? Boolean(raw.collapsible) : meta.collapsible,
        collapsed: raw?.collapsed !== undefined ? Boolean(raw.collapsed) : meta.collapsed,
      });
    }
    for (const meta of DEFAULT_SECTIONS) {
      if (!seen.has(meta.id)) out.push({ ...meta });
    }
    return out;
  }
  return DEFAULT_SECTIONS.map((m) => ({
    ...m,
    enabled: cfg[`show_${m.id}`] !== undefined ? Boolean(cfg[`show_${m.id}`]) : m.enabled,
  }));
}

const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const todayKey = () => WEEKDAYS[(new Date().getDay() + 6) % 7];

function fmtTime(hhmmss, use24h) {
  if (!hhmmss || !/^\d{1,2}:\d{2}/.test(hhmmss)) return "--:--";
  const [h, m] = hhmmss.split(":").map(Number);
  if (use24h) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

function fmtDuration(sec) {
  const t = Math.max(0, Math.round(Number(sec) || 0));
  const m = Math.floor(t / 60);
  const s = t % 60;
  return m === 0 ? `${s}s` : `${m}m ${String(s).padStart(2, "0")}s`;
}

function fmtNumState(st) {
  if (!st || ["unknown", "unavailable", ""].includes(st.state) || Number.isNaN(Number(st.state))) return "—";
  return String(st.state);
}

function fmtRelative(iso) {
  if (!iso || iso === "unknown" || iso === "unavailable") return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return hrs < 24 ? `${hrs}h ${mins % 60}m ago` : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function fmtEventTime(raw, use24h) {
  if (!raw) return "";
  const d = new Date(String(raw).replace(" ", "T"));
  return Number.isNaN(d.getTime())
    ? String(raw)
    : d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: !use24h });
}

function nextMins(hhmmss, days) {
  if (!hhmmss || !/^\d{1,2}:\d{2}/.test(hhmmss)) return null;
  const [h, m] = hhmmss.split(":").map(Number);
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const slotMins = h * 60 + m;
  const activeDays = Array.isArray(days) && days.length ? days : WEEKDAYS;
  for (let off = 0; off <= 7; off += 1) {
    const dayKey = WEEKDAYS[(new Date(now.getTime() + off * 86400000).getDay() + 6) % 7];
    if (!activeDays.includes(dayKey) || (off === 0 && slotMins <= nowMins)) continue;
    return off * 1440 + (slotMins - nowMins);
  }
  return null;
}

const fmtCountdown = (m) => (m == null ? "" : m < 60 ? `in ${m}m` : m % 60 ? `in ${Math.floor(m / 60)}h ${m % 60}m` : `in ${Math.floor(m / 60)}h`);

class HGSmartFeederCardMini extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = { ...DEFAULT_CONFIG, sections: DEFAULT_SECTIONS.map((s) => s.id) };
    this._collapsed = {};
    this._activeModal = null;
    this._editingSlot = null;
    this._feedPortions = 1;
    this._confirmPending = false;
    this._showInactive = false;
    this._resolvedFor = null;
    this._keys = null;
    this._settingsCard = null;
    this._settingsSig = "";
    this._bound = false;
  }

  static getConfigElement() {
    return document.createElement(EDITOR_TYPE);
  }

  static getStubConfig(hass) {
    const devId = Object.values(hass?.entities || {}).find((e) => e?.platform === "hgsmart" && e.device_id)?.device_id || "";
    return { ...DEFAULT_CONFIG, device_id: devId, sections: DEFAULT_SECTIONS.map((s) => s.id) };
  }

  setConfig(config) {
    if (!config?.device_id) throw new Error("Please select an HGSmart feeder device.");
    this._config = { ...DEFAULT_CONFIG, ...config };
    this._showInactive = Boolean(this._config.show_disabled_schedules);
    this._collapsed = {};
    for (const s of normalizeSections(this._config)) this._collapsed[s.id] = Boolean(s.collapsed);
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (hass && this._config.device_id && this._resolvedFor !== this._config.device_id) {
      this._resolvedFor = this._config.device_id;
      this._keys = this._fallbackKeys(this._config.device_id);
      this._resolveKeys(this._config.device_id);
    }
    if (this._settingsCard) this._settingsCard.hass = hass;
    this._render();
  }

  getCardSize() {
    return 5;
  }

  _fallbackKeys(deviceId) {
    const out = {};
    for (const e of Object.values(this._hass?.entities || {})) {
      if (e?.device_id !== deviceId) continue;
      const oid = e.entity_id.split(".")[1] || "";
      for (const k of [
        ...SETTING_KEYS,
        "online", "battery_backup", "battery_charging", "lid", "low_food", "desiccant_expiry",
        "eating_count", "eating_duration", "left_eating_count", "left_eating_duration",
        "right_eating_count", "right_eating_duration", "last_meal_duration",
        "last_scheduled_feed", "last_manual_feed", "today_events", "food_remaining",
        "feed", "open_lid", "close_lid", "manual_feed_portions",
      ]) {
        if (oid.endsWith(`_${k}`)) out[k] = e.entity_id;
      }
      if (oid.endsWith("_battery")) out.battery_level = e.entity_id;
      if (oid.endsWith("_today_s_dispensed_portions")) out.today_portions = e.entity_id;
      if (oid.endsWith("_today_s_food_dispensed")) out.today_food_dispensed = e.entity_id;
      if (oid.endsWith("_today_s_events")) out.today_events = e.entity_id;
      if (oid.endsWith("_left_bowl_eating_count")) out.left_eating_count = e.entity_id;
      if (oid.endsWith("_left_bowl_eating_duration")) out.left_eating_duration = e.entity_id;
      if (oid.endsWith("_right_bowl_eating_count")) out.right_eating_count = e.entity_id;
      if (oid.endsWith("_right_bowl_eating_duration")) out.right_eating_duration = e.entity_id;
      const m = oid.match(/schedule_(\d+)_(time|enabled|portions)$/);
      if (m) out[`schedule_${m[1]}_${m[2]}`] = e.entity_id;
    }
    return out;
  }

  async _resolveKeys(deviceId) {
    const ids = Object.values(this._hass?.entities || {}).filter((e) => e?.device_id === deviceId).map((e) => e.entity_id);
    if (!ids.length) return;
    try {
      const entries = await this._hass.callWS({ type: "config/entity_registry/get_entries", entity_ids: ids });
      const feed = Object.values(entries).find((e) => e?.unique_id?.endsWith("_feed"));
      const prefix = feed ? feed.unique_id.slice(0, -4) : "";
      const keys = {};
      for (const [eid, entry] of Object.entries(entries)) {
        if (entry?.unique_id?.startsWith(prefix)) keys[entry.unique_id.slice(prefix.length)] = eid;
      }
      if (this._resolvedFor === deviceId && Object.keys(keys).length) {
        this._keys = keys;
        this._render();
      }
    } catch {
      /* fallback keys remain active */
    }
  }

  _isEnabled(eid) {
    return Boolean(eid && this._hass?.states?.[eid] && !this._hass?.entities?.[eid]?.disabled_by);
  }

  _st(key) {
    const eid = this._keys?.[key];
    return this._isEnabled(eid) ? this._hass.states[eid] : undefined;
  }

  _call(domain, service, data) {
    return this._hass?.callService(domain, service, data);
  }

  _moreInfo(eid) {
    if (!eid) return;
    this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: eid }, bubbles: true, composed: true }));
  }

  _schedules() {
    const keys = this._keys || {};
    const slots = Object.keys(keys)
      .map((k) => /^schedule_(\d+)_time$/.exec(k)?.[1])
      .filter((s) => s !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
    return slots
      .filter((slot) => this._isEnabled(keys[`schedule_${slot}_time`]) || this._isEnabled(keys[`schedule_${slot}_enabled`]))
      .map((slot) => {
      const timeEid = keys[`schedule_${slot}_time`];
      const enabledEid = keys[`schedule_${slot}_enabled`];
      const portionsEid = keys[`schedule_${slot}_portions`];
      const tSt = this._hass.states[timeEid];
      const eSt = this._hass.states[enabledEid];
      const pSt = this._hass.states[portionsEid];
      return {
        slot,
        timeEid,
        enabledEid,
        portionsEid,
        time: tSt?.state || "",
        enabled: eSt?.state === "on",
        days: Array.isArray(eSt?.attributes?.days) ? eSt.attributes.days : null,
        portions: Number(pSt?.state) || 0,
        maxPortions: Number(pSt?.attributes?.max ?? 24),
      };
    });
  }

  _gpp() {
    const gpp = Number(this._st("grams_per_portion")?.state);
    if (!Number.isNaN(gpp) && gpp > 0) return gpp;
    const p = Number(this._st("today_portions")?.state);
    const g = Number(this._st("today_food_dispensed")?.state);
    return p > 0 && !Number.isNaN(g) ? g / p : null;
  }

  _renderHeader(device) {
    const title = this._config.title || device.name_by_user || device.name || "HGSmart Feeder";
    const avatarUrl =
      this._config.avatar?.trim() ||
      (this._config.avatar_entity ? this._hass.states[this._config.avatar_entity]?.attributes?.entity_picture : "");
    const avatarHtml = avatarUrl
      ? `<img src="${esc(avatarUrl)}" alt="${esc(title)}" />`
      : `<ha-icon icon="${esc(this._config.icon || "mdi:cat")}"></ha-icon>`;

    const chips = [];
    const chip = (eid, icon, label, cls = "") =>
      `<button type="button" class="chip ${cls}" data-action="more-info" data-entity="${esc(eid)}"><ha-icon icon="${icon}"></ha-icon><span>${esc(label)}</span></button>`;

    const lowFood = this._st("low_food");
    const foodRem = this._st("food_remaining");
    if (lowFood) {
      const low = lowFood.state === "on";
      chips.push(chip(lowFood.entity_id, low ? "mdi:alert-circle" : "mdi:check-circle-outline", low ? "Low Food" : "Food OK", low ? "chip-warn" : "chip-ok"));
    } else if (foodRem && !Number.isNaN(Number(foodRem.state))) {
      const pct = Math.round(Number(foodRem.state));
      chips.push(chip(foodRem.entity_id, "mdi:cup-water", `${pct}%`, pct <= 20 ? "chip-warn" : ""));
    }
    const lid = this._st("lid");
    if (lid) chips.push(chip(lid.entity_id, lid.state === "on" ? "mdi:door-open" : "mdi:door-closed", lid.state === "on" ? "Lid Open" : "Lid Closed"));
    const bat = this._st("battery_level");
    if (bat && !["unknown", "unavailable"].includes(bat.state)) {
      const chg = this._st("battery_charging")?.state === "on";
      chips.push(chip(bat.entity_id, chg ? "mdi:battery-charging" : "mdi:battery", `${bat.state}%`));
    }
    const des = this._st("desiccant_expiry");
    if (des && !Number.isNaN(Number(des.state))) {
      const days = Math.round(Number(des.state));
      chips.push(chip(des.entity_id, "mdi:air-filter", `${days}d`, days <= 5 ? "chip-warn" : ""));
    }
    const online = this._st("online");
    if (online && online.state !== "on") chips.push(chip(online.entity_id, "mdi:wifi-off", "Offline", "chip-bad"));

    const hasSettings = SETTING_KEYS.some((k) => this._isEnabled(this._keys?.[k]));

    return `<div class="hero">
      <div class="avatar">${avatarHtml}</div>
      <div class="hero-main">
        <div class="title-row">
          <div class="title">${esc(title)}</div>
          ${
            hasSettings
              ? `<button type="button" class="icon-btn" data-action="open-modal" data-modal="settings" title="Device Settings" aria-label="Device Settings">
                  <ha-icon icon="mdi:cog-outline"></ha-icon>
                </button>`
              : ""
          }
        </div>
        ${chips.length ? `<div class="chips">${chips.join("")}</div>` : ""}
      </div>
    </div>`;
  }

  _wrapSection(sec, { title, summary = "", showTitle = true, body }) {
    const open = !sec.collapsible || !this._collapsed[sec.id];
    const head =
      sec.collapsible || showTitle
        ? `<div class="sec-head ${sec.collapsible ? "clickable" : ""}" ${sec.collapsible ? `data-action="toggle-section" data-section="${sec.id}"` : ""}>
            <span class="sec-title">${esc(title)}</span>
            ${summary ? `<span class="sec-sum">${esc(summary)}</span>` : ""}
            ${sec.collapsible ? `<ha-icon icon="${open ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon>` : ""}
          </div>`
        : "";
    return `<section class="sec">${head}${open ? `<div class="sec-body">${body}</div>` : ""}</section>`;
  }

  _renderProgress(sec, schedules) {
    const pSt = this._st("today_portions");
    if (!pSt) {
      return this._wrapSection(sec, {
        title: "Daily Progress",
        body: `<div class="muted-note">Enable <b>Today's Dispensed Portions</b> on the device page to track daily progress. <button type="button" class="btn-chip" data-action="open-device" style="margin-left:6px">Open device</button></div>`,
      });
    }
    const done = Math.max(0, Number(pSt.state) || 0);
    const today = todayKey();
    const meals = schedules
      .filter((s) => s.enabled && s.portions > 0 && (!s.days || s.days.includes(today)))
      .sort((a, b) => a.time.localeCompare(b.time));
    const planned = meals.reduce((a, m) => a + m.portions, 0);
    const pct = planned > 0 ? Math.min(100, Math.round((done / planned) * 100)) : done > 0 ? 100 : 0;

    const barHtml = `<div class="bar-track bar-single"><span style="width:${pct}%"></span></div>`;

    const gSt = this._st("today_food_dispensed");
    const gpp = this._gpp();
    const showGrams = this._config.show_grams && gSt && !Number.isNaN(Number(gSt.state));
    const plannedG = planned > 0 && gpp ? Math.round(planned * gpp) : 0;

    let next = null;
    for (const s of schedules.filter((x) => x.enabled)) {
      const m = nextMins(s.time, s.days);
      if (m !== null && (!next || m < next.mins)) next = { mins: m, time: s.time };
    }

    return this._wrapSection(sec, {
      title: "Daily Progress",
      showTitle: false,
      body: `
        ${barHtml}
        <div class="kpis">
          <button type="button" class="kpi" data-action="more-info" data-entity="${esc(pSt.entity_id)}">
            <span class="kpi-val">${done}${planned ? `<small>/${planned}</small>` : ""}</span>
            <span class="kpi-lbl">Portions</span>
          </button>
          ${
            showGrams
              ? `<button type="button" class="kpi" data-action="more-info" data-entity="${esc(gSt.entity_id)}">
                  <span class="kpi-val">${Math.round(Number(gSt.state))}${plannedG ? `<small>/${plannedG}</small>` : ""}<small>g</small></span>
                  <span class="kpi-lbl">Grams</span>
                </button>`
              : ""
          }
          <button type="button" class="kpi" data-action="open-modal" data-modal="schedule">
            <span class="kpi-val">${next ? esc(fmtTime(next.time, this._config.use_24h_time)) : "—"}</span>
            <span class="kpi-lbl">${next ? `Next · ${fmtCountdown(next.mins)}` : "No Meal Planned"}</span>
          </button>
        </div>
      `,
    });
  }

  _renderEating(sec) {
    const dual = Boolean(
      this._st("left_eating_count") ||
        this._st("left_eating_duration") ||
        this._st("right_eating_count") ||
        this._st("right_eating_duration")
    );
    const cards = [];
    let summary = "";
    if (dual) {
      const leftName = this._config.bowls?.left?.trim() || "Left Bowl";
      const rightName = this._config.bowls?.right?.trim() || "Right Bowl";
      const leftBadge = (leftName[0] || "L").toUpperCase();
      const rightBadge = (rightName[0] || "R").toUpperCase();
      let totalVisits = 0;
      let hasNumericVisits = false;
      for (const [badge, side, ck, dk, cls] of [
        [leftBadge, leftName, "left_eating_count", "left_eating_duration", "eat-amber"],
        [rightBadge, rightName, "right_eating_count", "right_eating_duration", "eat-cyan"],
      ]) {
        const c = this._st(ck);
        const d = this._st(dk);
        if (!c && !d) continue;
        const cTxt = fmtNumState(c);
        if (cTxt !== "—") {
          totalVisits += Number(cTxt);
          hasNumericVisits = true;
        }
        cards.push(`<div class="eat-banner ${cls}">
          <span class="bowl-badge">${esc(badge)}</span>
          <button type="button" class="eat-col" data-action="more-info" data-entity="${esc(c?.entity_id || "")}">
            <span class="eat-val">${esc(cTxt)}</span><span class="eat-lbl">${esc(side)} Visits</span>
          </button>
          <button type="button" class="eat-col" data-action="more-info" data-entity="${esc(d?.entity_id || "")}">
            <span class="eat-val">${d && !Number.isNaN(Number(d.state)) ? esc(fmtDuration(d.state)) : "—"}</span><span class="eat-lbl">Duration</span>
          </button>
        </div>`);
      }
      if (hasNumericVisits) summary = `${totalVisits} visits`;
    } else {
      const c = this._st("eating_count");
      const d = this._st("eating_duration");
      if (c || d) {
        const cTxt = fmtNumState(c);
        if (cTxt !== "—") summary = `${cTxt} visits`;
        const isAvg = d?.attributes?.state_class === "measurement";
        cards.push(`<div class="eat-banner eat-amber">
          <button type="button" class="eat-col" data-action="more-info" data-entity="${esc(c?.entity_id || "")}">
            <span class="eat-val">${esc(cTxt)}</span><span class="eat-lbl">Today's Eating</span>
          </button>
          <button type="button" class="eat-col" data-action="more-info" data-entity="${esc(d?.entity_id || "")}">
            <span class="eat-val">${d && !Number.isNaN(Number(d.state)) ? esc(fmtDuration(d.state)) : "—"}</span><span class="eat-lbl">${isAvg ? "Avg Duration" : "Duration"}</span>
          </button>
        </div>`);
      }
    }

    const lastLinks = [
      ["last_meal_duration", "Last Meal", (s) => (!Number.isNaN(Number(s.state)) ? fmtDuration(s.state) : "—")],
      ["last_scheduled_feed", "Last Scheduled", (s) => fmtRelative(s.state)],
      ["last_manual_feed", "Last Manual", (s) => fmtRelative(s.state)],
    ]
      .map(([k, lbl, fn]) => {
        const s = this._st(k);
        return s ? `<button type="button" class="mini-stat" data-action="more-info" data-entity="${esc(s.entity_id)}"><span>${lbl}</span><b>${esc(fn(s))}</b></button>` : "";
      })
      .filter(Boolean);

    if (!cards.length && !lastLinks.length) return "";
    return this._wrapSection(sec, {
      title: "Today's Eating",
      summary,
      body: `${cards.join("")}${lastLinks.length ? `<div class="mini-row">${lastLinks.join("")}</div>` : ""}`,
    });
  }

  _renderActivity(sec) {
    const evSt = this._st("today_events");
    if (!evSt) return "";
    const events = Array.isArray(evSt?.attributes?.events) ? evSt.attributes.events : [];
    const limit = Math.max(1, Number(this._config.activity_log_limit) || 8);
    const items = events.slice(0, limit);
    const body = items.length
      ? `<ol class="timeline">${items
          .map((e) => {
            const meta = EVENT_MAP[e.event] || { icon: "mdi:circle-small", cls: "ev-eat" };
            return `<li class="ev">
              <span class="ev-time">${esc(fmtEventTime(e.createTime, this._config.use_24h_time))}</span>
              <span class="ev-dot ${meta.cls}"><ha-icon icon="${meta.icon}"></ha-icon></span>
              <span class="ev-desc">${esc(e.eventDesc)}</span>
            </li>`;
          })
          .join("")}</ol>`
      : `<div class="muted-note">No activity recorded yet today.</div>`;
    return this._wrapSection(sec, { title: "Activity Timeline", summary: `${events.length} events`, body });
  }

  _renderQuickActions(sec, schedules) {
    const btns = [];
    if (this._isEnabled(this._keys?.feed)) {
      btns.push(`<button type="button" class="qa-btn qa-accent" data-action="open-modal" data-modal="feed"><ha-icon icon="mdi:bowl-mix"></ha-icon><span>Extra Feed</span></button>`);
    }
    if (schedules.length) {
      btns.push(`<button type="button" class="qa-btn qa-soft" data-action="open-modal" data-modal="schedule"><ha-icon icon="mdi:calendar-check"></ha-icon><span>Feeding Plan</span></button>`);
    }
    const openLid = this._isEnabled(this._keys?.open_lid) ? this._keys.open_lid : null;
    const closeLid = this._isEnabled(this._keys?.close_lid) ? this._keys.close_lid : null;
    if (openLid || closeLid) {
      const isOpen = this._st("lid")?.state === "on";
      const target = isOpen ? closeLid || openLid : openLid || closeLid;
      btns.push(`<button type="button" class="qa-btn qa-soft" data-action="press-btn" data-entity="${esc(target)}"><ha-icon icon="${isOpen ? "mdi:door-closed" : "mdi:door-open"}"></ha-icon><span>${isOpen ? "Close Lid" : "Open Lid"}</span></button>`);
    }
    if (!btns.length) return "";
    return this._wrapSection(sec, { title: "Quick Actions", showTitle: false, body: `<div class="qa-bar">${btns.join("")}</div>` });
  }

  _renderFeedModal(device) {
    const pSt = this._st("manual_feed_portions");
    const min = Number(pSt?.attributes?.min ?? 1);
    const max = Number(pSt?.attributes?.max ?? 9);
    const val = Math.max(min, Math.min(max, Number(this._feedPortions) || 1));
    const gpp = this._gpp();
    const grams = this._config.show_grams && gpp ? ` · ${Math.round(val * gpp * 10) / 10}g` : "";
    const presets = [...new Set([1, 2, 3, max])].filter((n) => n >= min && n <= max);
    const name = this._config.title || device.name_by_user || device.name || "Feeder";
    const btnText = this._confirmPending ? `Tap to Confirm (${val})` : `Dispense ${val} ${val === 1 ? "Portion" : "Portions"}`;
    return `<div class="modal-head">
      <div><div class="modal-title">Extra Feed</div><div class="modal-sub">${esc(name)} · Max ${max} portions</div></div>
      <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
    </div>
    <div class="feed-body">
      <div class="stepper">
        <button type="button" class="step-btn" data-action="step-feed" data-delta="-1" ${val <= min ? "disabled" : ""}>−</button>
        <div class="step-val"><b>${val}</b><span>${val === 1 ? "portion" : "portions"}${esc(grams)}</span></div>
        <button type="button" class="step-btn" data-action="step-feed" data-delta="1" ${val >= max ? "disabled" : ""}>+</button>
      </div>
      <div class="presets">
        ${presets.map((n) => `<button type="button" class="preset ${n === val ? "active" : ""}" data-action="preset-feed" data-val="${n}">${n}${n === max ? " (max)" : ""}</button>`).join("")}
      </div>
    </div>
    <div class="modal-foot">
      <button type="button" class="btn-ghost" data-action="close-modal">Cancel</button>
      <button type="button" class="btn-primary ${this._confirmPending ? "btn-warn" : ""}" data-action="dispense"><ha-icon icon="mdi:food-drumstick"></ha-icon><span>${esc(btnText)}</span></button>
    </div>`;
  }

  _renderScheduleModal(schedules) {
    const active = schedules.filter((s) => s.enabled);
    let nextSlot = null;
    for (const s of active) {
      const m = nextMins(s.time, s.days);
      if (m !== null && (!nextSlot || m < nextSlot.mins)) nextSlot = { slot: s.slot, mins: m };
    }
    const visible = schedules.filter((s) => this._showInactive || s.enabled || this._editingSlot === s.slot);
    const inactiveCount = schedules.filter((s) => !s.enabled).length;
    const nextAdd = schedules.find((s) => !s.enabled)?.slot ?? null;
    const gpp = this._gpp();

    const rows = visible
      .sort((a, b) => a.time.localeCompare(b.time) || a.slot - b.slot)
      .map((s) => {
        const isNext = nextSlot?.slot === s.slot;
        const isEdit = this._editingSlot === s.slot;
        const grams = this._config.show_grams && gpp ? ` · ${Math.round(s.portions * gpp)}g` : "";
        const daysHtml = s.days
          ? `<div class="day-pills">${WEEKDAYS.map((d, i) => `<span class="day-pill ${s.days.includes(d) ? "on" : ""}">${WEEKDAY_SHORT[i]}</span>`).join("")}</div>`
          : "";
        const editorHtml = isEdit
          ? `<div class="slot-editor">
              <label>Time <input type="time" data-role="edit-time" value="${esc((s.time || "08:00").slice(0, 5))}" /></label>
              <label>Portions <input type="number" data-role="edit-portions" min="1" max="${s.maxPortions}" value="${s.portions || 1}" /></label>
              ${
                s.days
                  ? `<div class="edit-days">${WEEKDAYS.map((d, i) => `<button type="button" class="day-toggle ${s.days.includes(d) ? "on" : ""}" data-action="toggle-edit-day" data-day="${d}">${WEEKDAY_SHORT[i]}</button>`).join("")}</div>`
                  : ""
              }
              <div class="slot-editor-btns">
                <button type="button" class="btn-ghost" data-action="cancel-edit">Cancel</button>
                <button type="button" class="btn-primary" data-action="save-edit" data-slot="${s.slot}">Save</button>
              </div>
            </div>`
          : "";
        return `<div class="sched-row ${s.enabled ? "" : "off"}">
          <div class="sched-main">
            <ha-switch ${s.enabled ? "checked" : ""} data-action="toggle-switch" data-entity="${esc(s.enabledEid)}"></ha-switch>
            <button type="button" class="sched-info" data-action="edit-slot" data-slot="${s.slot}">
              <span class="sched-time">${esc(fmtTime(s.time, this._config.use_24h_time))} · ${s.portions}p${esc(grams)}</span>
              ${isNext ? `<span class="next-pill">Next · ${fmtCountdown(nextSlot.mins)}</span>` : ""}
              ${daysHtml}
            </button>
            <button type="button" class="icon-btn" data-action="edit-slot" data-slot="${s.slot}" aria-label="Edit slot"><ha-icon icon="mdi:pencil-outline"></ha-icon></button>
          </div>
          ${editorHtml}
        </div>`;
      })
      .join("");

    return `<div class="modal-head">
      <div><div class="modal-title">Feeding Plan</div><div class="modal-sub">${active.length} active${nextSlot ? ` · Next ${fmtCountdown(nextSlot.mins)}` : ""}</div></div>
      <div class="head-actions">
        ${nextAdd !== null ? `<button type="button" class="btn-chip" data-action="add-slot" data-slot="${nextAdd}">+ Add</button>` : ""}
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
    </div>
    ${inactiveCount > 0 ? `<label class="filter-row"><input type="checkbox" data-action="toggle-inactive" ${this._showInactive ? "checked" : ""} /><span>Show inactive slots (${inactiveCount})</span></label>` : ""}
    <div class="modal-scroll">${rows || `<div class="muted-note">No active schedules.</div>`}</div>`;
  }

  _renderSettingsModal() {
    return `<div class="modal-head">
      <div><div class="modal-title">Device Settings</div><div class="modal-sub">Feeder configuration &amp; maintenance</div></div>
      <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
    </div>
    <div class="modal-scroll" id="settings-host"></div>`;
  }

  async _mountSettingsCard(host) {
    if (!host) return;
    const entities = SETTING_KEYS.map((k) => this._keys?.[k]).filter((eid) => this._isEnabled(eid));
    if (!entities.length) {
      host.innerHTML = `<div class="muted-note">No configuration entities found.</div>`;
      return;
    }
    const sig = entities.join(",");
    if (this._settingsCard && this._settingsSig === sig) {
      this._settingsCard.hass = this._hass;
      if (!host.contains(this._settingsCard)) host.replaceChildren(this._settingsCard);
      return;
    }
    this._settingsSig = sig;
    if (typeof window.loadCardHelpers === "function") {
      try {
        const helpers = await window.loadCardHelpers();
        const card = await helpers.createCardElement({ type: "entities", entities, show_header_toggle: false });
        card.hass = this._hass;
        card.style.cssText = "--ha-card-border-width:0;--ha-card-box-shadow:none;--ha-card-background:transparent;";
        this._settingsCard = card;
        if (this.shadowRoot.getElementById("settings-host") === host) host.replaceChildren(card);
        return;
      } catch {
        /* fallback below */
      }
    }
    host.innerHTML = entities
      .map((eid) => {
        const s = this._hass?.states?.[eid];
        return `<button type="button" class="fallback-row" data-action="more-info" data-entity="${esc(eid)}"><span>${esc(s?.attributes?.friendly_name || eid)}</span><b>${esc(s ? this._hass.formatEntityState(s) : "—")}</b></button>`;
      })
      .join("");
  }

  _render() {
    if (!this.shadowRoot || !this._hass || !this._config) return;
    if (!this._bound) {
      this._bound = true;
      this.shadowRoot.addEventListener("click", (e) => this._onClick(e));
      this.shadowRoot.addEventListener("change", (e) => this._onChange(e));
    }

    const device = this._hass.devices?.[this._config.device_id];

    if (!device) {
      this.shadowRoot.innerHTML = `<style>${STYLES}</style><ha-card><div class="muted-note" style="padding:16px">Feeder device not found. Edit card to select a device.</div></ha-card>`;
      return;
    }

    const schedules = this._schedules();
    const sectionsHtml = normalizeSections(this._config)
      .filter((s) => s.enabled)
      .map((s) => {
        if (s.id === "meal_progress") return this._renderProgress(s, schedules);
        if (s.id === "eating_stats") return this._renderEating(s);
        if (s.id === "activity_log") return this._renderActivity(s);
        if (s.id === "quick_actions") return this._renderQuickActions(s, schedules);
        return "";
      })
      .join("");

    let dlg = this.shadowRoot.querySelector("dialog");
    const settingsMounted = this._activeModal === "settings" && Boolean(dlg?.querySelector("#settings-host"));
    const modalHtml =
      this._activeModal === "feed"
        ? this._renderFeedModal(device)
        : this._activeModal === "schedule"
          ? this._renderScheduleModal(schedules)
          : this._activeModal === "settings"
            ? this._renderSettingsModal()
            : "";

    if (!dlg || !settingsMounted) {
      this.shadowRoot.innerHTML = `<style>${STYLES}</style>
        <ha-card>${this._renderHeader(device)}<div class="sections">${sectionsHtml}</div></ha-card>
        <dialog>${modalHtml}</dialog>`;
      dlg = this.shadowRoot.querySelector("dialog");
      dlg.addEventListener("close", () => {
        if (this._activeModal) {
          this._activeModal = null;
          this._editingSlot = null;
          this._confirmPending = false;
        }
      });
    } else {
      const cardEl = this.shadowRoot.querySelector("ha-card");
      if (cardEl) {
        cardEl.innerHTML = `${this._renderHeader(device)}<div class="sections">${sectionsHtml}</div>`;
      }
    }

    if (this._activeModal) {
      if (!dlg.open) dlg.showModal();
      if (this._activeModal === "settings") this._mountSettingsCard(this.shadowRoot.getElementById("settings-host"));
    } else if (dlg?.open) {
      dlg.close();
    }
  }

  _onClick(e) {
    const el = e.target.closest("[data-action]");
    if (!el) {
      const dlg = this.shadowRoot.querySelector("dialog");
      if (e.target === dlg) this._closeModal();
      return;
    }
    const act = el.dataset.action;
    if (act === "more-info") return this._moreInfo(el.dataset.entity);
    if (act === "open-device") {
      history.pushState(null, "", `/config/devices/device/${this._config.device_id}`);
      window.dispatchEvent(new CustomEvent("location-changed"));
      return;
    }
    if (act === "toggle-section") {
      const id = el.dataset.section;
      this._collapsed[id] = !this._collapsed[id];
      return this._render();
    }
    if (act === "press-btn") return this._call("button", "press", { entity_id: el.dataset.entity });
    if (act === "open-modal") {
      this._activeModal = el.dataset.modal;
      this._confirmPending = false;
      this._editingSlot = null;
      if (this._activeModal === "feed") {
        this._feedPortions = Number(this._st("manual_feed_portions")?.state) || 1;
      }
      return this._render();
    }
    if (act === "close-modal") return this._closeModal();
    if (act === "step-feed" || act === "preset-feed") {
      this._confirmPending = false;
      this._feedPortions = act === "step-feed" ? this._feedPortions + Number(el.dataset.delta) : Number(el.dataset.val);
      return this._render();
    }
    if (act === "dispense") {
      if (this._config.confirm_manual_feed && !this._confirmPending) {
        this._confirmPending = true;
        return this._render();
      }
      this._confirmPending = false;
      this._call("hgsmart", "feed", { device_id: this._config.device_id, portions: this._feedPortions });
      return this._closeModal();
    }
    if (act === "edit-slot") {
      const slot = Number(el.dataset.slot);
      this._editingSlot = this._editingSlot === slot ? null : slot;
      return this._render();
    }
    if (act === "add-slot") {
      this._showInactive = true;
      this._editingSlot = Number(el.dataset.slot);
      return this._render();
    }
    if (act === "cancel-edit") {
      this._editingSlot = null;
      return this._render();
    }
    if (act === "toggle-edit-day") {
      el.classList.toggle("on");
      return;
    }
    if (act === "save-edit") return this._saveSlotEdit(Number(el.dataset.slot), el.closest(".slot-editor"));
  }

  _onChange(e) {
    const el = e.target.closest("[data-action]");
    if (!el) return;
    if (el.dataset.action === "toggle-switch") {
      this._call("switch", "toggle", { entity_id: el.dataset.entity });
    } else if (el.dataset.action === "toggle-inactive") {
      this._showInactive = Boolean(el.checked);
      this._render();
    }
  }

  async _saveSlotEdit(slot, box) {
    if (!box) return;
    const keys = this._keys || {};
    const timeVal = box.querySelector('[data-role="edit-time"]')?.value;
    const portionsVal = Number(box.querySelector('[data-role="edit-portions"]')?.value);
    const dayBtns = [...box.querySelectorAll('[data-action="toggle-edit-day"]')];
    if (timeVal && keys[`schedule_${slot}_time`]) {
      await this._call("time", "set_value", { entity_id: keys[`schedule_${slot}_time`], time: `${timeVal}:00` });
    }
    if (portionsVal > 0 && keys[`schedule_${slot}_portions`]) {
      await this._call("number", "set_value", { entity_id: keys[`schedule_${slot}_portions`], value: portionsVal });
    }
    if (dayBtns.length) {
      const days = dayBtns.filter((b) => b.classList.contains("on")).map((b) => b.dataset.day);
      if (days.length) {
        await this._call("hgsmart", "set_schedule_days", { device_id: this._config.device_id, slot: slot + 1, days });
      }
    }
    const enEid = keys[`schedule_${slot}_enabled`];
    if (enEid && this._hass.states[enEid]?.state !== "on") {
      await this._call("switch", "turn_on", { entity_id: enEid });
    }
    this._editingSlot = null;
    this._render();
  }

  _closeModal() {
    this._activeModal = null;
    this._editingSlot = null;
    this._confirmPending = false;
    const dlg = this.shadowRoot?.querySelector("dialog");
    if (dlg?.open) dlg.close();
  }
}

const STYLES = `
  :host { display:block; --hg-accent: var(--primary-color); --hg-eat: var(--amber-color, #ff9800); --hg-cyan: #00acc1; }
  ha-card { overflow:hidden; }
  button { font:inherit; color:inherit; background:none; border:none; padding:0; cursor:pointer; }
  button:disabled { opacity:.4; cursor:default; }
  .hero { display:flex; align-items:center; gap:12px; padding:16px 16px 10px; }
  .avatar { width:46px; height:46px; border-radius:50%; overflow:hidden; flex:none; display:grid; place-items:center;
    background:color-mix(in srgb, var(--hg-accent) 16%, transparent); color:var(--hg-accent); --mdc-icon-size:26px; }
  .avatar img { width:100%; height:100%; object-fit:cover; }
  .hero-main { flex:1; min-width:0; display:grid; gap:4px; }
  .title-row { display:flex; align-items:center; justify-content:space-between; gap:8px; }
  .title { font-size:1.18rem; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .icon-btn { width:34px; height:34px; border-radius:50%; display:grid; place-items:center; color:var(--secondary-text-color); }
  .icon-btn:hover { background:color-mix(in srgb, var(--primary-text-color) 8%, transparent); }
  .chips { display:flex; flex-wrap:wrap; gap:4px 10px; font-size:.82rem; color:var(--secondary-text-color); --mdc-icon-size:15px; }
  .chip { display:inline-flex; align-items:center; gap:4px; }
  .chip-ok { color:var(--success-color, #43a047); }
  .chip-warn { color:var(--warning-color, #ffa600); font-weight:600; }
  .chip-bad { color:var(--error-color, #db4437); font-weight:600; }
  .sections { display:grid; gap:14px; padding:4px 16px 16px; }
  .sec { display:grid; gap:8px; }
  .sec-head { display:flex; align-items:center; gap:8px; }
  .sec-head.clickable { cursor:pointer; }
  .sec-title { flex:1; font-size:.78rem; font-weight:600; letter-spacing:.05em; text-transform:uppercase; color:var(--secondary-text-color); }
  .sec-sum { font-size:.78rem; color:var(--secondary-text-color); }
  .sec-body { display:grid; gap:10px; }
  .bar-track { height:10px; border-radius:999px; background:var(--divider-color); overflow:hidden; }
  .bar-track span { display:block; height:100%; border-radius:inherit; background:var(--hg-accent); transition:width .25s ease; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit, minmax(84px, 1fr)); gap:8px; }
  .kpi { display:grid; gap:2px; padding:6px 4px; border-radius:10px; background:var(--secondary-background-color); text-align:center; }
  .kpi-val { font-size:1.25rem; font-weight:600; font-variant-numeric:tabular-nums; }
  .kpi-val small { font-size:.68em; font-weight:400; color:var(--secondary-text-color); margin-left:2px; }
  .kpi-lbl { font-size:.75rem; color:var(--secondary-text-color); }
  .eat-banner { display:flex; align-items:center; gap:8px; padding:10px 12px; border-radius:12px;
    background:color-mix(in srgb, var(--hg-eat) 14%, var(--secondary-background-color)); }
  .eat-banner.eat-cyan { background:color-mix(in srgb, var(--hg-cyan) 14%, var(--secondary-background-color)); }
  .bowl-badge { width:24px; height:24px; border-radius:50%; display:grid; place-items:center; font-size:.75rem; font-weight:700;
    background:var(--hg-eat); color:#fff; flex:none; }
  .eat-cyan .bowl-badge { background:var(--hg-cyan); }
  .eat-col { flex:1; display:grid; gap:2px; text-align:center; }
  .eat-val { font-size:1.05rem; font-weight:600; font-variant-numeric:tabular-nums; }
  .eat-lbl { font-size:.74rem; color:var(--secondary-text-color); }
  .mini-row { display:grid; grid-template-columns:repeat(auto-fit, minmax(95px, 1fr)); gap:6px; }
  .mini-stat { display:grid; gap:1px; padding:6px 8px; border-radius:8px; background:var(--secondary-background-color); text-align:start; font-size:.78rem; }
  .mini-stat span { color:var(--secondary-text-color); font-size:.72rem; }
  .timeline { margin:0; padding:0; list-style:none; }
  .ev { position:relative; display:grid; grid-template-columns:4.2em 22px 1fr; align-items:center; gap:8px; min-height:30px; font-size:.86rem; }
  .ev:not(:last-child)::before { content:""; position:absolute; left:calc(4.2em + 8px + 10px); top:50%; height:100%; border-left:2px dotted var(--divider-color); }
  .ev-time { color:var(--secondary-text-color); font-size:.78rem; font-variant-numeric:tabular-nums; }
  .ev-dot { position:relative; width:22px; height:22px; border-radius:50%; display:grid; place-items:center; --mdc-icon-size:13px;
    background:color-mix(in srgb, var(--hg-accent) 18%, var(--card-background-color)); color:var(--hg-accent); }
  .ev-dot.ev-eat { background:color-mix(in srgb, var(--hg-eat) 20%, var(--card-background-color)); color:var(--hg-eat); }
  .ev-dot.ev-right { background:color-mix(in srgb, var(--hg-cyan) 20%, var(--card-background-color)); color:var(--hg-cyan); }
  .qa-bar { display:grid; grid-template-columns:repeat(auto-fit, minmax(105px, 1fr)); gap:8px; }
  .qa-btn { display:flex; align-items:center; justify-content:center; gap:6px; height:38px; padding:0 12px; border-radius:10px; font-weight:600; font-size:.86rem; --mdc-icon-size:18px; }
  .qa-accent { background:var(--hg-accent); color:var(--text-primary-color, #fff); }
  .qa-soft { background:var(--secondary-background-color); }
  .muted-note { font-size:.85rem; color:var(--secondary-text-color); }
  dialog { border:none; border-radius:16px; padding:16px; width:min(92vw, 430px); max-height:85vh; background:var(--card-background-color);
    color:var(--primary-text-color); box-shadow:0 12px 36px rgba(0,0,0,.35); }
  dialog::backdrop { background:rgba(0,0,0,.55); }
  .modal-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; margin-bottom:12px; }
  .modal-title { font-size:1.1rem; font-weight:600; }
  .modal-sub { font-size:.82rem; color:var(--secondary-text-color); }
  .head-actions { display:flex; align-items:center; gap:6px; }
  .modal-scroll { max-height:60vh; overflow-y:auto; display:grid; gap:8px; }
  .feed-body { display:grid; gap:14px; padding:8px 0 16px; }
  .stepper { display:flex; align-items:center; justify-content:space-between; padding:8px 14px; border-radius:14px; background:var(--secondary-background-color); }
  .step-btn { width:40px; height:40px; border-radius:50%; background:var(--card-background-color); font-size:1.3rem; font-weight:600; }
  .step-val { display:grid; text-align:center; }
  .step-val b { font-size:1.6rem; line-height:1.1; }
  .step-val span { font-size:.82rem; color:var(--secondary-text-color); }
  .presets { display:flex; flex-wrap:wrap; justify-content:center; gap:8px; }
  .preset, .btn-chip { padding:6px 12px; border-radius:999px; background:var(--secondary-background-color); font-size:.84rem; font-weight:500; }
  .preset.active { background:var(--hg-accent); color:var(--text-primary-color, #fff); }
  .modal-foot { display:flex; justify-content:flex-end; gap:8px; margin-top:8px; }
  .btn-ghost { padding:8px 14px; border-radius:10px; background:var(--secondary-background-color); }
  .btn-primary { display:inline-flex; align-items:center; gap:6px; padding:8px 16px; border-radius:10px; background:var(--hg-accent); color:var(--text-primary-color, #fff); font-weight:600; }
  .btn-warn { background:var(--warning-color, #ffa600); color:#000; }
  .filter-row { display:flex; align-items:center; gap:8px; font-size:.84rem; color:var(--secondary-text-color); margin-bottom:8px; }
  .sched-row { padding:8px 10px; border-radius:10px; background:var(--secondary-background-color); display:grid; gap:8px; }
  .sched-row.off .sched-info { opacity:.55; }
  .sched-main { display:flex; align-items:center; gap:10px; }
  .sched-info { flex:1; min-width:0; text-align:start; display:grid; gap:3px; }
  .sched-time { font-weight:600; font-size:.92rem; }
  .next-pill { justify-self:start; padding:2px 8px; border-radius:999px; font-size:.74rem; font-weight:600;
    background:color-mix(in srgb, var(--hg-accent) 16%, transparent); color:var(--hg-accent); }
  .day-pills, .edit-days { display:flex; gap:4px; flex-wrap:wrap; }
  .day-pill { font-size:.7rem; width:18px; height:18px; border-radius:50%; display:grid; place-items:center; background:var(--card-background-color); color:var(--secondary-text-color); }
  .day-pill.on, .day-toggle.on { background:var(--hg-accent); color:var(--text-primary-color, #fff); }
  .day-toggle { width:28px; height:28px; border-radius:50%; font-size:.78rem; font-weight:600; background:var(--card-background-color); }
  .slot-editor { display:grid; gap:8px; padding-top:8px; border-top:1px solid var(--divider-color); font-size:.85rem; }
  .slot-editor label { display:flex; justify-content:space-between; align-items:center; gap:8px; }
  .slot-editor input { padding:4px 8px; border:1px solid var(--divider-color); border-radius:6px; background:var(--card-background-color); color:var(--primary-text-color); font:inherit; color-scheme:light dark; }
  .slot-editor-btns { display:flex; justify-content:flex-end; gap:8px; }
  .fallback-row { display:flex; justify-content:space-between; padding:8px 10px; border-radius:8px; background:var(--secondary-background-color); }
`;

const EDITOR_LABELS = {
  device_id: "Feeder Device",
  title: "Card Title",
  avatar: "Pet Avatar Image URL (/local/...)",
  avatar_entity: "Or Pet/Camera Entity Picture",
  icon: "Fallback Header Icon",
  sections: "Section Order (drag to reorder)",
  show_grams: "Show Estimated Grams",
  confirm_manual_feed: "Require Two-Tap Confirm on Extra Feed",
  show_disabled_schedules: "Show Inactive Slots by Default",
  use_24h_time: "Use 24-Hour Time",
  activity_log_limit: "Activity Timeline Rows",
  left: "Left Bowl",
  right: "Right Bowl",
};

class HGSmartFeederCardMiniEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = { ...DEFAULT_CONFIG };
    this._form = null;
    this._caps = { forDev: null, hasGrams: false, hasDualBowls: false };
    this._schemaSig = "";
  }

  setConfig(config) {
    this._config = { ...DEFAULT_CONFIG, ...(config || {}) };
    this._sync();
  }

  set hass(hass) {
    this._hass = hass;
    const devId = this._config?.device_id || "";
    if (hass && devId && this._caps.forDev !== devId) {
      this._caps = { forDev: devId, ...this._fallbackCaps(devId) };
      this._resolveCaps(devId);
    } else if (hass && !devId && this._caps.forDev !== "") {
      this._caps = { forDev: "", hasGrams: false, hasDualBowls: false };
    }
    this._sync();
  }

  _enabled(eid) {
    return Boolean(eid && this._hass?.states?.[eid] && !this._hass?.entities?.[eid]?.disabled_by);
  }

  _fallbackCaps(devId) {
    let hasGrams = false;
    let hasDualBowls = false;
    for (const e of Object.values(this._hass?.entities || {})) {
      if (e?.device_id !== devId || !this._enabled(e.entity_id)) continue;
      const oid = e.entity_id.split(".")[1] || "";
      if (oid.endsWith("_grams_per_portion") || oid.endsWith("_today_s_food_dispensed")) hasGrams = true;
      if (/_(left|right)(_bowl)?_eating_(count|duration)$/.test(oid)) hasDualBowls = true;
    }
    return { hasGrams, hasDualBowls };
  }

  async _resolveCaps(devId) {
    const ids = Object.values(this._hass?.entities || {})
      .filter((e) => e?.device_id === devId && this._enabled(e.entity_id))
      .map((e) => e.entity_id);
    if (!ids.length) return;
    try {
      const entries = await this._hass.callWS({ type: "config/entity_registry/get_entries", entity_ids: ids });
      let hasGrams = false;
      let hasDualBowls = false;
      for (const entry of Object.values(entries)) {
        const uid = entry?.unique_id || "";
        if (uid.endsWith("_grams_per_portion") || uid.endsWith("_today_food_dispensed")) hasGrams = true;
        if (/_(left|right)_eating_(count|duration)$/.test(uid)) hasDualBowls = true;
      }
      if (this._caps.forDev === devId) {
        this._caps = { forDev: devId, hasGrams, hasDualBowls };
        this._sync();
      }
    } catch {
      /* fallback caps remain active */
    }
  }

  _buildSchema() {
    const schema = [
      { name: "device_id", required: true, selector: { device: { integration: "hgsmart" } } },
      { name: "title", selector: { text: {} } },
      { name: "avatar", selector: { text: {} } },
      { name: "avatar_entity", selector: { entity: {} } },
      { name: "icon", selector: { icon: { placeholder: "mdi:cat" } } },
      {
        name: "sections",
        selector: {
          select: {
            multiple: true,
            reorder: true,
            options: DEFAULT_SECTIONS.map((s) => ({ value: s.id, label: s.label })),
          },
        },
      },
    ];
    if (this._caps.hasGrams) schema.push({ name: "show_grams", selector: { boolean: {} } });
    schema.push(
      { name: "confirm_manual_feed", selector: { boolean: {} } },
      { name: "show_disabled_schedules", selector: { boolean: {} } },
      { name: "use_24h_time", selector: { boolean: {} } },
      { name: "activity_log_limit", selector: { number: { min: 1, max: 20, mode: "box" } } },
    );
    if (this._caps.hasDualBowls) {
      schema.push({
        type: "expandable",
        name: "bowls",
        title: "Bowl Names (Two-Bowl Feeders)",
        schema: [
          { name: "left", selector: { text: {} } },
          { name: "right", selector: { text: {} } },
        ],
      });
    }
    return schema;
  }

  _sync() {
    if (!this.shadowRoot || !this._hass) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => EDITOR_LABELS[s.name] || s.name;
      this._form.addEventListener("value-changed", (e) => {
        this._config = { ...DEFAULT_CONFIG, ...e.detail.value };
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
      });
      this.shadowRoot.replaceChildren(this._form);
    }
    const sig = `${this._caps.forDev}|${this._caps.hasGrams}|${this._caps.hasDualBowls}`;
    if (this._schemaSig !== sig) {
      this._schemaSig = sig;
      this._form.schema = this._buildSchema();
    }
    this._form.hass = this._hass;
    this._form.data = this._config;
  }
}

if (!customElements.get(EDITOR_TYPE)) {
  customElements.define(EDITOR_TYPE, HGSmartFeederCardMiniEditor);
}
if (!customElements.get(CARD_TYPE)) {
  customElements.define(CARD_TYPE, HGSmartFeederCardMini);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: "HGSmart Pet Feeder (Mini)",
    description: "Compact HGSmart feeder card with pet avatar, progress bar, and modal controls",
    preview: true,
  });
}
