"""
OmniCivic AI -- Speech-to-Text Engine Abstraction & Wispr Flow Proxy
Tiers:
1. wispr   -> Wispr Flow REST API (when WISPR_API_KEY is configured)
2. browser -> Browser Web Speech API (client-side)
3. text    -> Typed text / demo voice note (always available)
"""

import os
import time
import base64
import struct
import asyncio
import logging
from typing import Optional

import httpx

logger = logging.getLogger("omnicivic.voice.engines")

MAX_WAV_BYTES = 2 * 1024 * 1024  # 2 MB cap


def get_wispr_api_base() -> str:
    return os.getenv("WISPR_API_BASE", "https://platform-api.wisprflow.ai/api/v1/dash").rstrip("/")


def get_engine_order() -> list[str]:
    raw = os.getenv("STT_ENGINE_ORDER", "wispr,browser,text")
    return [e.strip().lower() for e in raw.split(",") if e.strip()]


def is_wispr_configured() -> bool:
    return bool(os.getenv("WISPR_API_KEY", "").strip())


def get_engine_status() -> dict:
    """Return available STT engines without ever leaking WISPR_API_KEY."""
    order = get_engine_order()
    wispr_ready = is_wispr_configured()
    engines = []
    for eng in order:
        if eng == "wispr":
            engines.append({"id": "wispr", "available": wispr_ready, "label": "Wispr Flow"})
        elif eng == "browser":
            engines.append({"id": "browser", "available": True, "label": "Browser Speech"})
        elif eng == "text":
            engines.append({"id": "text", "available": True, "label": "Typed / Demo"})
    return {
        "order": order,
        "wispr_available": wispr_ready,
        "engines": engines,
    }


def validate_wav_bytes(wav_bytes: bytes) -> Optional[str]:
    """
    Validate RIFF/WAVE 16 kHz, mono, 16-bit PCM WAV header.
    Returns error code string or None if valid.
    """
    if len(wav_bytes) > MAX_WAV_BYTES:
        return "audio_too_large"
    if len(wav_bytes) < 44:
        return "audio_invalid"
    if wav_bytes[0:4] != b"RIFF" or wav_bytes[8:12] != b"WAVE":
        return "audio_invalid"

    # Parse chunks to find fmt
    offset = 12
    fmt_found = False
    while offset + 8 <= len(wav_bytes):
        chunk_id = wav_bytes[offset:offset + 4]
        chunk_size = struct.unpack("<I", wav_bytes[offset + 4:offset + 8])[0]
        if chunk_id == b"fmt ":
            if chunk_size < 16 or offset + 8 + 16 > len(wav_bytes):
                return "audio_invalid"
            audio_format, num_channels, sample_rate, _byte_rate, _block_align, bits_per_sample = struct.unpack(
                "<HHIIHH", wav_bytes[offset + 8:offset + 24]
            )
            if audio_format != 1 or num_channels != 1 or sample_rate != 16000 or bits_per_sample != 16:
                return "audio_invalid"
            fmt_found = True
            break
        offset += 8 + chunk_size + (chunk_size % 2)

    return None if fmt_found else "audio_invalid"


class WisprError(Exception):
    def __init__(self, code: str, message: str):
        self.code = code
        self.message = message
        super().__init__(message)


async def transcribe_with_wispr(
    audio_wav_base64: str,
    language: Optional[list[str]] = None,
    transport: Optional[httpx.AsyncBaseTransport] = None,
) -> dict:
    """
    Proxy 16 kHz mono PCM WAV audio to Wispr Flow REST API.
    Never logs audio_wav_base64 or WISPR_API_KEY.
    """
    api_key = os.getenv("WISPR_API_KEY", "").strip()
    if not api_key:
        raise WisprError("wispr_not_configured", "Wispr Flow is not configured on the server.")

    # Decode base64 & validate WAV
    try:
        # Strip data URL prefix if accidentally included
        b64_clean = audio_wav_base64.split(",", 1)[-1].strip()
        wav_bytes = base64.b64decode(b64_clean, validate=True)
    except Exception:
        raise WisprError("audio_invalid", "Invalid base64 audio payload.")

    wav_err = validate_wav_bytes(wav_bytes)
    if wav_err:
        msg = "Audio exceeds 2 MB limit." if wav_err == "audio_too_large" else "Audio must be 16 kHz mono 16-bit PCM WAV."
        raise WisprError(wav_err, msg)

    url = f"{get_wispr_api_base()}/api"
    payload: dict = {"audio": b64_clean}
    if language:
        payload["language"] = language
    payload["context"] = {"app": {"name": "Mohalla Awaaz", "type": "other"}}

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    start = time.perf_counter()
    last_exc: Optional[Exception] = None
    max_attempts = 2  # 1 initial + 1 retry on 429/5xx

    async with httpx.AsyncClient(timeout=15.0, transport=transport) as client:
        for attempt in range(max_attempts):
            try:
                resp = await client.post(url, json=payload, headers=headers)
                latency_ms = int((time.perf_counter() - start) * 1000)

                if resp.status_code == 200:
                    try:
                        data = resp.json()
                    except Exception:
                        raise WisprError("wispr_unavailable", "Invalid response from speech service.")
                    text = (data.get("text") or "").strip()
                    detected = data.get("detected_language") or (language[0] if language else "unknown")
                    logger.info(
                        "wispr_transcribe status=200 bytes=%d latency_ms=%d",
                        len(wav_bytes),
                        latency_ms,
                    )
                    return {
                        "text": text,
                        "detected_language": detected,
                        "engine": "wispr_flow",
                        "latency_ms": latency_ms,
                    }

                if resp.status_code in (401, 403):
                    logger.warning("wispr_transcribe status=%d bytes=%d", resp.status_code, len(wav_bytes))
                    raise WisprError("wispr_unauthorized", "Speech service authorization failed.")

                if resp.status_code == 413:
                    raise WisprError("audio_too_large", "Audio payload too large for speech service.")

                if resp.status_code == 429 or resp.status_code >= 500:
                    if attempt < max_attempts - 1:
                        await asyncio.sleep(0.5)
                        continue
                    code = "wispr_rate_limited" if resp.status_code == 429 else "wispr_unavailable"
                    logger.warning("wispr_transcribe status=%d bytes=%d", resp.status_code, len(wav_bytes))
                    raise WisprError(code, "Speech service temporarily unavailable.")

                raise WisprError("wispr_unavailable", "Speech service returned an error.")

            except WisprError:
                raise
            except httpx.TimeoutException as exc:
                last_exc = exc
                if attempt < max_attempts - 1:
                    await asyncio.sleep(0.5)
                    continue
                logger.warning("wispr_transcribe status=timeout bytes=%d", len(wav_bytes))
                raise WisprError("timeout", "Speech service timed out.")
            except httpx.HTTPError as exc:
                last_exc = exc
                logger.warning("wispr_transcribe status=network_error bytes=%d", len(wav_bytes))
                raise WisprError("wispr_unavailable", "Could not reach speech service.")

    raise WisprError("wispr_unavailable", f"Speech service unavailable: {last_exc}")
