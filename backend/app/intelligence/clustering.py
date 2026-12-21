import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from sklearn.cluster import DBSCAN
from sklearn.decomposition import PCA

from app.data import repository as data
from app.data.schemas import AnalysisResponse, Evidence
from app.intelligence.priority import investigation_priority


def groups(connection, *, eps: float, min_samples: int) -> tuple[list[dict], list[dict]]:
    items = {item.id: item for item in data.observations(connection)}
    results = {item.observation_id: item for item in data.analyses(connection)}
    spaces = defaultdict(list)
    seen_media = set()
    content_digests = {}
    rows = connection.execute("""
        SELECT embeddings.*, path, digest FROM embeddings
        JOIN media_files USING (observation_id, modality)
    """)
    for row in sorted(rows, key=lambda r: (items[r["observation_id"]].created_at, r["observation_id"], r["modality"])):
        result = results[row["observation_id"]]
        if result.status != "novel_candidate":
            continue
        evidence = Evidence.model_validate_json(row["evidence"])
        key = (evidence.modality, evidence.source, evidence.embedding_space or evidence.model_version, len(evidence.embedding))
        path = row["path"]
        if path not in content_digests:
            content_digests[path] = row["digest"]
            if content_digests[path] is None:
                try:
                    with Path(path).open("rb") as handle:
                        content_digests[path] = hashlib.file_digest(handle, "sha256").hexdigest()
                except OSError:
                    content_digests[path] = path
        media = (key, content_digests[path])
        if media in seen_media:
            continue
        seen_media.add(media)
        spaces[key].append((items[result.observation_id], evidence.embedding))

    clusters, outliers = [], []
    for (modality, source, space, dimension), entries in sorted(spaces.items()):
        vectors = np.asarray([vector for _, vector in entries], dtype=float)
        vectors /= np.max(np.abs(vectors), axis=1, keepdims=True)
        vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
        if len(entries) >= min_samples:
            labels = DBSCAN(eps=eps, min_samples=min_samples, metric="cosine").fit_predict(vectors)
        else:
            labels = np.full(len(entries), -1)
        coordinates = np.zeros((len(entries), 2))
        if len(entries) > 1 and np.any(vectors != vectors[0]):
            components = min(2, len(entries), dimension)
            coordinates[:, :components] = PCA(n_components=components, svd_solver="full").fit_transform(vectors)
        labels_to_members = defaultdict(list)
        projection_id = f"{modality}:{source}:{space}:{dimension}"
        for index, (item, _) in enumerate(entries):
            x, y = coordinates[index]
            member = {
                "observation_id": item.id, "x": float(x), "y": float(y), "site_id": item.site_id,
                "event_id": item.event_id,
                "timestamp": item.timestamp.isoformat() if item.timestamp else None,
            }
            labels_to_members[int(labels[index])].append(member)
        for label, members in labels_to_members.items():
            ids = [member["observation_id"] for member in members]
            events = {
                ("event", items[key].event_id) if items[key].event_id else ("observation", key)
                for key in ids
            }
            if label == -1 or len(events) < min_samples:
                outliers.extend(
                    {**member, "modality": modality, "inference_source": source, "projection_id": projection_id}
                    for member in members
                )
                continue
            digest = hashlib.sha256(json.dumps([projection_id, sorted(ids)]).encode()).hexdigest()[:16]
            cluster_id = f"BIO-{modality[0].upper()}{digest}"
            dates = Counter(
                items[key].timestamp.date().isoformat() for key in ids if items[key].timestamp
            )
            recurrence = min(1.0, (len(events) - 1) / 4)
            priority = max(
                (clustered_result(results[key], [dict(cluster_id=cluster_id, recurrence=recurrence, member_count=len(ids))])
                 .investigation for key in ids),
                key=lambda investigation: investigation.score,
            )
            clusters.append({
                "cluster_id": cluster_id, "modality": modality, "inference_source": source,
                "projection_id": projection_id, "member_count": len(ids), "event_count": len(events),
                "sites": len({member["site_id"] for member in members if member["site_id"]}),
                "observations_by_date": dict(sorted(dates.items())),
                "average_novelty": sum(results[key].scores.novelty for key in ids) / len(ids),
                "recurrence": recurrence, "priority": priority.priority, "priority_score": priority.score,
                "members": members,
            })
    return clusters, outliers


def rebuild(connection, eps: float, min_samples: int) -> dict:
    clusters, outliers = groups(connection, eps=eps, min_samples=min_samples)
    annotate_links(clusters)
    connection.execute("DELETE FROM clusters")
    connection.executemany(
        "INSERT INTO clusters VALUES (?, ?)",
        [(cluster["cluster_id"], json.dumps(cluster)) for cluster in clusters],
    )
    connection.executemany(
        "INSERT INTO cluster_members VALUES (?, ?)",
        [(cluster["cluster_id"], member["observation_id"]) for cluster in clusters for member in cluster["members"]],
    )
    connection.execute("DELETE FROM cluster_outliers")
    connection.execute("INSERT INTO cluster_outliers VALUES (?)", (json.dumps(outliers),))
    return {"clusters": clusters, "outliers": outliers}


def annotate_links(clusters: list[dict]) -> None:
    # Link only by an explicit event or shared observation. Projections stay separate.
    for cluster in clusters:
        cluster["related_cluster_ids"] = []
    members = defaultdict(list)
    for cluster in clusters:
        for member in cluster["members"]:
            key = ("event", member["event_id"]) if member["event_id"] else ("observation", member["observation_id"])
            members[key].append(cluster)
    for shared in members.values():
        for cluster in shared:
            links = {
                peer["cluster_id"] for peer in shared
                if peer["modality"] != cluster["modality"]
                and peer["inference_source"] == cluster["inference_source"]
            }
            cluster["related_cluster_ids"] = sorted(set(cluster["related_cluster_ids"]) | links)


def list_clusters(connection) -> list[dict]:
    return [json.loads(row[0]) for row in connection.execute("SELECT payload FROM clusters ORDER BY id")]


def clustered_result(result: AnalysisResponse, clusters: list[dict]) -> AnalysisResponse:
    if not clusters or result.status != "novel_candidate":
        return result
    ordered = sorted(clusters, key=lambda cluster: (-cluster["recurrence"], cluster["cluster_id"]))
    primary = ordered[0]
    return result.model_copy(update={
        "cluster_id": primary["cluster_id"], "cluster_ids": [cluster["cluster_id"] for cluster in ordered],
        "explanations": [*result.explanations, f"Similar embeddings occur in {primary['member_count']} cluster observations."],
        "investigation": investigation_priority(
            result.status, result.scores, result.investigation.reason, primary["recurrence"],
            max(result.ecology.score or 0, float(result.fusion.biological_agreement)),
        ),
    })


def cluster_index(clusters: list[dict]) -> dict[str, list[dict]]:
    index = defaultdict(list)
    for cluster in clusters:
        for member in cluster["members"]:
            index[member["observation_id"]].append(cluster)
    return index
