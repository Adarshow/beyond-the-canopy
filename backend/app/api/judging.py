"""Offline submission evidence for human and automated review."""

import json

from fastapi import APIRouter, Request

from app.api.ghost import Snapshot, download
from app.judging import submission_report

router = APIRouter()


@router.get("/judging")
def judging_report(request: Request, snapshot: Snapshot):
    return submission_report(snapshot, request.app.state.artifacts)


@router.get("/judging/export")
def export_judging_report(request: Request, snapshot: Snapshot):
    report = judging_report(request, snapshot)
    raw = json.dumps(report, indent=2, allow_nan=False).encode()
    return download(raw, "submission_verification.json", "application/json")
