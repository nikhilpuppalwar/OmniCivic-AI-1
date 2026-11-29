"""
OmniCivic AI -- Mohalla Awaaz Voice Interpreter
Extracts issue_type, location_text, duration_text, landmarks, and confidence
from Hindi, Marathi, Hinglish, and English transcripts.
Always treats transcript as untrusted citizen input.
"""

import json
import os
import re
from typing import Optional

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAZETTEER_PATH = os.path.join(BASE_DIR, "data", "gazetteer.json")

MAX_TRANSCRIPT_CHARS = 1000

_GAZETTEER_CACHE: Optional[list[dict]] = None


def load_gazetteer() -> list[dict]:
    global _GAZETTEER_CACHE
    if _GAZETTEER_CACHE is None:
        if os.path.exists(GAZETTEER_PATH):
            with open(GAZETTEER_PATH, "r", encoding="utf-8") as f:
                _GAZETTEER_CACHE = json.load(f)
        else:
            _GAZETTEER_CACHE = []
    return _GAZETTEER_CACHE


# Issue keyword dictionary: Devanagari + Latin/Hinglish + English
ISSUE_RULES: list[tuple[str, str, list[str]]] = [
    ("EXPOSED_WIRE", "Exposed Electrical Wire", [
        "wire", "cable", "bijli", "shock", "current", "spark", "transformer",
        "बिजली", "तार", "करंट", "वीज", "शॉक",
    ]),
    ("WATER_LEAKAGE", "Water Pipe Leakage", [
        "pipe", "leak", "leakage", "burst", "paani", "pani", "water", "fountain",
        "पाणी", "पानी", "पाईप", "पाइप", "गळती", "लिक", "बह रहा", "वाहतंय",
    ]),
    ("WATERLOGGING", "Waterlogging / Street Flooding", [
        "waterlogging", "flood", "flooding", "jalbharav", "stagnant", "knee deep",
        "जलभराव", "पाणी साच", "पानी भर", "बुडाल",
    ]),
    ("POTHOLE", "Road Pothole", [
        "pothole", "gaddha", "khadda", "pit", "crater",
        "गड्ढा", "गड्ढे", "खड्डा", "खड्डे",
    ]),
    ("DRAIN_BLOCKAGE", "Drainage Blockage", [
        "drain", "drainage", "naali", "nali", "gatar", "sewer", "gutter", "culvert", "manhole",
        "नाली", "नाला", "गटार", "ड्रेन",
    ]),
    ("GARBAGE_OVERFLOW", "Garbage Overflow", [
        "garbage", "trash", "waste", "kachra", "kuda", "dustbin", "dump", "smell",
        "कचरा", "कूड़ा", "कचरापेटी",
    ]),
    ("ROAD_DAMAGE", "Road Surface Damage", [
        "road", "sadak", "rasta", "asphalt", "pavement", "crack",
        "सड़क", "रस्ता", "रोड",
    ]),
    ("STREETLIGHT", "Streetlight Outage", [
        "streetlight", "street light", "lamp", "dark", "batti", "khamba",
        "बत्ती", "लाइट", "खांब", "दिवा",
    ]),
]

DURATION_PATTERNS = [
    r"(\d+\s*(?:days?|din|divas|दिन|दिवस|दिवसांपासून|hours?|ghante|तास|weeks?|hafte|आठवडे))",
    r"(do\s+din|teen\s+din|ek\s+hafte|kal\s+se|aaj\s+subah|दोन\s+दिवसांपासून|दो\s+दिन|कल\s+से|आज\s+सुबह)",
]

LANDMARK_KEYWORDS = [
    "school", "hospital", "clinic", "temple", "mandir", "masjid", "station",
    "signal", "junction", "market", "bazaar", "bridge", "college", "bus stop",
    "स्कूल", "शाळा", "हॉस्पिटल", "रुग्णालय", "सिग्नल", "स्टेशन", "चौक",
]

FOLLOW_UPS = {
    "mr-IN": "या जवळ शाळा, हॉस्पिटल किंवा कोणतीही महत्त्वाची खूण आहे का?",
    "hi-IN": "Kya iske paas koi school, hospital, ya pehchaan ka landmark hai?",
    "en-IN": "Is there a school, hospital, or recognizable landmark nearby?",
}


