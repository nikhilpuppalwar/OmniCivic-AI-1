"""
OmniCivic AI -- Safe Incident Deduplication Script
Dry-run by default. Pass --apply to execute merges in MongoDB.

Usage:
  python -m scripts.dedupe_incidents           # Dry run
  python -m scripts.dedupe_incidents --apply   # Apply merges
"""

import argparse
import asyncio
import math
import os
import sys
from datetime import datetime, timezone, timedelta

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from db import incidents_col, reports_col, agent_logs_col

IST = timezone(timedelta(hours=5, minutes=30))


def _now_ist() -> str:
    return datetime.now(IST).isoformat()


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


async def dedupe_incidents(apply: bool = False) -> dict:
    """Find duplicate/overlapping active incidents and merge into the oldest."""
    all_incs = await incidents_col().find({"status": {"$ne": "MERGED_INTO"}}, {"_id": 0}).to_list(None)
    all_incs.sort(key=lambda x: x.get("created_at", "") or x.get("incident_id", ""))

    groups: list[list[dict]] = []
    for inc in all_incs:
        rids = set(inc.get("connected_reports", []))
        c = inc.get("cluster", {})
        lat, lon = c.get("center_lat"), c.get("center_lon")

        placed = False
        for grp in groups:
            rep_inc = grp[0]
            rep_rids = set(rep_inc.get("connected_reports", []))
            rc = rep_inc.get("cluster", {})
            rlat, rlon = rc.get("center_lat"), rc.get("center_lon")
            overlap = bool(rids & rep_rids)
            close = (
                lat is not None and lon is not None and rlat is not None and rlon is not None
                and _haversine_m(lat, lon, rlat, rlon) <= 180
            )
            if overlap or close:
                grp.append(inc)
                placed = True
                break
        if not placed:
            groups.append([inc])

    merges = []
    for grp in groups:
        if len(grp) <= 1:
            continue
        primary = grp[0]
        dups = grp[1:]
        primary_id = primary["incident_id"]
        dup_ids = [d["incident_id"] for d in dups]

        union_reports = list(primary.get("connected_reports", []))
        for d in dups:
            for r in d.get("connected_reports", []):
                if r not in union_reports:
                    union_reports.append(r)

        merges.append({
            "keep": primary_id,
            "merge_into_keep": dup_ids,
            "connected_reports_count": len(union_reports),
        })

        if apply:
            await incidents_col().update_one(
                {"incident_id": primary_id},
                {"$set": {
                    "connected_reports": union_reports,
                    "cluster.report_count": len(union_reports),
                    "updated_at": _now_ist(),
                }},
            )
            for did in dup_ids:
                await incidents_col().update_one(
                    {"incident_id": did},
                    {"$set": {
                        "status": "MERGED_INTO",
                        "merged_into": primary_id,
                        "updated_at": _now_ist(),
                    }},
                )
            for rid in union_reports:
                await reports_col().update_one(
                    {"report_id": rid},
                    {"$set": {"linked_incident_id": primary_id, "status": "LINKED_TO_INCIDENT"}},
                )
            await agent_logs_col().insert_one({
                "timestamp": _now_ist(),
                "agent": "DEDUPE_MIGRATION",
                "message": f"Merged duplicate incidents {dup_ids} into {primary_id}.",
                "decision": "INCIDENTS_MERGED",
                "evidence_used": [f"Union of {len(union_reports)} connected reports"],
                "confidence": 1.0,
                "recommended_action": "None",
            })

    summary = {
        "mode": "apply" if apply else "dry-run",
        "total_active_before": len(all_incs),
        "groups_after": len(groups),
        "merges": merges,
    }
    print(summary)
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="Apply merges to MongoDB")
    args = parser.parse_args()
    asyncio.run(dedupe_incidents(apply=args.apply))
