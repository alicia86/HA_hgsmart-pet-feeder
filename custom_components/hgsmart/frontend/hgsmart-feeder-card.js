const CARD_TYPE = "hgsmart-feeder-card";
const EDITOR_TYPE = "hgsmart-feeder-card-editor";
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const WEEKDAY_SHORT = ["M", "T", "W", "T", "F", "S", "S"];

const DEFAULT_SECTIONS = [
  {
    id: "status_chips",
    label: "Status Chips",
    description: "Battery, Hopper / Food Remaining, Desiccant",
    enabled: true,
    collapsible: false,
    collapsed: false,
  },
  {
    id: "daily_progress",
    label: "Daily Intake Progress",
    description: "Dispensed portions & grams vs. scheduled total",
    enabled: true,
    collapsible: false,
    collapsed: false,
  },
  {
    id: "manual_feed",
    label: "Quick Manual Feed",
    description: "Portion stepper and Feed Now button",
    enabled: true,
    collapsible: false,
    collapsed: false,
  },
  {
    id: "schedules",
    label: "Feeding Schedule",
    description: "Meal timers, weekday pills, inline editor & + Add",
    enabled: true,
    collapsible: true,
    collapsed: false,
  },
  {
    id: "lid_controls",
    label: "RFID Lid Controls (SF35)",
    description: "Open/Close buttons, Lid Mode, Speed & Delay",
    enabled: true,
    collapsible: true,
    collapsed: false,
  },
  {
    id: "eating_stats",
    label: "Eating & Feed Stats",
    description: "Meal count, durations & last feed timestamps",
    enabled: true,
    collapsible: true,
    collapsed: false,
  },
  {
    id: "settings",
    label: "Device Settings",
    description: "Meal Call, Grams/Portion, Lockout & Desiccant Reset",
    enabled: true,
    collapsible: true,
    collapsed: true,
  },
  {
    id: "activity_log",
    label: "Today's Activity Log",
    description: "Color-coded timeline of feedings and pet visits",
    enabled: true,
    collapsible: true,
    collapsed: false,
  },
];

const SECTION_META = Object.fromEntries(DEFAULT_SECTIONS.map((s) => [s.id, s]));

const LEGACY_SECTION_KEYS = [
  "show_status_chips",
  "show_daily_progress",
  "show_manual_feed",
  "show_schedules",
  "show_lid_controls",
  "show_eating_stats",
  "show_settings",
  "show_activity_log",
];

