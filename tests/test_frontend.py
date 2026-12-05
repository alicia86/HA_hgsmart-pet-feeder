"""Tests for bundling and registering the HGSmart Lovelace card."""

from unittest.mock import AsyncMock, MagicMock, patch

from custom_components.hgsmart.const import DOMAIN
from custom_components.hgsmart.frontend import (
    CARD_PATH,
    CARD_URL,
    CARD_VERSION,
    async_register_frontend,
)


def test_card_asset_exists() -> None:
    """Bundled Lovelace card ES modules exist and register expected elements."""
    assert CARD_PATH.is_file()
    source = CARD_PATH.read_text(encoding="utf-8")
    assert "hgsmart-feeder-card-mini" in source
    for symbol in (
        "getConfigElement",
        "ha-form",
        "DEFAULT_SECTIONS",
        "normalizeSections",
        "meal_progress",
        "quick_actions",
        "showModal",
        "_renderFeedModal",
        "_mountSettingsCard",
    ):
        assert symbol in source


async def test_register_frontend_skips_when_http_missing(hass) -> None:
    """Tests or headless setups without hass.http do not fail."""
    assert getattr(hass, "http", None) is None
    await async_register_frontend(hass)
    assert not hass.data.get(f"{DOMAIN}_frontend_registered")


async def test_register_frontend_registers_static_path_and_js_once(hass) -> None:
    """Static paths and extra JS module URLs are registered idempotently."""
    hass.http = MagicMock()
    hass.http.async_register_static_paths = AsyncMock()

    with patch("custom_components.hgsmart.frontend.add_extra_js_url") as mock_add_js:
        await async_register_frontend(hass)
        await async_register_frontend(hass)

    hass.http.async_register_static_paths.assert_awaited_once()
    static_configs = hass.http.async_register_static_paths.call_args.args[0]
    assert len(static_configs) == 1
    assert static_configs[0].url_path == CARD_URL
    assert static_configs[0].path == str(CARD_PATH)

    mock_add_js.assert_called_once_with(hass, f"{CARD_URL}?v={CARD_VERSION}")
    assert hass.data[f"{DOMAIN}_frontend_registered"] is True
