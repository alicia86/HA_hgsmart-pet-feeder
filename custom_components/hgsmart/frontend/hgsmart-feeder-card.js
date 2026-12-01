const CARD_TYPE = "hgsmart-feeder-card";
const EDITOR_TYPE = "hgsmart-feeder-card-editor";
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const WEEKDAY_SHORT = ["M", "T", "W", "T", "F", "S", "S"];

const DEFAULT_SECTIONS = [
  {
    id: "meal_progress",
    label: "Daily Progress & KPIs",
    description: "Proportional meal bar with Portions / Grams / Next Meal KPIs",
    enabled: true,
    collapsible: false,
    collapsed: false,
  },
  {
    id: "eating_stats",
    label: "Today's Eating Stats",
    description: "App-style eating count, duration & last feed timestamps",
    enabled: true,
    collapsible: true,
    collapsed: false,
  },
  {
    id: "activity_log",
    label: "Activity Timeline",
    description: "Vertical dotted timeline of feedings and pet visits",
    enabled: true,
    collapsible: true,
    collapsed: false,
  },
  {
    id: "quick_actions",
    label: "Bottom Quick-Action Bar",
    description: "Extra Feed modal, Feeding Plan modal & SF35 Lid button",
    enabled: true,
    collapsible: false,
    collapsed: false,
  },
  {
    id: "schedules",
    label: "Inline Feeding Schedule (Optional)",
    description: "Pin schedules directly on card (also available via Feeding Plan modal)",
    enabled: false,
    collapsible: true,
    collapsed: false,
  },
];

const SECTION_META = Object.fromEntries(DEFAULT_SECTIONS.map((s) => [s.id, s]));

const LEGACY_SECTION_MAP = {
  daily_progress: "meal_progress",
};

const LEGACY_REMOVED_IDS = new Set([
  "status_chips",
  "lid_controls",
  "settings",
  "manual_feed",
]);

const LEGACY_SECTION_KEYS = [
  "show_status_chips",
  "show_daily_progress",
  "show_meal_progress",
  "show_manual_feed",
  "show_schedules",
  "show_lid_controls",
  "show_eating_stats",
  "show_settings",
  "show_activity_log",
  "show_quick_actions",
];

const DEFAULT_CONFIG = {
  title: "",
  device_id: "",
  avatar: "",
  avatar_entity: "",
  icon: "mdi:cat",
  show_header: true,
  show_grams: true,
  segmented_progress_bar: false,
  confirm_manual_feed: false,
  show_disabled_schedules: false,
  activity_log_limit: 8,
  use_24h_time: false,
};

function cloneDefaultSections() {
  return DEFAULT_SECTIONS.map(({ id, enabled, collapsible, collapsed }) => ({
    id,
    enabled,
    collapsible,
    collapsed,
  }));
}

function normalizeSections(config) {
  const cfg = config || {};
  if (Array.isArray(cfg.sections) && cfg.sections.length > 0) {
    const seen = new Set();
    const out = [];
    for (const raw of cfg.sections) {
      let id = typeof raw === "string" ? raw : raw?.id;
      if (LEGACY_REMOVED_IDS.has(id)) continue;
      if (LEGACY_SECTION_MAP[id]) id = LEGACY_SECTION_MAP[id];
      const meta = SECTION_META[id];
      if (!meta || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : meta.enabled,
        collapsible:
          raw?.collapsible !== undefined ? Boolean(raw.collapsible) : meta.collapsible,
        collapsed: raw?.collapsed !== undefined ? Boolean(raw.collapsed) : meta.collapsed,
      });
    }
    for (const meta of DEFAULT_SECTIONS) {
      if (!seen.has(meta.id)) {
        out.push({
          id: meta.id,
          enabled: meta.enabled,
          collapsible: meta.collapsible,
          collapsed: meta.collapsed,
        });
      }
    }
    return out;
  }

  return DEFAULT_SECTIONS.map((meta) => {
    const legacyKey = `show_${meta.id}`;
    const altKey = meta.id === "meal_progress" ? "show_daily_progress" : null;
    let enabled = meta.enabled;
    if (cfg[legacyKey] !== undefined) enabled = Boolean(cfg[legacyKey]);
    else if (altKey && cfg[altKey] !== undefined) enabled = Boolean(cfg[altKey]);
    return {
      id: meta.id,
      enabled,
      collapsible: meta.collapsible,
      collapsed: meta.collapsed,
    };
  });
}

function resolveColor(val) {
  if (!val) return "";
  if (Array.isArray(val) && val.length >= 3) {
    const [r, g, b] = val.map((n) => Math.max(0, Math.min(255, Math.round(Number(n) || 0))));
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|var\(--[a-zA-Z0-9_-]+[^)]*\)|[a-zA-Z]+)$/.test(trimmed)) {
      return trimmed;
    }
  }
  return "";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getTodayWeekdayKey() {
  const idx = (new Date().getDay() + 6) % 7;
  return WEEKDAYS[idx];
}

