"""
OmniCivic AI -- MongoDB Connection Layer
Async Motor client with lazy singleton pattern.
Collections:
  - reports            (was complaints.json)
  - incidents          (was incidents.json)
  - agent_logs         (was agent_logs.json)
  - memories           (was memory.json)
  - perception_lookup  (was perception_lookup.json) -- read-only reference data
  - departments        (was departments.json)        -- read-only reference data
  - scenarios          (was scenarios.json)          -- read-only reference data
"""

import os
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from dotenv import load_dotenv

load_dotenv()

MONGODB_URI: str = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
MONGODB_DB: str = os.getenv("MONGODB_DB", "omnicivic")

from pymongo import MongoClient

_client: AsyncIOMotorClient | None = None
_sync_client: MongoClient | None = None


def get_client() -> AsyncIOMotorClient:
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(MONGODB_URI, serverSelectionTimeoutMS=5000)
    return _client


def get_db() -> AsyncIOMotorDatabase:
    return get_client()[MONGODB_DB]


def get_sync_client() -> MongoClient:
    global _sync_client
    if _sync_client is None:
        _sync_client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=2000)
    return _sync_client


def get_sync_db():
    return get_sync_client()[MONGODB_DB]


# ── Collection accessors ──────────────────────────────────────────────────────

def reports_col():
    return get_db()["reports"]


def incidents_col():
    return get_db()["incidents"]


def agent_logs_col():
    return get_db()["agent_logs"]


def memories_col():
    return get_db()["memories"]


def perception_lookup_col():
    return get_db()["perception_lookup"]


def departments_col():
    return get_db()["departments"]


def scenarios_col():
    return get_db()["scenarios"]


def users_col():
    return get_db()["users"]


async def close_client():
    """Call on app shutdown."""
    global _client, _sync_client
    if _client is not None:
        _client.close()
        _client = None
    if _sync_client is not None:
        _sync_client.close()
        _sync_client = None
