from typing import Dict, List, Tuple

CATEGORIES: Tuple[str, ...] = ("helmet", "vest", "gloves")

# Substring matching → (category, status). Order matters: more specific first.
# `worn` if the model said "this PPE IS present". `not_worn` if class is a NO-* variant.
_NEGATIVE_PREFIXES = ("no-", "no_", "no ")


def _is_negative(name_lower: str) -> bool:
    """True if a class name like 'No-Hardhat' / 'NO-Mask' / 'no_vest' indicates absence."""
    if name_lower.startswith(_NEGATIVE_PREFIXES):
        return True
    # also handle dash-split: 'no-safety vest' → starts with 'no-'
    parts = name_lower.replace("_", "-").split("-")
    return len(parts) > 0 and parts[0] == "no"


def _category_for_class(class_name: str):
    """
    Map a raw model label (e.g. 'Hardhat', 'No-Safety Vest', 'Mask') to
    one of our (category, status) tuples. Returns (None, None) if irrelevant.
    """
    if not class_name:
        return (None, None)

    name = class_name.lower().strip()
    negated = _is_negative(name)

    # helmet family
    if "hardhat" in name or "hard-hat" in name or "helmet" in name:
        return ("helmet", "not_worn" if negated else "worn")

    # vest family — distinguish properly worn from improperly held/draped/unzipped
    if "vest" in name:
        # Explicit improper-wearing class → counts as violation even if vest is visible
        if "improper" in name or "held" in name or "shoulder" in name or "unzipped" in name:
            return ("vest", "not_worn")
        return ("vest", "not_worn" if negated else "worn")

    # gloves family — only "both hands" / "worn" counts as compliant
    if "glove" in name or "gloves" in name:
        _gloves_worn = (
            "both-hands",        # gloves-on-both-hands
            "both_hands",
            "worn",              # Gloves-Worn
        )
        _gloves_violations = (
            "pocket",            # gloves-in-pocket
            "holding",           # holding-gloves-in-hand
            "held",              # Gloves-Held
            "one-hand",          # one-hand-only
            "onehand",
            "one_hand",
            "dangling",
            "partial",
            "improper",
        )
        if any(kw in name for kw in _gloves_violations):
            return ("gloves", "not_worn")
        if any(kw in name for kw in _gloves_worn):
            return ("gloves", "worn")
        return ("gloves", "not_worn" if negated else "worn")

    # one-hand-only has no "glove" in name — catch it explicitly
    if "one-hand" in name or "one_hand" in name:
        return ("gloves", "not_worn")

    return (None, None)


def _containment_ratio(inner_box, outer_box) -> float:
    """Fraction of `inner_box` area that lies inside `outer_box`."""
    ix1, iy1, ix2, iy2 = inner_box
    ox1, oy1, ox2, oy2 = outer_box

    ax1, ay1 = max(ix1, ox1), max(iy1, oy1)
    ax2, ay2 = min(ix2, ox2), min(iy2, oy2)
    iw, ih = max(0, ax2 - ax1), max(0, ay2 - ay1)
    inter = iw * ih

    inner_area = max(1, (ix2 - ix1) * (iy2 - iy1))
    return inter / inner_area


def _status_priority(status: str) -> int:
    """When two PPE detections of same category land on same person, pick by priority."""
    return {"not_worn": 2, "worn": 1, "unknown": 0}.get(status, 0)


def _helmet_on_head(ppe_box, person_box, head_fraction: float = 0.35) -> bool:
    """True only if the helmet bbox centre is within the top head_fraction of the person box.
    Helmets held at chest/waist level fail this check → treated as not_worn."""
    px1, py1, px2, py2 = person_box
    person_h = py2 - py1
    if person_h <= 0:
        return True
    ppe_cy = (ppe_box[1] + ppe_box[3]) / 2.0
    return ppe_cy <= py1 + head_fraction * person_h


def assign_ppe_to_persons(
    detections: Dict,
    min_containment: float = 0.5,
    infer_missing_when_absent: bool = False,
) -> List[Dict]:
    """
    Mutates and returns `detections["persons"]` so each person has a `ppe` field.

    Args:
        detections: see module docstring.
        min_containment: PPE box must overlap a person box by at least this fraction
                         of the PPE box's area to be considered "on" that person.
        infer_missing_when_absent: if True, any category that ended up "unknown"
                                   becomes "not_worn". Use this for models that only
                                   emit positive PPE classes (no NO-* variants).
    """
    persons = detections.get("persons", []) or []
    ppe_dets = detections.get("ppe", []) or []

    # Initialize each person with all categories = unknown
    for p in persons:
        p["ppe"] = {cat: {"status": "unknown", "confidence": 0.0} for cat in CATEGORIES}

    # Assign each PPE detection to the best-matching person
    for d in ppe_dets:
        cat, status = _category_for_class(d.get("class_name", ""))
        if cat is None:
            continue

        ppe_box = d["bbox"]
        conf = float(d.get("confidence", 0.0))

        best_idx = -1
        best_score = min_containment
        for i, p in enumerate(persons):
            score = _containment_ratio(ppe_box, p["bbox"])
            if score > best_score:
                best_score = score
                best_idx = i

        if best_idx < 0:
            continue

        # Helmet held in hand (bbox centre below head region) counts as a violation.
        if cat == "helmet" and status == "worn":
            if not _helmet_on_head(ppe_box, persons[best_idx]["bbox"]):
                status = "not_worn"

        cur = persons[best_idx]["ppe"][cat]
        # Higher priority status wins. Within same status, higher confidence wins.
        if (
            _status_priority(status) > _status_priority(cur["status"])
            or (
                _status_priority(status) == _status_priority(cur["status"])
                and conf > cur["confidence"]
            )
        ):
            persons[best_idx]["ppe"][cat] = {"status": status, "confidence": conf}

    # Optional: convert "unknown" to "not_worn" for models without NO-* labels
    if infer_missing_when_absent:
        for p in persons:
            for cat in CATEGORIES:
                if p["ppe"][cat]["status"] == "unknown":
                    p["ppe"][cat] = {"status": "not_worn", "confidence": 0.0}

    return persons