const DEFAULT_CONFIG = {
  title: "",
  device_id: "",
  show_header: true,
  show_grams: true,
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
      const id = typeof raw === "string" ? raw : raw?.id;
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
    const enabled =
      cfg[legacyKey] !== undefined ? Boolean(cfg[legacyKey]) : meta.enabled;
    return {
      id: meta.id,
      enabled,
      collapsible: meta.collapsible,
      collapsed: meta.collapsed,
    };
  });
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
    this._sections = normalizeSections(this._config);
    // Reset initial collapse state when config changes explicitly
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
      String(this._editingSlot),
      JSON.stringify(this._draft),
      String(this._confirmFeedPending),
      String(this._confirmDesiccantPending),
    ];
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

  _renderHeader(device, entities) {
    if (!this._config.show_header) return "";
    const title =
      this._config.title ||
      device?.name_by_user ||
      device?.name ||
      "HGSmart Pet Feeder";
    const onlineSt = this._stateObj(entities.online);
    const isOnline = !onlineSt || onlineSt.state === "on";
    const lidSt = this._stateObj(entities.lid);
    const lowFoodSt = this._stateObj(entities.low_food);

    const pills = [];
    if (lowFoodSt && lowFoodSt.state === "on") {
      pills.push(
        `<button type="button" class="pill pill-danger" data-more-info="${escapeHtml(entities.low_food)}" title="Low Food Alert">
          <ha-icon icon="mdi:alert-circle"></ha-icon> Low Food
        </button>`
      );
    }
    if (lidSt && lidSt.state !== "unavailable" && lidSt.state !== "unknown") {
      const lidOpen = lidSt.state === "on";
      pills.push(
        `<button type="button" class="pill ${lidOpen ? "pill-accent" : "pill-neutral"}" data-more-info="${escapeHtml(entities.lid)}" title="Lid Status">
          <ha-icon icon="${lidOpen ? "mdi:door-open" : "mdi:door-closed"}"></ha-icon>
          ${lidOpen ? "Lid Open" : "Lid Closed"}
        </button>`
      );
    }
    if (onlineSt) {
      pills.push(
        `<button type="button" class="pill ${isOnline ? "pill-ok" : "pill-danger"}" data-more-info="${escapeHtml(entities.online)}">
          <span class="dot ${isOnline ? "dot-ok" : "dot-off"}"></span>
          ${isOnline ? "Online" : "Offline"}
        </button>`
      );
    }

    const subtitle = device?.model ? `<div class="subtitle">${escapeHtml(device.model)}</div>` : "";
    return `
      <div class="header">
        <div class="title-wrap">
          <div class="title-row">
            <ha-icon class="title-icon" icon="mdi:cat"></ha-icon>
            <div>
              <div class="title">${escapeHtml(title)}</div>
              ${subtitle}
            </div>
          </div>
        </div>
        <div class="pills">${pills.join("")}</div>
      </div>
    `;
  }

  _renderStatusChips(sec, entities) {
    const chips = [];
    const summaryParts = [];

    const batSt = this._stateObj(entities.battery);
    const batChg = this._stateObj(entities.battery_charging);
    const batBk = this._stateObj(entities.battery_backup);
    if (batSt && batSt.state !== "unavailable") {
      const charging = batChg?.state === "on";
      const val = batSt.state === "unknown" ? (batBk?.state === "on" ? "Fitted" : "No Batt") : `${batSt.state}%`;
      const icon = charging
        ? "mdi:battery-charging"
        : batSt.state === "unknown"
        ? "mdi:battery-outline"
        : "mdi:battery";
      chips.push(this._chipHtml(entities.battery, icon, "Battery", val, charging ? "ok" : ""));
      summaryParts.push(val);
    }

    const lowFoodSt = this._stateObj(entities.low_food);
    if (lowFoodSt && lowFoodSt.state !== "unavailable" && lowFoodSt.state !== "unknown") {
      const isLow = lowFoodSt.state === "on";
      chips.push(
        this._chipHtml(
          entities.low_food,
          isLow ? "mdi:bowl-outline" : "mdi:bowl",
          "Hopper",
          isLow ? "Low Food" : "OK",
          isLow ? "danger" : "ok"
        )
      );
      summaryParts.push(isLow ? "Low Food" : "OK");
    } else {
      const remSt = this._stateObj(entities.food_remaining);
      if (remSt && remSt.state !== "unavailable" && remSt.state !== "unknown") {
        const pct = Number(remSt.state);
        chips.push(
          this._chipHtml(
            entities.food_remaining,
            "mdi:cookie",
            "Remaining",
            `${remSt.state}%`,
            pct <= 15 ? "warn" : ""
          )
        );
        summaryParts.push(`${remSt.state}%`);
      }
    }

    const desSt = this._stateObj(entities.desiccant);
    if (desSt && desSt.state !== "unavailable" && desSt.state !== "unknown") {
      const days = Number(desSt.state);
      chips.push(
        this._chipHtml(
          entities.desiccant,
          "mdi:water-off",
          "Desiccant",
          `${desSt.state}d`,
          days <= 3 ? "warn" : ""
        )
      );
    }

    if (!chips.length) return "";
    return this._renderSectionWrapper(sec, {
      title: "Status",
      summary: summaryParts.join(" · "),
      showTitleWhenFixed: false,
      bodyHtml: `<div class="chips">${chips.join("")}</div>`,
    });
  }

  _chipHtml(entityId, icon, label, value, tone = "") {
    return `
      <button type="button" class="chip ${tone ? `chip-${tone}` : ""}" data-more-info="${escapeHtml(entityId)}">
        <ha-icon icon="${escapeHtml(icon)}"></ha-icon>
        <span class="chip-label">${escapeHtml(label)}</span>
        <span class="chip-val">${escapeHtml(value)}</span>
      </button>
    `;
  }

  _renderDailyProgress(sec, entities, schedules) {
    const todayPortionsSt = this._stateObj(entities.today_portions);
    const todayFoodSt = this._stateObj(entities.today_food);
    if (!todayPortionsSt) return "";

    const dispensed = Number(todayPortionsSt.state) || 0;
    const schedPortionsAttr = todayPortionsSt.attributes?.scheduled_portions;
    const manualPortionsAttr = todayPortionsSt.attributes?.manual_portions;
    const todayKey = getTodayWeekdayKey();

    let planned = 0;
    for (const s of schedules) {
      const enSt = this._stateObj(s.enabled);
      if (!enSt || enSt.state !== "on") continue;
      const days = enSt.attributes?.days;
      if (Array.isArray(days) && days.length > 0 && !days.includes(todayKey)) continue;
      const pSt = this._stateObj(s.portions);
      planned += Number(pSt?.state) || 0;
    }

    const gpp = this._getGramsMultiplier(entities);
    const pct = planned > 0 ? Math.min(100, Math.round((dispensed / planned) * 100)) : dispensed > 0 ? 100 : 0;

    let rightText = planned > 0 ? `${dispensed} / ${planned} portions` : `${dispensed} portions`;
    if (this._config.show_grams) {
      const dispensedG =
        todayFoodSt && !Number.isNaN(Number(todayFoodSt.state))
          ? Math.round(Number(todayFoodSt.state) * 10) / 10
          : gpp !== null
          ? Math.round(dispensed * gpp * 10) / 10
          : null;
      if (dispensedG !== null) {
        if (planned > 0 && gpp !== null) {
          const plannedG = Math.round(planned * gpp * 10) / 10;
          rightText += ` (${dispensedG}g / ${plannedG}g)`;
        } else {
          rightText += ` (${dispensedG}g)`;
        }
      }
    }

    const breakdownParts = [];
    if (schedPortionsAttr !== undefined) breakdownParts.push(`${schedPortionsAttr} scheduled`);
    if (manualPortionsAttr !== undefined) breakdownParts.push(`${manualPortionsAttr} manual`);
    const breakdown = breakdownParts.length ? breakdownParts.join(" · ") : "";

    const bodyHtml = `
      <div class="progress-box">
        ${
          !sec.collapsible
            ? `<div class="progress-head">
                <button type="button" class="link-btn" data-more-info="${escapeHtml(entities.today_portions)}">Today's Intake</button>
                <span class="progress-val">${escapeHtml(rightText)}</span>
              </div>`
            : `<div class="progress-head">
                <span class="micro-note">${escapeHtml(breakdown || "Daily dispensed total")}</span>
                <span class="progress-val">${escapeHtml(rightText)}</span>
              </div>`
        }
        <div class="progress-track">
          <div class="progress-fill" style="width: ${pct}%"></div>
        </div>
        ${!sec.collapsible && breakdown ? `<div class="progress-sub">${escapeHtml(breakdown)}</div>` : ""}
      </div>
    `;

    return this._renderSectionWrapper(sec, {
      title: "Today's Intake",
      titleEntityId: entities.today_portions,
      summary: planned > 0 ? `${dispensed}/${planned}` : `${dispensed} portions`,
      showTitleWhenFixed: false,
      bodyHtml,
    });
  }

  _renderManualFeed(sec, entities) {
    if (!entities.feed) return "";
    const portionsSt = this._stateObj(entities.manual_feed_portions);
    const feedSt = this._stateObj(entities.feed);
    const val = portionsSt ? Math.round(Number(portionsSt.state) || 1) : 1;
    const min = Number(portionsSt?.attributes?.min ?? 1);
    const max = Number(portionsSt?.attributes?.max ?? 9);
    const gpp = this._getGramsMultiplier(entities);
    const lastFed = feedSt ? formatRelativeTime(feedSt.last_changed) : "";
    const gramsNote =
      this._config.show_grams && gpp !== null
        ? ` · ${Math.round(val * gpp * 10) / 10}g`
        : "";

    const feedBtnLabel = this._confirmFeedPending ? `Tap to Confirm (${val})` : `Feed Now`;

    const bodyHtml = `
      <div class="manual-feed">
        <div class="manual-left">
          <div class="stepper">
            <button type="button" class="step-btn" data-action="step-manual" data-delta="-1" ${
              val <= min ? "disabled" : ""
            } aria-label="Decrease portions">−</button>
            <div class="step-val">
              <span class="step-num">${val}</span>
              <span class="step-unit">${val === 1 ? "portion" : "portions"}${escapeHtml(gramsNote)}</span>
            </div>
            <button type="button" class="step-btn" data-action="step-manual" data-delta="1" ${
              val >= max ? "disabled" : ""
            } aria-label="Increase portions">+</button>
          </div>
          ${lastFed !== "—" ? `<div class="micro-note">Last button press ${escapeHtml(lastFed)}</div>` : ""}
        </div>
        <button type="button" class="primary-btn ${this._confirmFeedPending ? "btn-warn" : ""}" data-action="feed-now">
          <ha-icon icon="mdi:food-drumstick"></ha-icon>
          <span>${escapeHtml(feedBtnLabel)}</span>
        </button>
      </div>
    `;

    return this._renderSectionWrapper(sec, {
      title: "Quick Manual Feed",
      summary: `${val} ${val === 1 ? "portion" : "portions"}`,
      showTitleWhenFixed: false,
      bodyHtml,
    });
  }

  _renderSchedules(sec, entities, schedules) {
    if (!schedules.length) return "";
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
      (item) =>
        this._config.show_disabled_schedules ||
        item.enabled ||
        this._editingSlot === item.slot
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

    const actionsHtml = [
      hiddenDisabled.length ? `<span class="micro-note">${hiddenDisabled.length} off</span>` : "",
      nextAddSlot !== null
        ? `<button type="button" class="chip-btn" data-action="add-schedule" data-slot="${nextAddSlot}">+ Add</button>`
        : "",
    ].join("");

    const summary = nextSlot !== null
      ? `${activeCount} active · ${formatCountdown(bestMins)}`
      : `${activeCount} active`;

    return this._renderSectionWrapper(sec, {
      title: "Feeding Schedule",
      summary,
      actionsHtml,
      bodyHtml: `<div class="sched-list">${rowsHtml}${emptyNotice}</div>`,
    });
  }

  _renderLidControls(sec, entities) {
    if (!entities.open_lid && !entities.lid_mode) return "";

    const modeSt = this._stateObj(entities.lid_mode);
    const speedSt = this._stateObj(entities.lid_close_speed);
    const delaySt = this._stateObj(entities.lid_close_delay);
    const isAlwaysOpen = modeSt?.state === "Always Open";

    const buttons = [];
    if (entities.open_lid) {
      buttons.push(
        `<button type="button" class="outline-btn" data-action="press-button" data-entity="${escapeHtml(entities.open_lid)}">
          <ha-icon icon="mdi:door-open"></ha-icon> Open Lid
        </button>`
      );
    }
    if (entities.close_lid) {
      buttons.push(
        `<button type="button" class="outline-btn" data-action="press-button" data-entity="${escapeHtml(entities.close_lid)}">
          <ha-icon icon="mdi:door-closed"></ha-icon> Close Lid
        </button>`
      );
    }

    const controls = [];
    if (modeSt) {
      const opts = modeSt.attributes?.options || [];
      controls.push(`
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
      controls.push(`
        <label class="ctrl-field">
          <span class="ctrl-label">Close Speed</span>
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
      const min = Number(delaySt.attributes?.min ?? 1);
      const max = Number(delaySt.attributes?.max ?? 15);
      controls.push(`
        <label class="ctrl-field">
          <span class="ctrl-label">Close Delay (s)</span>
          <input type="number" class="ctrl-input" data-action="set-number" data-entity="${escapeHtml(entities.lid_close_delay)}" min="${min}" max="${max}" step="1" value="${escapeHtml(delaySt.state)}" />
        </label>
      `);
    }

    const bodyHtml = `
      ${buttons.length ? `<div class="lid-buttons">${buttons.join("")}</div>` : ""}
      ${controls.length ? `<div class="ctrl-grid">${controls.join("")}</div>` : ""}
    `;

    return this._renderSectionWrapper(sec, {
      title: "RFID Lid Controls",
      summary: modeSt?.state || "",
      bodyHtml,
    });
  }

  _renderEatingStats(sec, entities) {
    const tiles = [];

    const countSt = this._stateObj(entities.eating_count);
    const durSt = this._stateObj(entities.eating_duration);
    const leftCount = this._stateObj(entities.left_eating_count);
    const leftDur = this._stateObj(entities.left_eating_duration);
    const rightCount = this._stateObj(entities.right_eating_count);
    const rightDur = this._stateObj(entities.right_eating_duration);
    const lastMealSt = this._stateObj(entities.last_meal);
    const lastSchedSt = this._stateObj(entities.last_scheduled_feed);
    const lastManualSt = this._stateObj(entities.last_manual_feed);

    if (countSt && countSt.state !== "unavailable") {
      tiles.push(this._statTile(entities.eating_count, "Meals Today", countSt.state));
    }
    if (durSt && durSt.state !== "unavailable") {
      const label = entities.lid ? "Avg Meal" : "Eating Time";
      tiles.push(this._statTile(entities.eating_duration, label, formatDurationSeconds(durSt.state)));
    }
    if (leftCount && leftCount.state !== "unavailable") {
      tiles.push(this._statTile(entities.left_eating_count, "Left Meals", leftCount.state));
    }
    if (leftDur && leftDur.state !== "unavailable") {
      tiles.push(this._statTile(entities.left_eating_duration, "Left Time", formatDurationSeconds(leftDur.state)));
    }
    if (rightCount && rightCount.state !== "unavailable") {
      tiles.push(this._statTile(entities.right_eating_count, "Right Meals", rightCount.state));
    }
    if (rightDur && rightDur.state !== "unavailable") {
      tiles.push(this._statTile(entities.right_eating_duration, "Right Time", formatDurationSeconds(rightDur.state)));
    }
    if (lastMealSt && lastMealSt.state !== "unavailable" && lastMealSt.state !== "unknown") {
      tiles.push(this._statTile(entities.last_meal, "Last Meal", formatDurationSeconds(lastMealSt.state)));
    }
    if (lastSchedSt && lastSchedSt.state !== "unavailable" && lastSchedSt.state !== "unknown") {
      tiles.push(this._statTile(entities.last_scheduled_feed, "Last Scheduled", formatRelativeTime(lastSchedSt.state)));
    }
    if (lastManualSt && lastManualSt.state !== "unavailable" && lastManualSt.state !== "unknown") {
      tiles.push(this._statTile(entities.last_manual_feed, "Last Manual", formatRelativeTime(lastManualSt.state)));
    }

    if (!tiles.length) return "";
    const summaryParts = [];
    if (countSt && countSt.state !== "unavailable") summaryParts.push(`${countSt.state} meals`);
    if (durSt && durSt.state !== "unavailable") summaryParts.push(formatDurationSeconds(durSt.state));

    return this._renderSectionWrapper(sec, {
      title: "Eating & Feed Stats",
      summary: summaryParts.join(" · "),
      bodyHtml: `<div class="stats-grid">${tiles.join("")}</div>`,
    });
  }

  _statTile(entityId, label, value) {
    return `
      <button type="button" class="stat-tile" data-more-info="${escapeHtml(entityId)}">
        <span class="stat-label">${escapeHtml(label)}</span>
        <span class="stat-val">${escapeHtml(value)}</span>
      </button>
    `;
  }

  _renderSettings(sec, entities) {
    const mealCallEid = entities.meal_call || entities.meal_call_sound;
    const hasAny =
      mealCallEid ||
      entities.grams_per_portion ||
      entities.button_lockout ||
      entities.set_food_remaining ||
      entities.reset_desiccant;
    if (!hasAny) return "";

    const bodyParts = [];
    const summaryParts = [];
    if (mealCallEid) {
      const st = this._stateObj(mealCallEid);
      if (st) {
        summaryParts.push(st.state);
        const opts = st.attributes?.options || [];
        bodyParts.push(`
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
        summaryParts.push(`${st.state}g/portion`);
        bodyParts.push(`
          <label class="ctrl-field">
            <span class="ctrl-label">Grams / Portion</span>
            <input type="number" class="ctrl-input" data-action="set-number" data-entity="${escapeHtml(entities.grams_per_portion)}" min="${st.attributes?.min ?? 0.1}" max="${st.attributes?.max ?? 100}" step="${st.attributes?.step ?? 0.1}" value="${escapeHtml(st.state)}" />
          </label>
        `);
      }
    }

    if (entities.set_food_remaining) {
      const st = this._stateObj(entities.set_food_remaining);
      if (st && st.state !== "unavailable") {
        bodyParts.push(`
          <label class="ctrl-field">
            <span class="ctrl-label">Food Remaining (%)</span>
            <input type="number" class="ctrl-input" data-action="set-number" data-entity="${escapeHtml(entities.set_food_remaining)}" min="0" max="100" step="1" value="${escapeHtml(st.state)}" />
          </label>
        `);
      }
    }

    const rowControls = [];
    if (entities.button_lockout) {
      const st = this._stateObj(entities.button_lockout);
      if (st && st.state !== "unavailable") {
        rowControls.push(`
          <div class="toggle-row">
            <span>Button Lockout</span>
            <label class="switch">
              <input type="checkbox" data-action="toggle-switch" data-entity="${escapeHtml(entities.button_lockout)}" ${st.state === "on" ? "checked" : ""} />
              <span class="slider"></span>
            </label>
          </div>
        `);
      }
    }

    if (entities.reset_desiccant) {
      const label = this._confirmDesiccantPending ? "Tap to Confirm Desiccant Reset" : "Reset Desiccant Timer";
      rowControls.push(`
        <button type="button" class="outline-btn ${this._confirmDesiccantPending ? "btn-warn" : ""}" data-action="reset-desiccant" data-entity="${escapeHtml(entities.reset_desiccant)}">
          <ha-icon icon="mdi:refresh"></ha-icon> ${escapeHtml(label)}
        </button>
      `);
    }

    const bodyHtml = `
      <div class="drawer-body">
        ${bodyParts.length ? `<div class="ctrl-grid">${bodyParts.join("")}</div>` : ""}
        ${rowControls.join("")}
      </div>
    `;

    return this._renderSectionWrapper(sec, {
      title: "Device Settings",
      summary: summaryParts.join(" · "),
      bodyHtml,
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
      let badgeClass = "ev-eat";
      let icon = "mdi:silverware-fork-knife";
      if (code === "1_1") {
        badgeClass = "ev-sched";
        icon = "mdi:calendar-clock";
      } else if (code === "1_2") {
        badgeClass = "ev-manual";
        icon = "mdi:hand-pointing-down";
      } else if (code === "1_9") {
        badgeClass = "ev-left";
        icon = "mdi:arrow-left-bold-circle-outline";
      } else if (code === "1_10") {
        badgeClass = "ev-right";
        icon = "mdi:arrow-right-bold-circle-outline";
      }
      return `
        <div class="ev-row ${badgeClass}">
          <span class="ev-icon"><ha-icon icon="${icon}"></ha-icon></span>
          <span class="ev-desc">${escapeHtml(ev.eventDesc || code)}</span>
          <span class="ev-time">${escapeHtml(formatEventTime(ev.createTime, use24h))}</span>
        </div>
      `;
    });

    const bodyHtml = rows.length
      ? `<div class="ev-list">${rows.join("")}</div>`
      : `<div class="empty-msg">No events recorded yet today.</div>`;

    return this._renderSectionWrapper(sec, {
      title: `Today's Activity (${rawEvents.length})`,
      titleEntityId: entities.today_events,
      summary: `${rawEvents.length} events`,
      bodyHtml,
    });
  }

  _bindEvents(resolved) {
    const root = this.shadowRoot;
    if (!root) return;

    root.querySelectorAll("[data-more-info]").forEach((el) => {
      el.addEventListener("click", () => {
        this._openMoreInfo(el.getAttribute("data-more-info"));
      });
    });

    root.querySelectorAll('[data-action="toggle-section"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        const secId = btn.getAttribute("data-section");
        const sec = (this._sections || []).find((s) => s.id === secId);
        if (!sec) return;
        this._sectionOpen.set(secId, !this._isSectionOpen(sec));
        this._render(resolved);
      });
    });

    root.querySelectorAll('[data-action="step-manual"]').forEach((btn) => {
      btn.addEventListener("click", () => {
        const eid = resolved.entities.manual_feed_portions;
        const st = this._stateObj(eid);
        if (!st) return;
        const delta = Number(btn.getAttribute("data-delta"));
        const cur = Math.round(Number(st.state) || 1);
        const min = Number(st.attributes?.min ?? 1);
        const max = Number(st.attributes?.max ?? 9);
        const next = Math.max(min, Math.min(max, cur + delta));
        if (next !== cur) {
          this._callService("number", "set_value", { entity_id: eid, value: next });
        }
      });
    });

    const feedBtn = root.querySelector('[data-action="feed-now"]');
    if (feedBtn) {
      feedBtn.addEventListener("click", () => {
        if (this._config.confirm_manual_feed && !this._confirmFeedPending) {
          this._confirmFeedPending = true;
          clearTimeout(this._confirmFeedTimer);
          this._confirmFeedTimer = setTimeout(() => {
            this._confirmFeedPending = false;
            this._render();
          }, 3500);
          this._render();
          return;
        }
        clearTimeout(this._confirmFeedTimer);
        this._confirmFeedPending = false;
        this._callService("button", "press", { entity_id: resolved.entities.feed });
      });
    }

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
        this._sectionOpen.set("schedules", true);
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
      case "status_chips":
        return this._renderStatusChips(sec, entities);
      case "daily_progress":
        return this._renderDailyProgress(sec, entities, schedules);
      case "manual_feed":
        return this._renderManualFeed(sec, entities);
      case "schedules":
        return this._renderSchedules(sec, entities, schedules);
      case "lid_controls":
        return this._renderLidControls(sec, entities);
      case "eating_stats":
        return this._renderEatingStats(sec, entities);
      case "settings":
        return this._renderSettings(sec, entities);
      case "activity_log":
        return this._renderActivityLog(sec, entities);
      default:
        return "";
    }
  }

  _render(preResolved = null) {
    if (!this.shadowRoot) return;
    const resolved = preResolved || this._resolveDeviceAndEntities();

    if (!this._hass || !resolved.deviceId || !Object.keys(resolved.entities).length) {
      this.shadowRoot.innerHTML = `
        <style>${CARD_STYLES}</style>
        <ha-card>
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

    this.shadowRoot.innerHTML = `
      <style>${CARD_STYLES}</style>
      <ha-card>
        <div class="card-pad">
          ${this._renderHeader(resolved.device, resolved.entities)}
          ${bodyHtml}
        </div>
      </ha-card>
    `;
    this._bindEvents(resolved);
  }
}

const CARD_STYLES = `
  :host {
    display: block;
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
    align-items: flex-start;
    gap: 12px;
    flex-wrap: wrap;
  }
  .title-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .title-icon {
    color: var(--primary-color);
    --mdc-icon-size: 26px;
  }
  .title {
    font-size: 1.15rem;
    font-weight: 600;
    line-height: 1.2;
    color: var(--primary-text-color);
  }
  .subtitle {
    font-size: 0.78rem;
    color: var(--secondary-text-color);
    margin-top: 2px;
  }
  .pills {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    align-items: center;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.25));
    border-radius: 999px;
    padding: 3px 10px;
    font-size: 0.75rem;
    font-weight: 500;
    background: var(--secondary-background-color, rgba(128,128,128,0.08));
    color: var(--primary-text-color);
    cursor: pointer;
    --mdc-icon-size: 14px;
  }
  .pill-ok { border-color: color-mix(in srgb, var(--success-color, #2e7d32) 45%, transparent); }
  .pill-danger {
    background: color-mix(in srgb, var(--error-color, #d32f2f) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #d32f2f) 45%, transparent);
    color: var(--error-color, #d32f2f);
  }
  .pill-accent {
    background: color-mix(in srgb, var(--primary-color) 15%, transparent);
    border-color: color-mix(in srgb, var(--primary-color) 45%, transparent);
    color: var(--primary-color);
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    display: inline-block;
  }
  .dot-ok { background: var(--success-color, #4caf50); }
  .dot-off { background: var(--error-color, #f44336); }
  .section {
    border-top: 1px solid var(--divider-color, rgba(128,128,128,0.18));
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
  .sec-head-collapsed {
    margin-bottom: 0;
  }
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
    font-size: 0.88rem;
    font-weight: 600;
    color: var(--primary-text-color);
  }
  .sec-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
  .chips {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
    gap: 8px;
  }
  .chip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px 10px;
    border-radius: 10px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.2));
    background: var(--secondary-background-color, rgba(128,128,128,0.06));
    color: var(--primary-text-color);
    cursor: pointer;
    font-size: 0.8rem;
    --mdc-icon-size: 16px;
  }
  .chip-label { color: var(--secondary-text-color); margin-right: auto; }
  .chip-val { font-weight: 600; font-variant-numeric: tabular-nums; }
  .chip-danger { border-color: var(--error-color, #f44336); color: var(--error-color, #f44336); }
  .chip-warn { border-color: var(--warning-color, #ff9800); }
  .progress-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .progress-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
    font-size: 0.85rem;
  }
  .progress-val {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .progress-track {
    height: 8px;
    border-radius: 999px;
    background: var(--secondary-background-color, rgba(128,128,128,0.18));
    overflow: hidden;
  }
  .progress-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--primary-color);
    transition: width 0.3s ease;
  }
  .progress-sub, .micro-note {
    font-size: 0.75rem;
    color: var(--secondary-text-color);
  }
  .manual-feed {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .manual-left {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .stepper {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background: var(--secondary-background-color, rgba(128,128,128,0.1));
    border-radius: 10px;
    padding: 4px;
  }
  .step-btn {
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 8px;
    background: var(--card-background-color, #fff);
    color: var(--primary-text-color);
    font-size: 1.1rem;
    font-weight: 600;
    cursor: pointer;
  }
  .step-btn:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .step-val {
    display: flex;
    align-items: baseline;
    gap: 4px;
    padding: 0 6px;
    font-variant-numeric: tabular-nums;
  }
  .step-num { font-size: 1.05rem; font-weight: 700; }
  .step-unit { font-size: 0.78rem; color: var(--secondary-text-color); }
  .primary-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: none;
    border-radius: 10px;
    padding: 10px 16px;
    background: var(--primary-color);
    color: var(--text-primary-color, #fff);
    font-weight: 600;
    font-size: 0.88rem;
    cursor: pointer;
    --mdc-icon-size: 18px;
  }
  .btn-warn {
    background: var(--warning-color, #ef6c00);
    color: #fff;
  }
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
  .sched-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .sched-item {
    border-radius: 10px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.18));
    background: var(--secondary-background-color, rgba(128,128,128,0.05));
    padding: 8px 10px;
  }
  .sched-item.sched-off { opacity: 0.6; }
  .sched-item.sched-next {
    border-color: color-mix(in srgb, var(--primary-color) 55%, transparent);
    background: color-mix(in srgb, var(--primary-color) 7%, var(--secondary-background-color, transparent));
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
    background: color-mix(in srgb, var(--primary-color) 18%, transparent);
    color: var(--primary-color);
  }
  .sched-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 0.78rem;
    color: var(--secondary-text-color);
  }
  .weekday-pills {
    display: inline-flex;
    gap: 2px;
  }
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
    background: var(--primary-color);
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
  .edit-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .edit-days {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
  }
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
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--text-primary-color, #fff);
  }
  .edit-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .switch {
    position: relative;
    display: inline-block;
    width: 40px;
    height: 22px;
    flex-shrink: 0;
  }
  .switch input {
    opacity: 0;
    width: 0;
    height: 0;
  }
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
  .switch input:checked + .slider {
    background: var(--primary-color);
  }
  .switch input:checked + .slider::before {
    transform: translateX(18px);
  }
  .lid-buttons {
    display: flex;
    gap: 8px;
    margin-bottom: 8px;
    flex-wrap: wrap;
  }
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(105px, 1fr));
    gap: 8px;
  }
  .stat-tile {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid var(--divider-color, rgba(128,128,128,0.18));
    background: var(--secondary-background-color, rgba(128,128,128,0.05));
    color: var(--primary-text-color);
    cursor: pointer;
  }
  .stat-label { font-size: 0.72rem; color: var(--secondary-text-color); }
  .stat-val { font-size: 0.92rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .drawer-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .toggle-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.85rem;
  }
  .ev-list {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .ev-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 0.8rem;
    background: var(--secondary-background-color, rgba(128,128,128,0.06));
  }
  .ev-sched { border-left: 3px solid var(--primary-color); }
  .ev-manual { border-left: 3px solid var(--accent-color, #ff9800); }
  .ev-eat { border-left: 3px solid var(--success-color, #4caf50); }
  .ev-left { border-left: 3px solid #fb8c00; }
  .ev-right { border-left: 3px solid #42a5f5; }
  .ev-icon {
    color: var(--secondary-text-color);
    display: inline-flex;
    --mdc-icon-size: 16px;
  }
  .ev-desc { flex: 1; }
  .ev-time {
    color: var(--secondary-text-color);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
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
      { name: "show_header", selector: { boolean: {} } },
    ],
  },
];

const OPTIONS_SCHEMA = [
  {
    type: "grid",
    schema: [
      { name: "show_grams", selector: { boolean: {} } },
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
  show_header: "Show Card Header & Status Pills",
  show_grams: "Show Weight Estimates (grams)",
  confirm_manual_feed: "Require Two-Tap Feed Confirmation",
  show_disabled_schedules: "Show Inactive Schedule Slots",
  use_24h_time: "Use 24-Hour Time Format",
  activity_log_limit: "Activity Log Max Rows",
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
  .sec-row.sec-disabled {
    opacity: 0.58;
  }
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
  .sec-info {
    flex: 1;
    min-width: 0;
  }
  .sec-name {
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--primary-text-color);
  }
  .sec-desc {
    font-size: 0.73rem;
    color: var(--secondary-text-color);
  }
  .move-btns {
    display: inline-flex;
    gap: 4px;
  }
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
  .move-btn:disabled {
    opacity: 0.3;
    cursor: default;
  }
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
  .chk-pill.chk-disabled {
    opacity: 0.4;
    cursor: default;
  }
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
    if (this._deviceForm) {
      this._deviceForm.hass = this._hass;
      this._deviceForm.data = this._config;
    }
    if (this._optionsForm) {
      this._optionsForm.hass = this._hass;
      this._optionsForm.data = this._config;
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
            <span class="ed-title">1. Device & Header</span>
          </div>
          <div id="device-form-slot"></div>
        </div>

        <div class="ed-panel">
          <div class="ed-panel-head">
            <span class="ed-title">2. Section Order & Expandability</span>
            <button type="button" class="ed-reset" id="reset-sections">Reset Default</button>
          </div>
          <p class="ed-hint">Drag rows or use arrows to reorder. Toggle visibility, accordion mode, and initial collapsed state.</p>
          <div class="sec-editor-list" id="sections-list"></div>
        </div>

        <details class="ed-panel" open>
          <summary><span class="ed-title">3. Display & Behavior Options</span></summary>
          <div id="options-form-slot"></div>
        </details>
      </div>
    `;

    const deviceForm = document.createElement("ha-form");
    deviceForm.schema = DEVICE_SCHEMA;
    deviceForm.computeLabel = (schema) => EDITOR_LABELS[schema.name] || schema.name;
    deviceForm.addEventListener("value-changed", (ev) => {
      this._emitConfig({ ...this._config, ...(ev.detail?.value || {}) });
    });
    this._deviceForm = deviceForm;
    this.shadowRoot.getElementById("device-form-slot").replaceChildren(deviceForm);

    const optionsForm = document.createElement("ha-form");
    optionsForm.schema = OPTIONS_SCHEMA;
    optionsForm.computeLabel = (schema) => EDITOR_LABELS[schema.name] || schema.name;
    optionsForm.addEventListener("value-changed", (ev) => {
      this._emitConfig({ ...this._config, ...(ev.detail?.value || {}) });
    });
    this._optionsForm = optionsForm;
    this.shadowRoot.getElementById("options-form-slot").replaceChildren(optionsForm);

    this.shadowRoot.getElementById("reset-sections").addEventListener("click", () => {
      this._emitConfig({ ...this._config, sections: cloneDefaultSections() });
      this._renderSectionsList();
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
      "Customizable card for HGSmart S25/S30/SF35 feeders with reorderable & collapsible sections, schedules, daily intake, manual feed, lid controls, and activity log.",
  });
}
