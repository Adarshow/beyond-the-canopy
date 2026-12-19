from app.data.schemas import Investigation, Scores, Status


def investigation_priority(
    status: Status, scores: Scores, reason: str, recurrence: float = 0, support: float = 0
) -> Investigation:
    if status == "ambiguous":
        return Investigation(score=0, priority="review", reason=reason)
    if status != "novel_candidate":
        return Investigation(score=0, priority="low", reason=reason)
    value = round(100 * (
        0.35 * scores.novelty + 0.25 * scores.biological + 0.20 * recurrence
        + 0.10 * scores.quality + 0.10 * support
    ))
    priority = "high" if value >= 80 else "medium" if value >= 60 else "low"
    return Investigation(score=value, priority=priority, reason=reason)