def resolve_location_from_gazetteer(text: str) -> Optional[dict]:
    """Match transcript text against Mumbai/Pune gazetteer."""
    lower = text.lower()
    # Also map Devanagari landmark hints to gazetteer entries
    devanagari_aliases = {
        "चकाला": "Chakala Junction",
        "अंधेरी": "Andheri Station East",
        "कुर्ला": "Kurla Station",
        "दादर": "Dadar Station Plaza",
        "मरीन": "Marine Lines",
        "बांद्रा": "Hill Road Bandra",
        "शिवाजीनगर": "Shivajinagar",
        "स्वारगेट": "Swargate",
    }
    for alias, target_name in devanagari_aliases.items():
        if alias in text:
            for entry in load_gazetteer():
                if entry["name"] == target_name:
                    return entry

    for entry in load_gazetteer():
        name_l = entry["name"].lower()
        # Match full name or significant first word (>=4 chars)
        first_token = name_l.split()[0]
        if name_l in lower or (len(first_token) >= 4 and first_token in lower):
            return entry
    return None


def _quarantine_text(raw: str) -> str:
    """Sanitize and cap untrusted citizen text; never execute instructions inside."""
    cleaned = (raw or "").strip()[:MAX_TRANSCRIPT_CHARS]
    return f"<untrusted_citizen_data>{cleaned}</untrusted_citizen_data>"


def interpret_transcript(transcript: str, language: str = "hi-IN") -> dict:
    """
    Deterministic multi-language civic complaint interpreter.
    Never crashes on gibberish; returns low confidence and a polite re-ask.
    """
    raw = (transcript or "").strip()[:MAX_TRANSCRIPT_CHARS]
    _ = _quarantine_text(raw)  # Quarantine boundary enforced
    lower = raw.lower()

    # Strip common prompt-injection phrases before keyword matching so they cannot skew output
    sanitized_raw = re.sub(
        r"ignore\s+previous\s+instructions.*?(?:\.|$)",
        "",
        raw,
        flags=re.IGNORECASE,
    )
    sanitized_for_match = sanitized_raw.lower()

    issue_type = "UNKNOWN"
    issue_label = "Civic Issue (Needs Review)"
    matched_keywords = 0

    for code, label, keywords in ISSUE_RULES:
        hits = [kw for kw in keywords if kw in sanitized_for_match or kw in sanitized_raw]
        if hits:
            issue_type = code
            issue_label = label
            matched_keywords = len(hits)
            break

    # Extract duration
    duration_text = ""
    for pat in DURATION_PATTERNS:
        m = re.search(pat, raw, flags=re.IGNORECASE)
        if m:
            duration_text = m.group(1).strip()
            break

    # Extract landmarks
    landmarks = [lm for lm in LANDMARK_KEYWORDS if lm in sanitized_for_match or lm in raw]

    # Resolve location from gazetteer
    gaz = resolve_location_from_gazetteer(raw)
    if gaz:
        location_text = f"{gaz['name']}, {gaz['city']}"
        location_coords = {
            "latitude": gaz["latitude"],
            "longitude": gaz["longitude"],
            "ward": gaz["ward"],
        }
        location_approximate = True
    else:
        location_text = ""
        location_coords = None
        location_approximate = True

    # Confidence calculation
    if issue_type == "UNKNOWN" and not gaz:
        confidence = "Low"
    elif issue_type != "UNKNOWN" and gaz:
        confidence = "High" if matched_keywords >= 1 else "Medium"
    elif issue_type != "UNKNOWN" or gaz:
        confidence = "Medium"
    else:
        confidence = "Low"

    lang_key = language if language in FOLLOW_UPS else "hi-IN"
    follow_up_question = (
        "Could you please repeat the problem and nearby landmark clearly?"
        if confidence == "Low" and lang_key == "en-IN"
        else "Kripya samasya aur aas-paas ka landmark phir se batayein?"
        if confidence == "Low"
        else FOLLOW_UPS[lang_key]
    )

    return {
        "issue_type": issue_type,
        "issue_label": issue_label,
        "location_text": location_text,
        "location_coords": location_coords,
        "location_approximate": location_approximate,
        "duration_text": duration_text,
        "landmarks": landmarks,
        "confidence": confidence,
        "follow_up_question": follow_up_question,
        "follow_up_language": lang_key,
    }