function formatTimeString(hhmmss, use24h) {
  if (!hhmmss || !/^\d{1,2}:\d{2}/.test(hhmmss)) return "--:--";
  const [hStr, mStr] = hhmmss.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (use24h) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
  const period = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

function formatDurationSeconds(sec) {
  const total = Math.max(0, Math.round(Number(sec) || 0));
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  if (mins === 0) return `${rem}s`;
  return `${mins}m ${String(rem).padStart(2, "0")}s`;
}

function formatRelativeTime(isoString) {
  if (!isoString || isoString === "unknown" || isoString === "unavailable") return "—";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "—";
  const diffMin = Math.round((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ${diffMin % 60}m ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatEventTime(createTime, use24h) {
  if (!createTime) return "";
  const iso = String(createTime).replace(" ", "T");
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(createTime);
  return d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: !use24h,
  });
}

function minutesUntilNextOccurrence(hhmmss, days) {
  if (!hhmmss || !/^\d{1,2}:\d{2}/.test(hhmmss)) return null;
  const [hStr, mStr] = hhmmss.split(":");
  const targetH = Number(hStr);
  const targetM = Number(mStr);
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const slotMins = targetH * 60 + targetM;
  const activeDays = Array.isArray(days) && days.length > 0 ? days : WEEKDAYS;

  for (let offset = 0; offset <= 7; offset += 1) {
    const checkDate = new Date(now.getTime() + offset * 86400000);
    const dayKey = WEEKDAYS[(checkDate.getDay() + 6) % 7];
    if (!activeDays.includes(dayKey)) continue;
    if (offset === 0 && slotMins <= nowMins) continue;
    return offset * 1440 + (slotMins - nowMins);
  }
  return null;
}

function formatCountdown(mins) {
  if (mins === null || mins === undefined) return "";
  if (mins < 60) return `in ${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `in ${h}h ${m}m` : `in ${h}h`;
}

function findFirstHGSmartDeviceId(hass) {
  if (!hass?.entities) return "";
  for (const entry of Object.values(hass.entities)) {
    if (entry?.platform === "hgsmart" && entry.device_id) {
      return entry.device_id;
    }
  }
  return "";
}

class HGSmartFeederCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = { ...DEFAULT_CONFIG, sections: cloneDefaultSections() };
    this._hass = null;
    this._activeModal = null; // null | "feed" | "schedule" | "settings"
    this._feedModalPortions = 1;
    this._modalShowInactive = false;
    this._editingSlot = null;
    this._draft = null;
    this._sectionOpen = new Map();
    this._confirmFeedPending = false;
    this._confirmFeedTimer = null;
    this._confirmDesiccantPending = false;
    this._confirmDesiccantTimer = null;
    this._lastStateSig = "";
  }

  static getConfigElement() {
    return document.createElement(EDITOR_TYPE);
  }

  static getStubConfig(hass) {
    return {
      ...DEFAULT_CONFIG,
      device_id: findFirstHGSmartDeviceId(hass),
      sections: cloneDefaultSections(),
    };
  }

  setConfig(config) {
    this._config = {
      ...DEFAULT_CONFIG,
      ...config,
    };
    if (
      typeof this._config.activity_log_limit !== "number" ||
      Number.isNaN(this._config.activity_log_limit)
    ) {
      this._config.activity_log_limit = DEFAULT_CONFIG.activity_log_limit;
    }
    this._modalShowInactive = Boolean(this._config.show_disabled_schedules);
    this._sections = normalizeSections(this._config);
    this._sectionOpen.clear();
    for (const sec of this._sections) {
      this._sectionOpen.set(sec.id, !sec.collapsed);
    }
    this._lastStateSig = "";
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config.device_id && hass) {
      const autoId = findFirstHGSmartDeviceId(hass);
      if (autoId) {
        this._config = { ...this._config, device_id: autoId };
      }
    }
    const active = this.shadowRoot?.activeElement;
    if (active && (active.tagName === "INPUT" || active.tagName === "SELECT")) {
      return;
    }
    const resolved = this._resolveDeviceAndEntities();
    const sig = this._buildStateSignature(resolved);
    if (sig !== this._lastStateSig) {
      this._lastStateSig = sig;
      this._render(resolved);
    }
  }

  getCardSize() {
    const sections = this._sections || normalizeSections(this._config);
    let size = this._config.show_header ? 1 : 0;
    for (const sec of sections) {
      if (!sec.enabled) continue;
      if (sec.collapsible && !this._isSectionOpen(sec)) {
        size += 1;
      } else if (sec.id === "schedules" || sec.id === "activity_log") {
        size += 3;
      } else {
        size += 1;
      }
    }
    return Math.max(2, size);
  }

  getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
    };
  }

  _isSectionOpen(sec) {
    if (!sec.collapsible) return true;
    if (this._sectionOpen.has(sec.id)) {
      return Boolean(this._sectionOpen.get(sec.id));
    }
    return !sec.collapsed;
  }

  _resolveDeviceAndEntities() {
    const empty = { device: null, deviceId: "", entities: {}, schedules: [] };
    if (!this._hass?.states) return empty;

    const deviceId = this._config.device_id || findFirstHGSmartDeviceId(this._hass);
    if (!deviceId) return empty;

    const device = this._hass.devices?.[deviceId] || null;
    const entities = {};
    const scheduleMap = new Map();

    const allEntries = this._hass.entities ? Object.values(this._hass.entities) : [];
    for (const reg of allEntries) {
      if (!reg || reg.device_id !== deviceId) continue;
      const eid = reg.entity_id;
      const dotIdx = eid.indexOf(".");
      if (dotIdx < 0) continue;
      const domain = eid.slice(0, dotIdx);

      const schedMatch = eid.match(/_schedule_(\d+)_(enabled|portions|time)$/);
      if (schedMatch) {
        const slot = Number(schedMatch[1]);
        const part = schedMatch[2];
        if (!scheduleMap.has(slot)) scheduleMap.set(slot, { slot });
        scheduleMap.get(slot)[part] = eid;
        continue;
      }

      if (domain === "button") {
        if (eid.endsWith("_open_lid")) entities.open_lid = eid;
        else if (eid.endsWith("_close_lid")) entities.close_lid = eid;
        else if (eid.endsWith("_reset_desiccant")) entities.reset_desiccant = eid;
        else if (eid.endsWith("_feed")) entities.feed = eid;
      } else if (domain === "number") {
        if (eid.endsWith("_manual_feed_portions")) entities.manual_feed_portions = eid;
        else if (eid.endsWith("_grams_per_portion")) entities.grams_per_portion = eid;
        else if (eid.endsWith("_set_food_remaining")) entities.set_food_remaining = eid;
        else if (eid.endsWith("_lid_close_delay")) entities.lid_close_delay = eid;
      } else if (domain === "select") {
        if (eid.endsWith("_lid_mode")) entities.lid_mode = eid;
        else if (eid.endsWith("_lid_close_speed")) entities.lid_close_speed = eid;
        else if (eid.endsWith("_meal_call_sound")) entities.meal_call_sound = eid;
        else if (eid.endsWith("_meal_call")) entities.meal_call = eid;
      } else if (domain === "switch") {
        if (eid.endsWith("_button_lockout")) entities.button_lockout = eid;
      } else if (domain === "binary_sensor") {
        if (eid.endsWith("_online")) entities.online = eid;
        else if (eid.endsWith("_battery_backup")) entities.battery_backup = eid;
        else if (eid.endsWith("_battery_charging")) entities.battery_charging = eid;
        else if (eid.endsWith("_low_food")) entities.low_food = eid;
        else if (eid.endsWith("_lid")) entities.lid = eid;
      } else if (domain === "sensor") {
        if (eid.endsWith("_today_s_dispensed_portions")) entities.today_portions = eid;
        else if (eid.endsWith("_today_s_food_dispensed")) entities.today_food = eid;
        else if (eid.endsWith("_today_s_events")) entities.today_events = eid;
        else if (eid.endsWith("_desiccant_expiry")) entities.desiccant = eid;
        else if (eid.endsWith("_food_remaining")) entities.food_remaining = eid;
        else if (eid.endsWith("_battery")) entities.battery = eid;
        else if (eid.endsWith("_left_bowl_eating_count")) entities.left_eating_count = eid;
        else if (eid.endsWith("_left_bowl_eating_duration")) entities.left_eating_duration = eid;
        else if (eid.endsWith("_right_bowl_eating_count")) entities.right_eating_count = eid;
        else if (eid.endsWith("_right_bowl_eating_duration")) entities.right_eating_duration = eid;
        else if (eid.endsWith("_last_meal_duration")) entities.last_meal = eid;
        else if (eid.endsWith("_last_scheduled_feed")) entities.last_scheduled_feed = eid;
        else if (eid.endsWith("_last_manual_feed")) entities.last_manual_feed = eid;
        else if (eid.endsWith("_eating_count")) entities.eating_count = eid;
        else if (eid.endsWith("_eating_duration")) entities.eating_duration = eid;
      }
    }

    const schedules = Array.from(scheduleMap.values()).sort((a, b) => a.slot - b.slot);
    return { device, deviceId, entities, schedules };
  }

  _buildStateSignature(resolved) {
    if (!this._hass?.states) return "";
    const openSig = Array.from(this._sectionOpen.entries())
      .map(([k, v]) => `${k}:${v}`)
      .join(",");
    const parts = [
      resolved.deviceId,
      JSON.stringify(this._config),
      openSig,
      String(this._activeModal),
      String(this._feedModalPortions),
      String(this._modalShowInactive),
      String(this._editingSlot),
      JSON.stringify(this._draft),
      String(this._confirmFeedPending),
      String(this._confirmDesiccantPending),
    ];
    if (this._config.avatar_entity) {
      const avSt = this._stateObj(this._config.avatar_entity);
      parts.push(`av:${avSt?.attributes?.entity_picture || ""}`);
    }
    for (const eid of Object.values(resolved.entities)) {
      const st = this._hass.states[eid];
      parts.push(st ? `${eid}:${st.state}:${st.last_updated}` : `${eid}:missing`);
    }
    for (const s of resolved.schedules) {
      for (const k of ["enabled", "portions", "time"]) {
        const eid = s[k];
        if (!eid) continue;
        const st = this._hass.states[eid];
        const days = st?.attributes?.days ? st.attributes.days.join(",") : "";
        parts.push(st ? `${eid}:${st.state}:${days}` : `${eid}:missing`);
      }
    }
    return parts.join("|");
  }

  _stateObj(eid) {
    return eid && this._hass?.states ? this._hass.states[eid] || null : null;
  }

  _callService(domain, service, data) {
    if (!this._hass) return Promise.resolve();
    return this._hass.callService(domain, service, data);
  }

  _openMoreInfo(entityId) {
    if (!entityId) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId },
      })
    );
  }

  _getGramsMultiplier(entities) {
    const gpp = this._stateObj(entities.grams_per_portion);
    const val = gpp ? Number(gpp.state) : NaN;
    return Number.isFinite(val) && val > 0 ? val : null;
  }

  _formatPortionLabel(portions, gramsPerPortion) {
    const p = Number(portions) || 0;
    const base = `${p} ${p === 1 ? "portion" : "portions"}`;
    if (this._config.show_grams && gramsPerPortion !== null) {
      const grams = Math.round(p * gramsPerPortion * 10) / 10;
      return `${base} · ${grams}g`;
    }
    return base;
  }

  _resolveAvatarUrl() {
    const direct = (this._config.avatar || "").trim();
    if (direct) return direct;
    if (this._config.avatar_entity) {
      const st = this._stateObj(this._config.avatar_entity);
      const pic = st?.attributes?.entity_picture;
      if (pic) return String(pic);
    }
    return "";
  }

  _computeMealScheduleSummary(schedules) {
    const todayKey = getTodayWeekdayKey();
    const todayMeals = [];
    let plannedTotal = 0;
    let nextSlot = null;
    let bestMins = Infinity;

    for (const s of schedules) {
      const enSt = this._stateObj(s.enabled);
      if (!enSt || enSt.state !== "on") continue;
      const tSt = this._stateObj(s.time);
      const pSt = this._stateObj(s.portions);
      const timeRaw = tSt?.state || "00:00:00";
      const portions = Math.max(1, Math.round(Number(pSt?.state) || 1));
      const days = Array.isArray(enSt.attributes?.days) ? enSt.attributes.days : null;

      const nextMins = minutesUntilNextOccurrence(timeRaw, days);
      if (nextMins !== null && nextMins < bestMins) {
        bestMins = nextMins;
        nextSlot = { slot: s.slot, timeRaw, portions, nextMins };
      }

      if (!days || days.length === 0 || days.includes(todayKey)) {
        todayMeals.push({ slot: s.slot, timeRaw, portions });
        plannedTotal += portions;
      }
    }

    todayMeals.sort((a, b) => a.timeRaw.localeCompare(b.timeRaw) || a.slot - b.slot);
    return { todayMeals, plannedTotal, nextSlot };
  }

  _hasAnySettings(entities) {
    return Boolean(
      entities.lid_mode ||
        entities.lid_close_speed ||
        entities.lid_close_delay ||
        entities.meal_call ||
        entities.meal_call_sound ||
        entities.grams_per_portion ||
        entities.set_food_remaining ||
        entities.button_lockout ||
        entities.reset_desiccant
    );
  }

  _openModal(type, resolved) {
    this._activeModal = type;
    if (type === "feed") {
      const st = this._stateObj(resolved?.entities?.manual_feed_portions);
      const min = Number(st?.attributes?.min ?? 1);
      const max = Number(st?.attributes?.max ?? 9);
      const cur = Math.round(Number(st?.state) || 1);
      this._feedModalPortions = Math.max(min, Math.min(max, cur));
      clearTimeout(this._confirmFeedTimer);
      this._confirmFeedPending = false;
    } else if (type === "schedule") {
      this._modalShowInactive = Boolean(this._config.show_disabled_schedules);
    }
    this._render(resolved);
  }

  _closeModal(resolved = null) {
    this._activeModal = null;
    this._editingSlot = null;
    this._draft = null;
    clearTimeout(this._confirmFeedTimer);
    this._confirmFeedPending = false;
    clearTimeout(this._confirmDesiccantTimer);
    this._confirmDesiccantPending = false;
    this._render(resolved);
  }

  _renderHeader(device, entities) {
    if (!this._config.show_header) return "";
    const title =
      this._config.title ||
      device?.name_by_user ||
      device?.name ||
      "HGSmart Pet Feeder";

    const avatarUrl = this._resolveAvatarUrl();
    const fallbackIcon = this._config.icon || "mdi:cat";
    const avatarHtml = avatarUrl
      ? `<div class="avatar-wrap">
           <img class="avatar-img" src="${escapeHtml(avatarUrl)}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" />
           <div class="avatar-fallback" style="display:none"><ha-icon icon="${escapeHtml(fallbackIcon)}"></ha-icon></div>
         </div>`
      : `<div class="avatar-wrap">
           <div class="avatar-fallback"><ha-icon icon="${escapeHtml(fallbackIcon)}"></ha-icon></div>
         </div>`;

    const statusTokens = [];
    const lowFoodSt = this._stateObj(entities.low_food);
    if (lowFoodSt && lowFoodSt.state !== "unavailable" && lowFoodSt.state !== "unknown") {
      const isLow = lowFoodSt.state === "on";
      statusTokens.push(
        `<button type="button" class="st-token ${isLow ? "st-danger" : ""}" data-more-info="${escapeHtml(entities.low_food)}">${
          isLow ? "Low Food" : "Food OK"
        }</button>`
      );
    } else {
      const remSt = this._stateObj(entities.food_remaining);
      if (remSt && remSt.state !== "unavailable" && remSt.state !== "unknown") {
        statusTokens.push(
          `<button type="button" class="st-token" data-more-info="${escapeHtml(entities.food_remaining)}">Food ${escapeHtml(remSt.state)}%</button>`
        );
      }
    }

    const lidSt = this._stateObj(entities.lid);
    if (lidSt && lidSt.state !== "unavailable" && lidSt.state !== "unknown") {
      const isOpen = lidSt.state === "on";
      statusTokens.push(
        `<button type="button" class="st-token ${isOpen ? "st-accent" : ""}" data-more-info="${escapeHtml(entities.lid)}">${
          isOpen ? "Lid Open" : "Lid Closed"
        }</button>`
      );
    }

    const batSt = this._stateObj(entities.battery);
    const batChg = this._stateObj(entities.battery_charging);
    if (batSt && batSt.state !== "unavailable" && batSt.state !== "unknown") {
      const chg = batChg?.state === "on" ? "⚡" : "";
      statusTokens.push(
        `<button type="button" class="st-token" data-more-info="${escapeHtml(entities.battery)}">${chg}${escapeHtml(batSt.state)}%</button>`
      );
    }

    const desSt = this._stateObj(entities.desiccant);
    if (desSt && desSt.state !== "unavailable" && desSt.state !== "unknown" && Number(desSt.state) > 0) {
      statusTokens.push(
        `<button type="button" class="st-token" data-more-info="${escapeHtml(entities.desiccant)}">Desiccant ${escapeHtml(desSt.state)}d</button>`
      );
    }

    const onlineSt = this._stateObj(entities.online);
    if (onlineSt) {
      const isOnline = onlineSt.state === "on";
      statusTokens.push(
        `<button type="button" class="st-token ${isOnline ? "" : "st-danger"}" data-more-info="${escapeHtml(entities.online)}">
          <span class="dot ${isOnline ? "dot-ok" : "dot-off"}"></span>${isOnline ? "Online" : "Offline"}
        </button>`
      );
    }

    const gearBtn = this._hasAnySettings(entities)
      ? `<button type="button" class="icon-btn ${this._activeModal === "settings" ? "icon-btn-active" : ""}" data-action="open-modal" data-modal="settings" title="Device Settings">
          <ha-icon icon="mdi:cog"></ha-icon>
        </button>`
      : "";

    return `
      <div class="header">
        <div class="header-left">
          ${avatarHtml}
          <div class="header-text">
            <div class="title">${escapeHtml(title)}</div>
            ${
              statusTokens.length
                ? `<div class="status-line">${statusTokens.join('<span class="sep">·</span>')}</div>`
                : ""
            }
          </div>
        </div>
        ${gearBtn}
      </div>
    `;
  }

  _renderSectionWrapper(sec, { title, titleEntityId = "", summary = "", actionsHtml = "", showTitleWhenFixed = true, bodyHtml }) {
    if (!bodyHtml) return "";
    const isOpen = this._isSectionOpen(sec);
    const titleHtml = titleEntityId
      ? `<button type="button" class="link-btn sec-title" data-more-info="${escapeHtml(titleEntityId)}">${escapeHtml(title)}</button>`
      : `<span class="sec-title">${escapeHtml(title)}</span>`;

    if (sec.collapsible) {
      return `
        <div class="section">
          <div class="sec-head ${isOpen ? "" : "sec-head-collapsed"}">
            <button type="button" class="accordion-btn" data-action="toggle-section" data-section="${escapeHtml(sec.id)}" aria-expanded="${isOpen}">
              <span class="sec-title">${escapeHtml(title)}</span>
              ${summary ? `<span class="summary-pill">${escapeHtml(summary)}</span>` : ""}
              <ha-icon class="chev" icon="${isOpen ? "mdi:chevron-up" : "mdi:chevron-down"}"></ha-icon>
            </button>
            ${actionsHtml ? `<div class="sec-actions">${actionsHtml}</div>` : ""}
          </div>
          ${isOpen ? `<div class="sec-body">${bodyHtml}</div>` : ""}
        </div>
      `;
    }

    const headerRow =
      showTitleWhenFixed || actionsHtml
        ? `<div class="sec-head">${showTitleWhenFixed ? titleHtml : "<span></span>"}${
            actionsHtml ? `<div class="sec-actions">${actionsHtml}</div>` : ""
          }</div>`
        : "";

    return `
      <div class="section">
        ${headerRow}
        ${bodyHtml}
      </div>
    `;
  }

  _renderMealProgress(sec, entities, schedules) {
    const todayPortionsSt = this._stateObj(entities.today_portions);
    const todayFoodSt = this._stateObj(entities.today_food);
    if (!todayPortionsSt && !schedules.length) return "";

    const dispensed = todayPortionsSt ? Math.max(0, Number(todayPortionsSt.state) || 0) : 0;
    const { todayMeals, plannedTotal, nextSlot } = this._computeMealScheduleSummary(schedules);
    const gpp = this._getGramsMultiplier(entities);
    const use24h = Boolean(this._config.use_24h_time);

    let barHtml = "";
    if (this._config.segmented_progress_bar && todayMeals.length > 0 && plannedTotal > 0) {
      let remaining = dispensed;
      const colSpec = todayMeals.map((m) => `${m.portions}fr`).join(" ");
      const segsHtml = todayMeals
        .map((m) => {
          const filledPortions = Math.max(0, Math.min(m.portions, remaining));
          remaining = Math.max(0, remaining - filledPortions);
          const fillPct = Math.round((filledPortions / m.portions) * 100);
          return `<div class="seg" title="${escapeHtml(formatTimeString(m.timeRaw, use24h))} · ${m.portions}p"><div class="seg-fill" style="width:${fillPct}%"></div></div>`;
        })
        .join("");
      barHtml = `<div class="seg-bar" style="grid-template-columns:${colSpec}">${segsHtml}</div>`;
    } else {
      const pct = plannedTotal > 0
        ? Math.min(100, Math.round((dispensed / plannedTotal) * 100))
        : dispensed > 0
        ? 100
        : 0;
      const barTitle = plannedTotal > 0
        ? `${dispensed} / ${plannedTotal} portions (${pct}%)`
        : `${dispensed} portions`;
      barHtml = `<div class="seg-bar" style="grid-template-columns:1fr"><div class="seg" title="${escapeHtml(barTitle)}"><div class="seg-fill" style="width:${pct}%"></div></div></div>`;
    }

    const dispensedG =
      todayFoodSt && !Number.isNaN(Number(todayFoodSt.state))
        ? Math.round(Number(todayFoodSt.state) * 10) / 10
        : gpp !== null
        ? Math.round(dispensed * gpp * 10) / 10
        : null;
    const plannedG =
      plannedTotal > 0 && gpp !== null ? Math.round(plannedTotal * gpp * 10) / 10 : null;

    const kpis = [];
    if (todayPortionsSt) {
      kpis.push(`
        <button type="button" class="kpi" data-more-info="${escapeHtml(entities.today_portions)}">
          <div class="kpi-val">
            <span class="kpi-main">${dispensed}</span>${
              plannedTotal > 0 ? `<span class="kpi-sub">/${plannedTotal}</span>` : ""
            }
          </div>
          <div class="kpi-lbl">Portions</div>
        </button>
      `);
    }

    if (this._config.show_grams && dispensedG !== null) {
      const foodEid = entities.today_food || entities.today_portions;
      kpis.push(`
        <button type="button" class="kpi" data-more-info="${escapeHtml(foodEid)}">
          <div class="kpi-val">
            <span class="kpi-main">${dispensedG}g</span>${
              plannedG !== null ? `<span class="kpi-sub">/${plannedG}g</span>` : ""
            }
          </div>
          <div class="kpi-lbl">Grams</div>
        </button>
      `);
    }

    const nextTimeStr = nextSlot ? formatTimeString(nextSlot.timeRaw, use24h) : "—";
    const nextLbl = nextSlot ? `Next · ${formatCountdown(nextSlot.nextMins)}` : "Next Meal";
    kpis.push(`
      <button type="button" class="kpi" data-action="open-modal" data-modal="schedule" title="Open Feeding Plan">
        <div class="kpi-val"><span class="kpi-main">${escapeHtml(nextTimeStr)}</span></div>
        <div class="kpi-lbl">${escapeHtml(nextLbl)}</div>
      </button>
    `);

    const bodyHtml = `
      <div class="meal-progress-wrap">
        ${barHtml}
        <div class="kpi-grid">${kpis.join("")}</div>
      </div>
    `;

    const summary = plannedTotal > 0 ? `${dispensed}/${plannedTotal} · Next ${nextTimeStr}` : `${dispensed} portions`;
    return this._renderSectionWrapper(sec, {
      title: "Daily Progress",
      summary,
      showTitleWhenFixed: false,
      bodyHtml,
    });
  }

  _renderEatingStats(sec, entities) {
    const countSt = this._stateObj(entities.eating_count);
    const durSt = this._stateObj(entities.eating_duration);
    const leftCount = this._stateObj(entities.left_eating_count);
    const leftDur = this._stateObj(entities.left_eating_duration);
    const rightCount = this._stateObj(entities.right_eating_count);
    const rightDur = this._stateObj(entities.right_eating_duration);
    const lastMealSt = this._stateObj(entities.last_meal);
    const lastSchedSt = this._stateObj(entities.last_scheduled_feed);
    const lastManualSt = this._stateObj(entities.last_manual_feed);

    const isDualBowl = Boolean(leftCount || rightCount);
    const cardsHtml = [];

    if (isDualBowl) {
      if (leftCount || leftDur) {
        cardsHtml.push(`
          <div class="bowl-card bowl-left">
            <span class="bowl-badge">L</span>
            <button type="button" class="bowl-metric" data-more-info="${escapeHtml(entities.left_eating_count || "")}">
              <span class="bowl-lbl">Today's Eating</span>
              <span class="bowl-val">${escapeHtml(leftCount?.state || "0")} <small>times</small></span>
            </button>
            <button type="button" class="bowl-metric" data-more-info="${escapeHtml(entities.left_eating_duration || "")}">
              <span class="bowl-lbl">Total Duration</span>
              <span class="bowl-val">${escapeHtml(formatDurationSeconds(leftDur?.state || 0))}</span>
            </button>
          </div>
        `);
      }
      if (rightCount || rightDur) {
        cardsHtml.push(`
          <div class="bowl-card bowl-right">
            <span class="bowl-badge">R</span>
            <button type="button" class="bowl-metric" data-more-info="${escapeHtml(entities.right_eating_count || "")}">
              <span class="bowl-lbl">Today's Eating</span>
              <span class="bowl-val">${escapeHtml(rightCount?.state || "0")} <small>times</small></span>
            </button>
            <button type="button" class="bowl-metric" data-more-info="${escapeHtml(entities.right_eating_duration || "")}">
              <span class="bowl-lbl">Total Duration</span>
              <span class="bowl-val">${escapeHtml(formatDurationSeconds(rightDur?.state || 0))}</span>
            </button>
          </div>
        `);
      }
    } else if (countSt || durSt) {
      const durLabel = entities.lid ? "Avg Duration" : "Eating Time";
      cardsHtml.push(`
        <div class="eat-banner">
          ${
            countSt && countSt.state !== "unavailable"
              ? `<button type="button" class="eat-col" data-more-info="${escapeHtml(entities.eating_count)}">
                   <span class="eat-num">${escapeHtml(countSt.state)} <small>times</small></span>
                   <span class="eat-lbl">Today's Eating</span>
                 </button>`
              : ""
          }
          ${
            durSt && durSt.state !== "unavailable"
              ? `<button type="button" class="eat-col" data-more-info="${escapeHtml(entities.eating_duration)}">
                   <span class="eat-num">${escapeHtml(formatDurationSeconds(durSt.state))}</span>
                   <span class="eat-lbl">${escapeHtml(durLabel)}</span>
                 </button>`
              : ""
          }
        </div>
      `);
    }

    const lastChips = [];
    if (lastMealSt && lastMealSt.state !== "unavailable" && lastMealSt.state !== "unknown") {
      lastChips.push(
        `<button type="button" class="mini-stat" data-more-info="${escapeHtml(entities.last_meal)}">Last Meal: <strong>${escapeHtml(
          formatDurationSeconds(lastMealSt.state)
        )}</strong></button>`
      );
    }
    if (lastSchedSt && lastSchedSt.state !== "unavailable" && lastSchedSt.state !== "unknown") {
      lastChips.push(
        `<button type="button" class="mini-stat" data-more-info="${escapeHtml(entities.last_scheduled_feed)}">Scheduled: <strong>${escapeHtml(
          formatRelativeTime(lastSchedSt.state)
        )}</strong></button>`
      );
    }
    if (lastManualSt && lastManualSt.state !== "unavailable" && lastManualSt.state !== "unknown") {
      lastChips.push(
        `<button type="button" class="mini-stat" data-more-info="${escapeHtml(entities.last_manual_feed)}">Manual: <strong>${escapeHtml(
          formatRelativeTime(lastManualSt.state)
        )}</strong></button>`
      );
    }

    if (!cardsHtml.length && !lastChips.length) return "";
    const summaryParts = [];
    if (countSt && countSt.state !== "unavailable") summaryParts.push(`${countSt.state} times`);
    if (durSt && durSt.state !== "unavailable") summaryParts.push(formatDurationSeconds(durSt.state));

    const bodyHtml = `
      <div class="eat-wrap">
        ${cardsHtml.join("")}
        ${lastChips.length ? `<div class="mini-stats">${lastChips.join("")}</div>` : ""}
      </div>
    `;

    return this._renderSectionWrapper(sec, {
      title: "Eating Stats",
      summary: summaryParts.join(" · "),
      showTitleWhenFixed: false,
      bodyHtml,
    });
  }

  _buildSchedulesListHtml(entities, schedules, showInactive) {
    const gpp = this._getGramsMultiplier(entities);
    const use24h = Boolean(this._config.use_24h_time);

    const enriched = schedules.map((s) => {
      const enSt = this._stateObj(s.enabled);
      const pSt = this._stateObj(s.portions);
      const tSt = this._stateObj(s.time);
      const enabled = enSt?.state === "on";
      const timeRaw = tSt?.state || "00:00:00";
      const portions = Number(pSt?.state) || 1;
      const maxPortions = Number(pSt?.attributes?.max ?? 9);
      const days = Array.isArray(enSt?.attributes?.days) ? enSt.attributes.days : null;
      const nextMins = enabled ? minutesUntilNextOccurrence(timeRaw, days) : null;
      return {
        ...s,
        enabledEid: s.enabled,
        enabled,
        timeRaw,
        portions,
        maxPortions,
        days,
        nextMins,
      };
    });

    const sorted = [...enriched].sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      return a.timeRaw.localeCompare(b.timeRaw) || a.slot - b.slot;
    });

    let nextSlot = null;
    let bestMins = Infinity;
    for (const item of sorted) {
      if (item.nextMins !== null && item.nextMins < bestMins) {
        bestMins = item.nextMins;
        nextSlot = item.slot;
      }
    }

    const activeCount = enriched.filter((x) => x.enabled).length;
    const visible = sorted.filter(
      (item) => showInactive || item.enabled || this._editingSlot === item.slot
    );
    const hiddenDisabled = sorted.filter((item) => !item.enabled && this._editingSlot !== item.slot);
    const nextAddSlot = enriched.find((item) => !item.enabled)?.slot ?? null;

    const rowsHtml = visible
      .map((item) => {
        const isNext = item.slot === nextSlot;
        const isEditing = this._editingSlot === item.slot;
        const daysHtml = item.days
          ? `<div class="weekday-pills">${WEEKDAYS.map(
              (d, idx) =>
                `<span class="day-pill ${item.days.includes(d) ? "day-on" : ""}">${WEEKDAY_SHORT[idx]}</span>`
            ).join("")}</div>`
          : "";
        const nextBadge = isNext
          ? `<span class="next-badge">Next · ${escapeHtml(formatCountdown(bestMins))}</span>`
          : "";

        let editorHtml = "";
        if (isEditing && this._draft && this._draft.slot === item.slot) {
          const draftDaysHtml = item.days
            ? `<div class="edit-row">
                <span class="edit-label">Days</span>
                <div class="edit-days">
                  ${WEEKDAYS.map((d, idx) => {
                    const active = this._draft.days.includes(d);
                    return `<button type="button" class="day-toggle ${active ? "day-on" : ""}" data-action="draft-day" data-day="${d}">${WEEKDAY_SHORT[idx]}</button>`;
                  }).join("")}
                </div>
              </div>`
            : "";

          editorHtml = `
            <div class="sched-editor">
              <div class="edit-grid">
                <label class="edit-field">
                  <span class="edit-label">Time</span>
                  <input type="time" class="edit-input" data-draft="time" value="${escapeHtml(this._draft.time)}" />
                </label>
                <label class="edit-field">
                  <span class="edit-label">Portions (1–${item.maxPortions})</span>
                  <input type="number" class="edit-input" data-draft="portions" min="1" max="${item.maxPortions}" step="1" value="${escapeHtml(this._draft.portions)}" />
                </label>
              </div>
              ${draftDaysHtml}
              <div class="edit-actions">
                <button type="button" class="ghost-btn" data-action="cancel-edit">Cancel</button>
                <button type="button" class="primary-btn compact-btn" data-action="save-edit" data-slot="${item.slot}">Save</button>
              </div>
            </div>
          `;
        }

        return `
          <div class="sched-item ${item.enabled ? "" : "sched-off"} ${isNext ? "sched-next" : ""}">
            <div class="sched-row">
              <button type="button" class="sched-main" data-action="open-edit" data-slot="${item.slot}">
                <div class="sched-time-wrap">
                  <span class="sched-time">${escapeHtml(formatTimeString(item.timeRaw, use24h))}</span>
                  ${nextBadge}
                </div>
                <div class="sched-meta">
                  <span>${escapeHtml(this._formatPortionLabel(item.portions, gpp))}</span>
                  ${daysHtml}
                </div>
              </button>
              <label class="switch" title="Enable/Disable schedule ${item.slot}">
                <input type="checkbox" data-action="toggle-schedule" data-switch="${escapeHtml(item.enabledEid || "")}" ${item.enabled ? "checked" : ""} />
                <span class="slider"></span>
              </label>
            </div>
            ${editorHtml}
          </div>
        `;
      })
      .join("");

    const emptyNotice =
      !visible.length
        ? `<div class="empty-msg">No active meal schedules. Click <strong>+ Add</strong> to configure one.</div>`
        : "";

    return {
      listHtml: `<div class="sched-list">${rowsHtml}${emptyNotice}</div>`,
      activeCount,
      hiddenCount: hiddenDisabled.length,
      nextAddSlot,
      summary: nextSlot !== null ? `${activeCount} active · ${formatCountdown(bestMins)}` : `${activeCount} active`,
    };
  }

  _renderSchedules(sec, entities, schedules) {
    if (!schedules.length) return "";
    const built = this._buildSchedulesListHtml(
      entities,
      schedules,
      Boolean(this._config.show_disabled_schedules)
    );
    const actionsHtml = [
      built.hiddenCount ? `<span class="micro-note">${built.hiddenCount} off</span>` : "",
      built.nextAddSlot !== null
        ? `<button type="button" class="chip-btn" data-action="add-schedule" data-slot="${built.nextAddSlot}">+ Add</button>`
        : "",
    ].join("");

    return this._renderSectionWrapper(sec, {
      title: "Feeding Schedule",
      summary: built.summary,
      actionsHtml,
      bodyHtml: built.listHtml,
    });
  }

  _renderActivityLog(sec, entities) {
    if (!entities.today_events) return "";
    const evSt = this._stateObj(entities.today_events);
    if (!evSt) return "";
    const rawEvents = Array.isArray(evSt.attributes?.events) ? evSt.attributes.events : [];
    const limit = Math.max(1, Number(this._config.activity_log_limit) || 8);
    const items = rawEvents.slice(0, limit);
    const use24h = Boolean(this._config.use_24h_time);

    const rows = items.map((ev) => {
      const code = String(ev.event || "");
      let badgeClass = "tl-eat";
      let icon = "mdi:silverware-fork-knife";
      if (code === "1_1") {
        badgeClass = "tl-sched";
        icon = "mdi:calendar-clock";
      } else if (code === "1_2") {
        badgeClass = "tl-manual";
        icon = "mdi:hand-pointing-down";
      } else if (code === "1_9") {
        badgeClass = "tl-left";
        icon = "mdi:alpha-l-circle";
      } else if (code === "1_10") {
        badgeClass = "tl-right";
        icon = "mdi:alpha-r-circle";
      }
      return `
        <div class="tl-row">
          <div class="tl-time">${escapeHtml(formatEventTime(ev.createTime, use24h))}</div>
          <div class="tl-rail">
            <span class="tl-dot ${badgeClass}"><ha-icon icon="${icon}"></ha-icon></span>
          </div>
          <div class="tl-desc">${escapeHtml(ev.eventDesc || code)}</div>
        </div>
      `;
    });

    const bodyHtml = rows.length
      ? `<div class="timeline">${rows.join("")}</div>`
      : `<div class="empty-msg">No events recorded yet today.</div>`;

    return this._renderSectionWrapper(sec, {
      title: "Activity",
      titleEntityId: entities.today_events,
      summary: `${rawEvents.length} events`,
      bodyHtml,
    });
  }

  _renderQuickActions(sec, entities, schedules) {
    const buttons = [];

    if (entities.feed) {
      buttons.push(`
        <button type="button" class="qa-btn qa-amber" data-action="open-modal" data-modal="feed">
          <ha-icon icon="mdi:bowl-mix"></ha-icon>
          <span>Extra Feed</span>
        </button>
      `);
    }

    if (schedules.length) {
      buttons.push(`
        <button type="button" class="qa-btn qa-teal" data-action="open-modal" data-modal="schedule">
          <ha-icon icon="mdi:calendar-check"></ha-icon>
          <span>Feeding Plan</span>
        </button>
      `);
    }

    if (entities.open_lid || entities.close_lid) {
      const lidSt = this._stateObj(entities.lid);
      const isOpen = lidSt?.state === "on";
      const targetBtn = isOpen ? entities.close_lid || entities.open_lid : entities.open_lid || entities.close_lid;
      const label = isOpen ? "Close Lid" : "Open Lid";
      const icon = isOpen ? "mdi:door-closed" : "mdi:door-open";
      buttons.push(`
        <button type="button" class="qa-btn qa-blue" data-action="press-button" data-entity="${escapeHtml(targetBtn)}">
          <ha-icon icon="${icon}"></ha-icon>
          <span>${label}</span>
        </button>
      `);
    }

    if (!buttons.length) return "";
    return this._renderSectionWrapper(sec, {
      title: "Quick Actions",
      showTitleWhenFixed: false,
      bodyHtml: `<div class="qa-bar">${buttons.join("")}</div>`,
    });
  }

  _renderExtraFeedModal(device, entities) {
    const portionsSt = this._stateObj(entities.manual_feed_portions);
    const feedSt = this._stateObj(entities.feed);
    const min = Number(portionsSt?.attributes?.min ?? 1);
    const max = Number(portionsSt?.attributes?.max ?? 9);
    const val = Math.max(min, Math.min(max, Number(this._feedModalPortions) || 1));
    const gpp = this._getGramsMultiplier(entities);
    const gramsNote =
      this._config.show_grams && gpp !== null
        ? `${Math.round(val * gpp * 10) / 10}g`
        : "";
    const lastFed = feedSt ? formatRelativeTime(feedSt.last_changed) : "—";
    const presets = [...new Set([1, 2, 3, max])].filter((n) => n >= min && n <= max);
    const feederName = this._config.title || device?.name_by_user || device?.name || "Feeder";
    const dispenseLabel = this._confirmFeedPending
      ? `Tap to Confirm (${val} ${val === 1 ? "portion" : "portions"})`
      : `Dispense ${val} ${val === 1 ? "Portion" : "Portions"}`;

    return `
      <div class="modal-head">
        <div>
          <div class="modal-title">Extra Feed</div>
          <div class="modal-sub">${escapeHtml(feederName)} · Max ${max} portions</div>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
      <div class="feed-modal-body">
        <div class="modal-stepper">
          <button type="button" class="step-btn big-step" data-action="modal-step-feed" data-delta="-1" ${
            val <= min ? "disabled" : ""
          }>−</button>
          <div class="modal-step-center">
            <div class="modal-step-num">${val}</div>
            <div class="modal-step-unit">${val === 1 ? "portion" : "portions"}${
              gramsNote ? ` · ${escapeHtml(gramsNote)}` : ""
            }</div>
          </div>
          <button type="button" class="step-btn big-step" data-action="modal-step-feed" data-delta="1" ${
            val >= max ? "disabled" : ""
          }>+</button>
        </div>
        <div class="preset-row">
          ${presets
            .map(
              (n) =>
                `<button type="button" class="preset-btn ${n === val ? "preset-active" : ""}" data-action="modal-preset-feed" data-val="${n}">${n}${
                  n === max ? " (max)" : ""
                }</button>`
            )
            .join("")}
        </div>
        ${lastFed !== "—" ? `<div class="micro-note" style="text-align:center">Last manual trigger ${escapeHtml(lastFed)}</div>` : ""}
      </div>
      <div class="modal-foot">
        <button type="button" class="ghost-btn" data-action="close-modal">Cancel</button>
        <button type="button" class="primary-btn ${this._confirmFeedPending ? "btn-warn" : ""}" data-action="modal-dispense">
          <ha-icon icon="mdi:food-drumstick"></ha-icon>
          <span>${escapeHtml(dispenseLabel)}</span>
        </button>
      </div>
    `;
  }

  _renderScheduleModal(entities, schedules) {
    const built = this._buildSchedulesListHtml(entities, schedules, this._modalShowInactive);
    return `
      <div class="modal-head">
        <div>
          <div class="modal-title">Feeding Plan</div>
          <div class="modal-sub">${escapeHtml(built.summary)}</div>
        </div>
        <div class="sec-actions">
          ${
            built.nextAddSlot !== null
              ? `<button type="button" class="chip-btn" data-action="add-schedule" data-slot="${built.nextAddSlot}">+ Add</button>`
              : ""
          }
          <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
        </div>
      </div>
      <label class="modal-filter">
        <input type="checkbox" data-action="toggle-modal-inactive" ${this._modalShowInactive ? "checked" : ""} />
        <span>Show inactive schedule slots (${built.hiddenCount})</span>
      </label>
      <div class="modal-scroll">${built.listHtml}</div>
    `;
  }

  _renderSettingsModal(entities) {
    const groups = [];

    const lidControls = [];
    const modeSt = this._stateObj(entities.lid_mode);
    const speedSt = this._stateObj(entities.lid_close_speed);
    const delaySt = this._stateObj(entities.lid_close_delay);
    const isAlwaysOpen = modeSt?.state === "Always Open";

    if (modeSt) {
      const opts = modeSt.attributes?.options || [];
      lidControls.push(`
        <label class="ctrl-field">
          <span class="ctrl-label">Lid Mode</span>
          <select class="ctrl-select" data-action="select-option" data-entity="${escapeHtml(entities.lid_mode)}">
            ${opts
              .map(
                (o) =>
                  `<option value="${escapeHtml(o)}" ${o === modeSt.state ? "selected" : ""}>${escapeHtml(o)}</option>`
              )
              .join("")}
          </select>
        </label>
      `);
    }
    if (speedSt && !isAlwaysOpen) {
      const opts = speedSt.attributes?.options || [];
      lidControls.push(`
        <label class="ctrl-field">
          <span class="ctrl-label">Lid Close Speed</span>
          <select class="ctrl-select" data-action="select-option" data-entity="${escapeHtml(entities.lid_close_speed)}">
            ${opts
              .map(
                (o) =>
                  `<option value="${escapeHtml(o)}" ${o === speedSt.state ? "selected" : ""}>${escapeHtml(o)}</option>`
              )
              .join("")}
          </select>
        </label>
      `);
    }
    if (delaySt && !isAlwaysOpen) {
      lidControls.push(`
        <label class="ctrl-field">
          <span class="ctrl-label">Lid Close Delay (s)</span>
          <input type="number" class="ctrl-input" data-action="set-number" data-entity="${escapeHtml(entities.lid_close_delay)}" min="${delaySt.attributes?.min ?? 1}" max="${delaySt.attributes?.max ?? 15}" step="1" value="${escapeHtml(delaySt.state)}" />
        </label>
      `);
    }
    if (lidControls.length) {
      groups.push(`
        <div class="settings-group">
          <div class="settings-group-title">RFID Lid Configuration</div>
          <div class="ctrl-grid">${lidControls.join("")}</div>
        </div>
      `);
    }

    const feedConfigControls = [];
    const mealCallEid = entities.meal_call || entities.meal_call_sound;
    if (mealCallEid) {
      const st = this._stateObj(mealCallEid);
      if (st) {
        const opts = st.attributes?.options || [];
        feedConfigControls.push(`
          <label class="ctrl-field">
            <span class="ctrl-label">Meal Call</span>
            <select class="ctrl-select" data-action="select-option" data-entity="${escapeHtml(mealCallEid)}">
              ${opts
                .map(
                  (o) =>
                    `<option value="${escapeHtml(o)}" ${o === st.state ? "selected" : ""}>${escapeHtml(o)}</option>`
                )
                .join("")}
            </select>
          </label>
        `);
      }
    }
    if (entities.grams_per_portion) {
      const st = this._stateObj(entities.grams_per_portion);
      if (st) {
        feedConfigControls.push(`
          <label class="ctrl-field">
            <span class="ctrl-label">Grams per Portion (g)</span>
            <input type="number" class="ctrl-input" data-action="set-number" data-entity="${escapeHtml(entities.grams_per_portion)}" min="${st.attributes?.min ?? 0.1}" max="${st.attributes?.max ?? 100}" step="${st.attributes?.step ?? 0.1}" value="${escapeHtml(st.state)}" />
          </label>
        `);
      }
    }
    if (entities.set_food_remaining) {
      const st = this._stateObj(entities.set_food_remaining);
      if (st && st.state !== "unavailable") {
        feedConfigControls.push(`
          <label class="ctrl-field">
            <span class="ctrl-label">Food Remaining (%)</span>
            <input type="number" class="ctrl-input" data-action="set-number" data-entity="${escapeHtml(entities.set_food_remaining)}" min="0" max="100" step="1" value="${escapeHtml(st.state)}" />
          </label>
        `);
      }
    }
    if (feedConfigControls.length) {
      groups.push(`
        <div class="settings-group">
          <div class="settings-group-title">Audio & Feeding Calibration</div>
          <div class="ctrl-grid">${feedConfigControls.join("")}</div>
        </div>
      `);
    }

    const hwRows = [];
    if (entities.button_lockout) {
      const st = this._stateObj(entities.button_lockout);
      if (st && st.state !== "unavailable") {
        hwRows.push(`
          <div class="toggle-row">
            <span>Physical Button Lockout</span>
            <label class="switch">
              <input type="checkbox" data-action="toggle-switch" data-entity="${escapeHtml(entities.button_lockout)}" ${st.state === "on" ? "checked" : ""} />
              <span class="slider"></span>
            </label>
          </div>
        `);
      }
    }
    if (entities.reset_desiccant) {
      const desSt = this._stateObj(entities.desiccant);
      const daysNote = desSt && desSt.state !== "unavailable" ? ` (${desSt.state}d left)` : "";
      const label = this._confirmDesiccantPending
        ? "Tap Again to Confirm Reset"
        : `Reset Desiccant Timer${daysNote}`;
      hwRows.push(`
        <button type="button" class="outline-btn ${this._confirmDesiccantPending ? "btn-warn" : ""}" data-action="reset-desiccant" data-entity="${escapeHtml(entities.reset_desiccant)}">
          <ha-icon icon="mdi:refresh"></ha-icon> ${escapeHtml(label)}
        </button>
      `);
    }
    if (hwRows.length) {
      groups.push(`
        <div class="settings-group">
          <div class="settings-group-title">Hardware & Maintenance</div>
          ${hwRows.join("")}
        </div>
      `);
    }

    return `
      <div class="modal-head">
        <div>
          <div class="modal-title">Device Settings</div>
          <div class="modal-sub">Configuration & calibration</div>
        </div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
      <div class="modal-scroll">${groups.join("")}</div>
    `;
  }

  _bindEvents(resolved) {
    const root = this.shadowRoot;
    if (!root) return;

    root.querySelectorAll("[data-more-info]").forEach((el) => {
      el.addEventListener("click", () => {
        this._openMoreInfo(el.getAttribute("data-more-info"));
      });
    });

    root.querySelectorAll('[data-action="open-modal"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        this._openModal(btn.getAttribute("data-modal"), resolved);
      });
    });

    root.querySelectorAll('[data-action="close-modal"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        this._closeModal(resolved);
      });
    });

    const dlg = root.getElementById("hg-dialog");
    if (dlg) {
      dlg.addEventListener("click", (ev) => {
        if (ev.target === dlg) {
          this._closeModal(resolved);
        }
      });
      dlg.addEventListener("cancel", (ev) => {
        ev.preventDefault();
        this._closeModal(resolved);
      });
    }

    root.querySelectorAll('[data-action="modal-step-feed"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        const st = this._stateObj(resolved.entities.manual_feed_portions);
        const min = Number(st?.attributes?.min ?? 1);
        const max = Number(st?.attributes?.max ?? 9);
        const delta = Number(btn.getAttribute("data-delta"));
        this._feedModalPortions = Math.max(min, Math.min(max, (this._feedModalPortions || 1) + delta));
        this._confirmFeedPending = false;
        this._render(resolved);
      });
    });

    root.querySelectorAll('[data-action="modal-preset-feed"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        this._feedModalPortions = Number(btn.getAttribute("data-val")) || 1;
        this._confirmFeedPending = false;
        this._render(resolved);
      });
    });

    const dispenseBtn = root.querySelector('[data-action="modal-dispense"]');
    if (dispenseBtn) {
      dispenseBtn.addEventListener("click", async () => {
        if (this._config.confirm_manual_feed && !this._confirmFeedPending) {
          this._confirmFeedPending = true;
          clearTimeout(this._confirmFeedTimer);
          this._confirmFeedTimer = setTimeout(() => {
            this._confirmFeedPending = false;
            this._render();
          }, 3500);
          this._render(resolved);
          return;
        }
        const portions = Number(this._feedModalPortions) || 1;
        this._closeModal(resolved);
        if (resolved.deviceId) {
          await this._callService("hgsmart", "feed", {
            device_id: resolved.deviceId,
            portions,
          });
        } else if (resolved.entities.feed) {
          if (resolved.entities.manual_feed_portions) {
            await this._callService("number", "set_value", {
              entity_id: resolved.entities.manual_feed_portions,
              value: portions,
            });
          }
          await this._callService("button", "press", {
            entity_id: resolved.entities.feed,
          });
        }
      });
    }

    const inactiveChk = root.querySelector('[data-action="toggle-modal-inactive"]');
    if (inactiveChk) {
      inactiveChk.addEventListener("change", () => {
        this._modalShowInactive = inactiveChk.checked;
        this._render(resolved);
      });
    }

    root.querySelectorAll('[data-action="toggle-section"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        const secId = btn.getAttribute("data-section");
        const sec = (this._sections || []).find((s) => s.id === secId);
        if (!sec) return;
        this._sectionOpen.set(secId, !this._isSectionOpen(sec));
        this._render(resolved);
      });
    });

    root.querySelectorAll('[data-action="press-button"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        this._callService("button", "press", { entity_id: btn.getAttribute("data-entity") });
      });
    });

    root.querySelectorAll('[data-action="select-option"]').forEach((sel) => {
      sel.addEventListener("change", () => {
        this._callService("select", "select_option", {
          entity_id: sel.getAttribute("data-entity"),
          option: sel.value,
        });
      });
    });

    root.querySelectorAll('[data-action="set-number"]').forEach((inp) => {
      inp.addEventListener("change", () => {
        const val = Number(inp.value);
        if (!Number.isNaN(val)) {
          this._callService("number", "set_value", {
            entity_id: inp.getAttribute("data-entity"),
            value: val,
          });
        }
      });
    });

    root.querySelectorAll('[data-action="toggle-switch"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        this._callService("switch", chk.checked ? "turn_on" : "turn_off", {
          entity_id: chk.getAttribute("data-entity"),
        });
      });
    });

    root.querySelectorAll('[data-action="toggle-schedule"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        const eid = chk.getAttribute("data-switch");
        if (eid) {
          this._callService("switch", chk.checked ? "turn_on" : "turn_off", { entity_id: eid });
        }
      });
    });

    root.querySelectorAll('[data-action="open-edit"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        const slot = Number(btn.getAttribute("data-slot"));
        if (this._editingSlot === slot) {
          this._editingSlot = null;
          this._draft = null;
        } else {
          this._startEditSlot(resolved, slot);
        }
        this._render(resolved);
      });
    });

    const addBtn = root.querySelector('[data-action="add-schedule"]');
    if (addBtn) {
      addBtn.addEventListener("click", async () => {
        const slot = Number(addBtn.getAttribute("data-slot"));
        const s = resolved.schedules.find((x) => x.slot === slot);
        if (this._activeModal !== "schedule") {
          this._sectionOpen.set("schedules", true);
        }
        if (s?.enabled) {
          await this._callService("switch", "turn_on", { entity_id: s.enabled });
        }
        this._startEditSlot(resolved, slot);
        this._render(resolved);
      });
    }

    root.querySelectorAll('[data-draft="time"]').forEach((inp) => {
      inp.addEventListener("input", () => {
        if (this._draft) this._draft.time = inp.value;
      });
    });

    root.querySelectorAll('[data-draft="portions"]').forEach((inp) => {
      inp.addEventListener("input", () => {
        if (this._draft) this._draft.portions = Number(inp.value) || 1;
      });
    });

    root.querySelectorAll('[data-action="draft-day"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!this._draft) return;
        const day = btn.getAttribute("data-day");
        const cur = new Set(this._draft.days || []);
        if (cur.has(day)) {
          if (cur.size > 1) cur.delete(day);
        } else {
          cur.add(day);
        }
        this._draft.days = WEEKDAYS.filter((d) => cur.has(d));
        this._render(resolved);
      });
    });

    const cancelBtn = root.querySelector('[data-action="cancel-edit"]');
    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        this._editingSlot = null;
        this._draft = null;
        this._render(resolved);
      });
    }

    const saveBtn = root.querySelector('[data-action="save-edit"]');
    if (saveBtn) {
      saveBtn.addEventListener("click", async () => {
        await this._saveEditSlot(resolved, Number(saveBtn.getAttribute("data-slot")));
      });
    }

    const resetBtn = root.querySelector('[data-action="reset-desiccant"]');
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        const eid = resetBtn.getAttribute("data-entity");
        if (!this._confirmDesiccantPending) {
          this._confirmDesiccantPending = true;
          clearTimeout(this._confirmDesiccantTimer);
          this._confirmDesiccantTimer = setTimeout(() => {
            this._confirmDesiccantPending = false;
            this._render();
          }, 3500);
          this._render();
          return;
        }
        clearTimeout(this._confirmDesiccantTimer);
        this._confirmDesiccantPending = false;
        this._callService("button", "press", { entity_id: eid });
      });
    }
  }

  _startEditSlot(resolved, slot) {
    const s = resolved.schedules.find((x) => x.slot === slot);
    if (!s) return;
    const tSt = this._stateObj(s.time);
    const pSt = this._stateObj(s.portions);
    const enSt = this._stateObj(s.enabled);
    const hhmm = (tSt?.state || "08:00:00").slice(0, 5);
    const portions = Math.round(Number(pSt?.state) || 1);
    const days = Array.isArray(enSt?.attributes?.days)
      ? [...enSt.attributes.days]
      : null;
    this._editingSlot = slot;
    this._draft = { slot, time: hhmm, portions, days };
  }

  async _saveEditSlot(resolved, slot) {
    const s = resolved.schedules.find((x) => x.slot === slot);
    const draft = this._draft;
    this._editingSlot = null;
    this._draft = null;
    this._render(resolved);
    if (!s || !draft) return;

    const tSt = this._stateObj(s.time);
    const pSt = this._stateObj(s.portions);
    const enSt = this._stateObj(s.enabled);

    if (s.time && draft.time && (tSt?.state || "").slice(0, 5) !== draft.time) {
      await this._callService("time", "set_value", {
        entity_id: s.time,
        time: `${draft.time}:00`,
      });
    }
    if (s.portions && Number(pSt?.state) !== Number(draft.portions)) {
      await this._callService("number", "set_value", {
        entity_id: s.portions,
        value: Number(draft.portions),
      });
    }
    if (draft.days && resolved.deviceId) {
      const oldDays = Array.isArray(enSt?.attributes?.days) ? enSt.attributes.days : [];
      if (oldDays.join(",") !== draft.days.join(",")) {
        await this._callService("hgsmart", "set_schedule_days", {
          device_id: resolved.deviceId,
          slot,
          days: draft.days,
        });
      }
    }
  }

  _renderSectionById(sec, resolved) {
    const { entities, schedules } = resolved;
    switch (sec.id) {
      case "meal_progress":
        return this._renderMealProgress(sec, entities, schedules);
      case "eating_stats":
        return this._renderEatingStats(sec, entities);
      case "schedules":
        return this._renderSchedules(sec, entities, schedules);
      case "activity_log":
        return this._renderActivityLog(sec, entities);
      case "quick_actions":
        return this._renderQuickActions(sec, entities, schedules);
      default:
        return "";
    }
  }

  _render(preResolved = null) {
    if (!this.shadowRoot) return;
    const resolved = preResolved || this._resolveDeviceAndEntities();

    const accentCss = resolveColor(this._config.accent_color);
    const statsCss = resolveColor(this._config.stats_color);
    const styleVars = [];
    if (accentCss) styleVars.push(`--hg-accent:${accentCss}`);
    if (statsCss) styleVars.push(`--hg-stats:${statsCss}`);
    const inlineCardStyle = styleVars.length ? ` style="${escapeHtml(styleVars.join(";"))}"` : "";

    if (!this._hass || !resolved.deviceId || !Object.keys(resolved.entities).length) {
      this.shadowRoot.innerHTML = `
        <style>${CARD_STYLES}</style>
        <ha-card${inlineCardStyle}>
          <div class="card-pad empty-state">
            <ha-icon icon="mdi:cat"></ha-icon>
            <div>
              <strong>HGSmart Pet Feeder</strong>
              <p>Select an HGSmart feeder device in the card editor to display controls and schedules.</p>
            </div>
          </div>
        </ha-card>
      `;
      return;
    }

    const sections = this._sections || normalizeSections(this._config);
    const bodyHtml = sections
      .filter((sec) => sec.enabled)
      .map((sec) => this._renderSectionById(sec, resolved))
      .join("");

    let modalInner = "";
    if (this._activeModal === "feed") {
      modalInner = this._renderExtraFeedModal(resolved.device, resolved.entities);
    } else if (this._activeModal === "schedule") {
      modalInner = this._renderScheduleModal(resolved.entities, resolved.schedules);
    } else if (this._activeModal === "settings") {
      modalInner = this._renderSettingsModal(resolved.entities);
    }

    const modalHtml = modalInner
      ? `<dialog class="hg-modal" id="hg-dialog"${inlineCardStyle}><div class="modal-card">${modalInner}</div></dialog>`
      : "";

    this.shadowRoot.innerHTML = `
      <style>${CARD_STYLES}</style>
      <ha-card${inlineCardStyle}>
        <div class="card-pad">
          ${this._renderHeader(resolved.device, resolved.entities)}
          ${bodyHtml}
        </div>
      </ha-card>
      ${modalHtml}
    `;
    this._bindEvents(resolved);

    if (modalInner) {
      const dlg = this.shadowRoot.getElementById("hg-dialog");
      if (dlg && !dlg.open) {
        dlg.showModal();
      }
    }
  }
}

const CARD_STYLES = `
  :host {
    display: block;
    --hg-accent: var(--primary-color, #2dd4bf);
    --hg-stats: var(--accent-color, var(--warning-color, #f59e0b));
  }
  ha-card {
    overflow: hidden;
  }
  .card-pad {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .empty-state {
    flex-direction: row;
    align-items: center;
    gap: 12px;
    color: var(--secondary-text-color);
  }
  .empty-state p {
    margin: 4px 0 0;
    font-size: 0.9rem;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  .header-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1;
  }
  .avatar-wrap {
    width: 46px;
    height: 46px;
    border-radius: 50%;
    flex-shrink: 0;
    overflow: hidden;
    border: 2px solid color-mix(in srgb, var(--hg-accent) 45%, transparent);
    background: var(--secondary-background-color, rgba(128,128,128,0.12));
  }
  .avatar-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .avatar-fallback {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--hg-accent);
    --mdc-icon-size: 24px;
  }
  .header-text {
    min-width: 0;
    flex: 1;
  }
  .title {
    font-size: 1.15rem;
    font-weight: 700;
    line-height: 1.2;
    color: var(--primary-text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .status-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    margin-top: 4px;
    font-size: 0.78rem;
    color: var(--secondary-text-color);
  }
  .sep { opacity: 0.45; }
  .st-token {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: none;
    border: none;
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  .st-token:hover { color: var(--primary-text-color); }
  .st-danger { color: var(--error-color, #ef4444); font-weight: 600; }
  .st-accent { color: var(--hg-accent); font-weight: 600; }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    display: inline-block;
  }
  .dot-ok { background: var(--success-color, #22c55e); }
  .dot-off { background: var(--error-color, #ef4444); }
  .icon-btn {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.22));
    background: var(--secondary-background-color, rgba(128,128,128,0.08));
    color: var(--secondary-text-color);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 19px;
  }
  .icon-btn-active {
    color: var(--hg-accent);
    border-color: var(--hg-accent);
  }
  .section {
    border-top: 1px solid var(--divider-color, rgba(128,128,128,0.16));
    padding-top: 12px;
  }
  .section:first-child {
    border-top: none;
    padding-top: 0;
  }
  .sec-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }
  .sec-head-collapsed { margin-bottom: 0; }
  .accordion-btn {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    background: none;
    border: none;
    padding: 0;
    color: inherit;
    cursor: pointer;
    text-align: left;
  }
  .accordion-btn .chev {
    margin-left: auto;
    color: var(--secondary-text-color);
    --mdc-icon-size: 20px;
  }
  .summary-pill {
    font-size: 0.72rem;
    color: var(--secondary-text-color);
    background: var(--secondary-background-color, rgba(128,128,128,0.12));
    padding: 2px 8px;
    border-radius: 999px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sec-title {
    font-size: 0.9rem;
    font-weight: 600;
    color: var(--primary-text-color);
  }
  .sec-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .meal-progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .seg-bar {
    display: grid;
    gap: 6px;
    width: 100%;
  }
  .seg {
    height: 11px;
    border-radius: 999px;
    background: var(--secondary-background-color, rgba(128,128,128,0.22));
    overflow: hidden;
  }
  .seg-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--hg-accent);
    transition: width 0.3s ease;
  }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(85px, 1fr));
    gap: 8px;
    text-align: center;
  }
  .kpi {
    background: none;
    border: none;
    padding: 2px 4px;
    color: inherit;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .kpi-val {
    font-variant-numeric: tabular-nums;
    line-height: 1.15;
  }
  .kpi-main {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--primary-text-color);
  }
  .kpi-sub {
    font-size: 0.82rem;
    font-weight: 500;
    color: var(--secondary-text-color);
    margin-left: 2px;
  }
  .kpi-lbl {
    font-size: 0.74rem;
    color: var(--secondary-text-color);
  }
  .eat-wrap {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .eat-banner {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 8px;
    padding: 12px;
    border-radius: 12px;
    background: var(--secondary-background-color, rgba(128,128,128,0.08));
  }
  .eat-col {
    background: none;
    border: none;
    padding: 2px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    cursor: pointer;
  }
  .eat-num {
    font-size: 1.28rem;
    font-weight: 700;
    color: var(--hg-stats);
    font-variant-numeric: tabular-nums;
  }
  .eat-num small { font-size: 0.78rem; font-weight: 500; }
  .eat-lbl { font-size: 0.75rem; color: var(--secondary-text-color); }
  .bowl-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border-radius: 12px;
  }
  .bowl-left {
    background: color-mix(in srgb, #f59e0b 14%, var(--secondary-background-color, transparent));
    border: 1px solid color-mix(in srgb, #f59e0b 32%, transparent);
  }
  .bowl-right {
    background: color-mix(in srgb, #06b6d4 14%, var(--secondary-background-color, transparent));
    border: 1px solid color-mix(in srgb, #06b6d4 32%, transparent);
  }
  .bowl-badge {
    font-size: 1.25rem;
    font-weight: 800;
    width: 26px;
    text-align: center;
    color: var(--primary-text-color);
  }
  .bowl-metric {
    flex: 1;
    background: none;
    border: none;
    padding: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    cursor: pointer;
    color: var(--primary-text-color);
  }
  .bowl-lbl { font-size: 0.72rem; color: var(--secondary-text-color); }
  .bowl-val {
    font-size: 1.05rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .bowl-val small { font-size: 0.72rem; font-weight: 500; }
  .mini-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: space-between;
  }
  .mini-stat {
    background: none;
    border: none;
    padding: 0;
    font-size: 0.74rem;
    color: var(--secondary-text-color);
    cursor: pointer;
  }
  .mini-stat strong { color: var(--primary-text-color); font-weight: 600; }
  .step-btn {
    width: 34px;
    height: 34px;
    border: none;
    border-radius: 8px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font-size: 1.15rem;
    font-weight: 700;
    cursor: pointer;
  }
  .step-btn:disabled { opacity: 0.35; cursor: default; }
  .primary-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: none;
    border-radius: 10px;
    padding: 10px 16px;
    background: var(--hg-accent);
    color: var(--text-primary-color, #fff);
    font-weight: 600;
    font-size: 0.88rem;
    cursor: pointer;
    --mdc-icon-size: 18px;
  }
  .btn-warn { background: var(--warning-color, #ef6c00); color: #fff; }
  .compact-btn { padding: 6px 14px; font-size: 0.82rem; }
  .chip-btn, .ghost-btn, .outline-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border-radius: 8px;
    padding: 5px 10px;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    --mdc-icon-size: 15px;
  }
  .chip-btn, .outline-btn {
    border: 1px solid var(--divider-color, rgba(128,128,128,0.3));
    background: var(--secondary-background-color, rgba(128,128,128,0.08));
    color: var(--primary-text-color);
  }
  .ghost-btn {
    border: none;
    background: transparent;
    color: var(--secondary-text-color);
  }
  .link-btn {
    background: none;
    border: none;
    padding: 0;
    color: inherit;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
  }
  .micro-note { font-size: 0.75rem; color: var(--secondary-text-color); }
  .sched-list { display: flex; flex-direction: column; gap: 6px; }
  .sched-item {
    border-radius: 10px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.18));
    background: var(--secondary-background-color, rgba(128,128,128,0.05));
    padding: 8px 10px;
  }
  .sched-item.sched-off { opacity: 0.6; }
  .sched-item.sched-next {
    border-color: color-mix(in srgb, var(--hg-accent) 60%, transparent);
    background: color-mix(in srgb, var(--hg-accent) 8%, var(--secondary-background-color, transparent));
  }
  .sched-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .sched-main {
    flex: 1;
    min-width: 0;
    background: none;
    border: none;
    padding: 0;
    color: inherit;
    text-align: left;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .sched-time-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .sched-time {
    font-size: 0.98rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .next-badge {
    font-size: 0.7rem;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--hg-accent) 18%, transparent);
    color: var(--hg-accent);
  }
  .sched-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 0.78rem;
    color: var(--secondary-text-color);
  }
  .weekday-pills { display: inline-flex; gap: 2px; }
  .day-pill {
    width: 17px;
    height: 17px;
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.65rem;
    font-weight: 600;
    background: rgba(128,128,128,0.14);
    color: var(--secondary-text-color);
  }
  .day-pill.day-on {
    background: var(--hg-accent);
    color: var(--text-primary-color, #fff);
  }
  .sched-editor {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px dashed var(--divider-color, rgba(128,128,128,0.28));
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .edit-grid, .ctrl-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
    gap: 8px;
  }
  .edit-field, .ctrl-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .edit-label, .ctrl-label {
    font-size: 0.72rem;
    color: var(--secondary-text-color);
    font-weight: 500;
  }
  .edit-input, .ctrl-input, .ctrl-select {
    width: 100%;
    box-sizing: border-box;
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.3));
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font-size: 0.85rem;
  }
  .edit-row { display: flex; flex-direction: column; gap: 5px; }
  .edit-days { display: flex; gap: 4px; flex-wrap: wrap; }
  .day-toggle {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.3));
    background: var(--card-background-color, transparent);
    color: var(--secondary-text-color);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }
  .day-toggle.day-on {
    background: var(--hg-accent);
    border-color: var(--hg-accent);
    color: var(--text-primary-color, #fff);
  }
  .edit-actions { display: flex; justify-content: flex-end; gap: 8px; }
  .switch {
    position: relative;
    display: inline-block;
    width: 40px;
    height: 22px;
    flex-shrink: 0;
  }
  .switch input { opacity: 0; width: 0; height: 0; }
  .slider {
    position: absolute;
    cursor: pointer;
    inset: 0;
    background: rgba(128,128,128,0.35);
    border-radius: 999px;
    transition: 0.2s;
  }
  .slider::before {
    position: absolute;
    content: "";
    height: 16px;
    width: 16px;
    left: 3px;
    bottom: 3px;
    background: #fff;
    border-radius: 50%;
    transition: 0.2s;
  }
  .switch input:checked + .slider { background: var(--hg-accent); }
  .switch input:checked + .slider::before { transform: translateX(18px); }
  .timeline { display: flex; flex-direction: column; }
  .tl-row {
    display: grid;
    grid-template-columns: 62px 28px 1fr;
    align-items: center;
    gap: 8px;
    min-height: 36px;
  }
  .tl-time {
    font-size: 0.75rem;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  .tl-rail {
    position: relative;
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
  }
  .tl-row:not(:last-child) .tl-rail::after {
    content: "";
    position: absolute;
    top: calc(50% + 12px);
    bottom: -12px;
    left: 50%;
    transform: translateX(-50%);
    border-left: 2px dotted var(--divider-color, rgba(128,128,128,0.45));
  }
  .tl-dot {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    --mdc-icon-size: 14px;
    z-index: 1;
  }
  .tl-sched {
    background: color-mix(in srgb, var(--hg-accent) 22%, transparent);
    color: var(--hg-accent);
  }
  .tl-manual {
    background: color-mix(in srgb, var(--hg-stats) 22%, transparent);
    color: var(--hg-stats);
  }
  .tl-eat {
    background: color-mix(in srgb, var(--success-color, #22c55e) 20%, transparent);
    color: var(--success-color, #22c55e);
  }
  .tl-left { background: color-mix(in srgb, #f59e0b 24%, transparent); color: #f59e0b; }
  .tl-right { background: color-mix(in srgb, #06b6d4 24%, transparent); color: #06b6d4; }
  .tl-desc { font-size: 0.81rem; color: var(--primary-text-color); padding: 4px 0; }
  .qa-bar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(95px, 1fr));
    gap: 8px;
  }
  .qa-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 9px 10px;
    border-radius: 10px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.22));
    background: var(--secondary-background-color, rgba(128,128,128,0.08));
    color: var(--primary-text-color);
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    --mdc-icon-size: 17px;
  }
  .qa-amber {
    color: var(--hg-stats);
    border-color: color-mix(in srgb, var(--hg-stats) 35%, transparent);
  }
  .qa-teal {
    color: var(--hg-accent);
    border-color: color-mix(in srgb, var(--hg-accent) 35%, transparent);
  }
  .qa-blue {
    color: var(--info-color, #38bdf8);
    border-color: color-mix(in srgb, var(--info-color, #38bdf8) 35%, transparent);
  }
  dialog.hg-modal {
    border: none;
    padding: 0;
    background: transparent;
    max-width: min(460px, calc(100vw - 24px));
    width: 100%;
    color: var(--primary-text-color);
  }
  dialog.hg-modal::backdrop {
    background: rgba(0, 0, 0, 0.58);
    backdrop-filter: blur(3px);
  }
  .modal-card {
    background: var(--ha-card-background, var(--card-background-color, #1e293b));
    border: 1px solid var(--ha-card-border-color, var(--divider-color, rgba(128,128,128,0.25)));
    border-radius: var(--ha-card-border-radius, 16px);
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45);
  }
  .modal-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;
  }
  .modal-title {
    font-size: 1.08rem;
    font-weight: 700;
    color: var(--primary-text-color);
  }
  .modal-sub {
    font-size: 0.78rem;
    color: var(--secondary-text-color);
    margin-top: 2px;
  }
  .modal-scroll {
    max-height: min(65vh, 520px);
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-right: 2px;
  }
  .modal-filter {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.78rem;
    color: var(--secondary-text-color);
    cursor: pointer;
  }
  .feed-modal-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 6px 0;
  }
  .modal-stepper {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 20px;
    padding: 14px;
    border-radius: 14px;
    background: var(--secondary-background-color, rgba(128,128,128,0.1));
  }
  .big-step {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    font-size: 1.35rem;
  }
  .modal-step-center {
    text-align: center;
    min-width: 110px;
  }
  .modal-step-num {
    font-size: 2rem;
    font-weight: 800;
    line-height: 1.1;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }
  .modal-step-unit {
    font-size: 0.82rem;
    color: var(--secondary-text-color);
    margin-top: 2px;
  }
  .preset-row {
    display: flex;
    justify-content: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .preset-btn {
    border: 1px solid var(--divider-color, rgba(128,128,128,0.28));
    background: var(--secondary-background-color, rgba(128,128,128,0.08));
    color: var(--primary-text-color);
    border-radius: 999px;
    padding: 5px 12px;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }
  .preset-active {
    border-color: var(--hg-accent);
    background: color-mix(in srgb, var(--hg-accent) 18%, transparent);
    color: var(--hg-accent);
  }
  .modal-foot {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 10px;
    border-top: 1px solid var(--divider-color, rgba(128,128,128,0.16));
    padding-top: 12px;
  }
  .settings-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--secondary-background-color, rgba(128,128,128,0.08));
  }
  .settings-group-title {
    font-size: 0.76rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--secondary-text-color);
  }
  .toggle-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.85rem;
  }
  .empty-msg {
    font-size: 0.82rem;
    color: var(--secondary-text-color);
    padding: 6px 0;
  }
`;

const DEVICE_SCHEMA = [
  {
    name: "device_id",
    selector: { device: { integration: "hgsmart" } },
  },
  {
    type: "grid",
    schema: [
      { name: "title", selector: { text: {} } },
      { name: "icon", selector: { icon: {} } },
    ],
  },
  { name: "avatar", selector: { text: {} } },
  { name: "avatar_entity", selector: { entity: {} } },
  { name: "show_header", selector: { boolean: {} } },
];

const COLORS_SCHEMA = [
  {
    type: "grid",
    schema: [
      { name: "accent_color", selector: { color_rgb: {} } },
      { name: "stats_color", selector: { color_rgb: {} } },
    ],
  },
];

const OPTIONS_SCHEMA = [
  {
    type: "grid",
    schema: [
      { name: "show_grams", selector: { boolean: {} } },
      { name: "segmented_progress_bar", selector: { boolean: {} } },
      { name: "confirm_manual_feed", selector: { boolean: {} } },
      { name: "show_disabled_schedules", selector: { boolean: {} } },
      { name: "use_24h_time", selector: { boolean: {} } },
    ],
  },
  {
    name: "activity_log_limit",
    selector: { number: { min: 1, max: 30, mode: "box" } },
  },
];

const EDITOR_LABELS = {
  device_id: "HGSmart Feeder Device",
  title: "Custom Title (optional)",
  icon: "Fallback Icon",
  avatar: "Avatar Image URL / Path (e.g. /local/henry.jpg)",
  avatar_entity: "Or Entity with Picture (optional)",
  show_header: "Show Card Header & Status Line",
  accent_color: "Primary Accent Color",
  stats_color: "Eating Stats Accent Color",
  show_grams: "Show Weight Estimates (grams)",
  segmented_progress_bar: "Segmented Per-Meal Progress Bar",
  confirm_manual_feed: "Require Extra Confirmation in Feed Modal",
  show_disabled_schedules: "Show Inactive Slots by Default in Feeding Plan",
  use_24h_time: "Use 24-Hour Time Format",
  activity_log_limit: "Activity Timeline Max Rows",
};

const EDITOR_STYLES = `
  .editor-root {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .ed-panel {
    border: 1px solid var(--divider-color, rgba(128,128,128,0.25));
    border-radius: 12px;
    padding: 12px;
    background: var(--secondary-background-color, rgba(128,128,128,0.04));
  }
  .ed-panel-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 10px;
    gap: 8px;
  }
  .ed-title {
    font-size: 0.92rem;
    font-weight: 600;
    color: var(--primary-text-color);
  }
  .ed-hint {
    font-size: 0.76rem;
    color: var(--secondary-text-color);
    margin: -4px 0 10px;
  }
  .ed-reset {
    border: 1px solid var(--divider-color, rgba(128,128,128,0.3));
    background: var(--card-background-color, transparent);
    color: var(--secondary-text-color);
    border-radius: 8px;
    padding: 4px 9px;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }
  .sec-editor-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .sec-row {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 9px 10px;
    border-radius: 10px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.22));
    background: var(--card-background-color, #fff);
    transition: opacity 0.15s, border-color 0.15s;
  }
  .sec-row.sec-disabled { opacity: 0.58; }
  .sec-row.drag-over {
    border-color: var(--primary-color);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary-color) 25%, transparent);
  }
  .sec-top {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .drag-handle {
    cursor: grab;
    color: var(--secondary-text-color);
    padding: 2px 4px;
    font-weight: 700;
    letter-spacing: -1px;
    user-select: none;
  }
  .sec-info { flex: 1; min-width: 0; }
  .sec-name {
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--primary-text-color);
  }
  .sec-desc {
    font-size: 0.73rem;
    color: var(--secondary-text-color);
  }
  .move-btns { display: inline-flex; gap: 4px; }
  .move-btn {
    width: 26px;
    height: 26px;
    border-radius: 6px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.28));
    background: var(--secondary-background-color, rgba(128,128,128,0.08));
    color: var(--primary-text-color);
    cursor: pointer;
    font-size: 0.8rem;
  }
  .move-btn:disabled { opacity: 0.3; cursor: default; }
  .sec-toggles {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    padding-left: 22px;
  }
  .chk-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.76rem;
    color: var(--primary-text-color);
    cursor: pointer;
  }
  .chk-pill.chk-disabled { opacity: 0.4; cursor: default; }
  details.ed-panel > summary {
    cursor: pointer;
    list-style: none;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  details.ed-panel[open] > summary {
    margin-bottom: 10px;
  }
`;

class HGSmartFeederCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = { ...DEFAULT_CONFIG, sections: cloneDefaultSections() };
    this._hass = null;
    this._deviceForm = null;
    this._colorsForm = null;
    this._optionsForm = null;
    this._dragIndex = null;
  }

  setConfig(config) {
    this._config = {
      ...DEFAULT_CONFIG,
      ...config,
      sections: normalizeSections(config),
    };
    this._syncForms();
    this._renderSectionsList();
  }

  set hass(hass) {
    this._hass = hass;
    this._ensureMounted();
    this._syncForms();
  }

  _syncForms() {
    for (const form of [this._deviceForm, this._colorsForm, this._optionsForm]) {
      if (form) {
        form.hass = this._hass;
        form.data = this._config;
      }
    }
  }

  _emitConfig(nextRaw) {
    const cleaned = { ...nextRaw };
    for (const legacyKey of LEGACY_SECTION_KEYS) {
      delete cleaned[legacyKey];
    }
    this._config = {
      ...DEFAULT_CONFIG,
      ...cleaned,
      sections: normalizeSections(cleaned),
    };
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: true,
        composed: true,
        detail: { config: cleaned },
      })
    );
  }

  _ensureMounted() {
    if (this._deviceForm || !this.shadowRoot || !this._hass) return;

    this.shadowRoot.innerHTML = `
      <style>${EDITOR_STYLES}</style>
      <div class="editor-root">
        <div class="ed-panel">
          <div class="ed-panel-head">
            <span class="ed-title">1. Device, Title & Avatar</span>
          </div>
          <div id="device-form-slot"></div>
        </div>

        <div class="ed-panel">
          <div class="ed-panel-head">
            <span class="ed-title">2. Section Order & Expandability</span>
            <button type="button" class="ed-reset" id="reset-sections">Reset Default</button>
          </div>
          <p class="ed-hint">Drag rows or use arrows to reorder. Extra Feed, Feeding Plan, and Device Settings (⚙️) open as clean modals.</p>
          <div class="sec-editor-list" id="sections-list"></div>
        </div>

        <details class="ed-panel">
          <summary>
            <span class="ed-title">3. Theme Color Overrides</span>
            <button type="button" class="ed-reset" id="reset-colors">Reset to Theme</button>
          </summary>
          <p class="ed-hint">Leave blank to follow your dashboard theme automatically.</p>
          <div id="colors-form-slot"></div>
        </details>

        <details class="ed-panel" open>
          <summary><span class="ed-title">4. Display & Behavior Options</span></summary>
          <div id="options-form-slot"></div>
        </details>
      </div>
    `;

    const bindForm = (slotId, schema) => {
      const form = document.createElement("ha-form");
      form.schema = schema;
      form.computeLabel = (s) => EDITOR_LABELS[s.name] || s.name;
      form.addEventListener("value-changed", (ev) => {
        this._emitConfig({ ...this._config, ...(ev.detail?.value || {}) });
      });
      this.shadowRoot.getElementById(slotId).replaceChildren(form);
      return form;
    };

    this._deviceForm = bindForm("device-form-slot", DEVICE_SCHEMA);
    this._colorsForm = bindForm("colors-form-slot", COLORS_SCHEMA);
    this._optionsForm = bindForm("options-form-slot", OPTIONS_SCHEMA);

    this.shadowRoot.getElementById("reset-sections").addEventListener("click", () => {
      this._emitConfig({ ...this._config, sections: cloneDefaultSections() });
      this._renderSectionsList();
    });

    this.shadowRoot.getElementById("reset-colors").addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const next = { ...this._config };
      delete next.accent_color;
      delete next.stats_color;
      this._emitConfig(next);
      this._syncForms();
    });

    this._renderSectionsList();
  }

  _updateSections(mutator) {
    const next = normalizeSections(this._config).map((s) => ({ ...s }));
    mutator(next);
    this._emitConfig({ ...this._config, sections: next });
    this._renderSectionsList();
  }

  _renderSectionsList() {
    const container = this.shadowRoot?.getElementById("sections-list");
    if (!container) return;
    const sections = normalizeSections(this._config);

    container.innerHTML = sections
      .map((sec, idx) => {
        const meta = SECTION_META[sec.id] || { label: sec.id, description: "" };
        return `
          <div class="sec-row ${sec.enabled ? "" : "sec-disabled"}" draggable="true" data-index="${idx}">
            <div class="sec-top">
              <span class="drag-handle" title="Drag to reorder">⋮⋮</span>
              <div class="sec-info">
                <div class="sec-name">${escapeHtml(meta.label)}</div>
                <div class="sec-desc">${escapeHtml(meta.description)}</div>
              </div>
              <div class="move-btns">
                <button type="button" class="move-btn" data-move="-1" data-index="${idx}" ${idx === 0 ? "disabled" : ""} title="Move Up">↑</button>
                <button type="button" class="move-btn" data-move="1" data-index="${idx}" ${idx === sections.length - 1 ? "disabled" : ""} title="Move Down">↓</button>
              </div>
            </div>
            <div class="sec-toggles">
              <label class="chk-pill">
                <input type="checkbox" data-field="enabled" data-index="${idx}" ${sec.enabled ? "checked" : ""} />
                <span>Show</span>
              </label>
              <label class="chk-pill ${sec.enabled ? "" : "chk-disabled"}">
                <input type="checkbox" data-field="collapsible" data-index="${idx}" ${sec.collapsible ? "checked" : ""} ${sec.enabled ? "" : "disabled"} />
                <span>Expandable</span>
              </label>
              <label class="chk-pill ${sec.enabled && sec.collapsible ? "" : "chk-disabled"}">
                <input type="checkbox" data-field="collapsed" data-index="${idx}" ${sec.collapsed ? "checked" : ""} ${sec.enabled && sec.collapsible ? "" : "disabled"} />
                <span>Start Collapsed</span>
              </label>
            </div>
          </div>
        `;
      })
      .join("");

    container.querySelectorAll(".move-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-index"));
        const delta = Number(btn.getAttribute("data-move"));
        const target = idx + delta;
        this._updateSections((arr) => {
          if (target < 0 || target >= arr.length) return;
          const [moved] = arr.splice(idx, 1);
          arr.splice(target, 0, moved);
        });
      });
    });

    container.querySelectorAll('input[type="checkbox"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        const idx = Number(chk.getAttribute("data-index"));
        const field = chk.getAttribute("data-field");
        this._updateSections((arr) => {
          arr[idx][field] = chk.checked;
          if (field === "collapsible" && !chk.checked) {
            arr[idx].collapsed = false;
          }
        });
      });
    });

    container.querySelectorAll(".sec-row").forEach((row) => {
      row.addEventListener("dragstart", (ev) => {
        this._dragIndex = Number(row.getAttribute("data-index"));
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = "move";
          ev.dataTransfer.setData("text/plain", String(this._dragIndex));
        }
      });
      row.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        row.classList.add("drag-over");
      });
      row.addEventListener("dragleave", () => {
        row.classList.remove("drag-over");
      });
      row.addEventListener("drop", (ev) => {
        ev.preventDefault();
        row.classList.remove("drag-over");
        const toIdx = Number(row.getAttribute("data-index"));
        const fromIdx = this._dragIndex;
        this._dragIndex = null;
        if (fromIdx === null || fromIdx === toIdx) return;
        this._updateSections((arr) => {
          const [moved] = arr.splice(fromIdx, 1);
          arr.splice(toIdx, 0, moved);
        });
      });
      row.addEventListener("dragend", () => {
        this._dragIndex = null;
        container.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
      });
    });
  }
}

if (!customElements.get(CARD_TYPE)) {
  customElements.define(CARD_TYPE, HGSmartFeederCard);
}
if (!customElements.get(EDITOR_TYPE)) {
  customElements.define(EDITOR_TYPE, HGSmartFeederCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((card) => card.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: "HGSmart Pet Feeder",
    preview: true,
    description:
      "Customizable card for HGSmart S25/S30/SF35 feeders with segmented progress, pet avatar, theme-aware colors, and modal Extra Feed / Feeding Plan / Settings.",
  });
}
