"""Frontend Lovelace card registration for HGSmart Pet Feeder."""
from __future__ import annotations

from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant

from .const import DOMAIN

CARD_URL = f"/{DOMAIN}/hgsmart-feeder-card.js"
CARD_VERSION = "0.1.0-dev20261205.7"
CARD_PATH = Path(__file__).parent / "frontend" / "hgsmart-feeder-card.js"
_REGISTERED_KEY = f"{DOMAIN}_frontend_registered"


async def async_register_frontend(hass: HomeAssistant) -> None:
    """Serve the bundled Lovelace card JS and register it as a frontend module."""
    if hass.data.get(_REGISTERED_KEY):
        return
    if getattr(hass, "http", None) is None:
        return
    if not CARD_PATH.is_file():
        return

    await hass.http.async_register_static_paths(
        [StaticPathConfig(CARD_URL, str(CARD_PATH), cache_headers=False)]
    )
    add_extra_js_url(hass, f"{CARD_URL}?v={CARD_VERSION}")
    hass.data[_REGISTERED_KEY] = True
