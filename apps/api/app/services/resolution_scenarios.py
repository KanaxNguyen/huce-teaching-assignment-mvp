"""Concrete, authority-ranked ways to staff a class the solver could not assign.

Every scenario states *who* may approve it, *what rule* it bends, and the exact
moves to make. Scenarios that only reshuffle inside the department without
breaking a hard rule come first; anything that bends a rule needs a named
approver and a written reason and is recorded in the audit log. A move that
would put a lecturer in two rooms at once is never offered.
"""
from __future__ import annotations

import hashlib
import json
from secrets import compare_digest
from types import SimpleNamespace
from typing import Any

from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.models.entities import ValidationIssue
from app.optimization.occurrences import are_classes_mergeable, confirmed_merge
from app.services.feasibility import REASON_LABELS
from app.services.assignment_state import approved_override_rules, save_manual_version
from app.services.manual_assignment import (
    OVERRIDE_BYPASSABLE, apply_manual_assignment, assignment_check_context, check_assignment_change,
)

AUTHORITY = {
    1: {"approver": "Trưởng bộ môn", "label": "Trong quyền Trưởng bộ môn",
        "description": "Điều chỉnh trong bộ môn, không vi phạm ràng buộc cứng nào."},
    2: {"approver": "Trưởng bộ môn + giảng viên đồng ý", "label": "Cần giảng viên đồng ý",
        "description": "Vượt lịch bận hoặc khung giờ mà giảng viên đã đăng ký; phải có sự đồng ý của chính giảng viên."},
    3: {"approver": "Trưởng bộ môn (xác nhận chuyên môn)", "label": "Phê duyệt năng lực cho kỳ này",
        "description": "Giảng viên trong bộ môn chưa có năng lực ghi nhận cho môn này; Trưởng bộ môn xác nhận chuyên môn."},
    4: {"approver": "Trưởng khoa", "label": "Mượn giảng viên liên bộ môn",
        "description": "Giảng viên thuộc bộ môn khác; cần Trưởng khoa điều phối và bộ môn kia xác nhận lịch."},
    5: {"approver": "Phòng Đào tạo", "label": "Đổi lịch học hoặc mời thỉnh giảng",
        "description": "Không còn phương án trong khoa; đề nghị Phòng Đào tạo dời lịch lớp hoặc mời giảng viên thỉnh giảng."},
}

# Bending these needs the lecturer's own consent; physical clashes are never bendable.
CONSENT_REASONS = {"HARD_AVAILABILITY_CONFLICT", "HARD_PREFERENCE_CONFLICT"}
APPROVABLE_REASONS = OVERRIDE_BYPASSABLE - {"FORBIDDEN_ASSIGNMENT"}
LOCK_WARNING = "CURRENTLY_LOCKED_TO_OTHER_LECTURER"
MAX_SWAP_CLASSES = 3
MAX_SWAP_CHECKS = 240


def _load(context: dict, lecturer_id: int) -> dict[str, float]:
    groups = [g for cid, g in context["groups"].items() if context["state"].get(cid, (None,))[0] == lecturer_id]
    return {"classes": len(groups), "credits": round(sum(g.credits or 0 for g in groups), 1)}


def _labels(codes) -> list[str]:
    return [REASON_LABELS.get(code, code) for code in sorted(set(codes))]


def _option(context: dict, lecturer_id: int, *, bends=(), moves=None, note: str | None = None) -> dict[str, Any]:
    lecturer = context["lecturers"][lecturer_id]
    return {"lecturer_id": lecturer_id, "lecturer_name": lecturer.canonical_name, "lecturer_code": lecturer.code,
            "department": lecturer.department, "load": _load(context, lecturer_id),
            "bends": _labels(bends), "moves": moves or [], "note": note,
            "requires_lecturer_consent": bool(set(bends) & CONSENT_REASONS)}


def _record(value):
    """Stable model columns only: relationship lazy loads must not alter tokens."""
    if value is None:
        return None
    mapped = inspect(value, raiseerr=False)
    if mapped is not None:
        return {column.key: getattr(value, column.key) for column in mapped.mapper.columns}
    # Lightweight contexts are also used by the isolated routing tests.
    return {key: item for key, item in vars(value).items() if not key.startswith("_")}


def resolution_preview_token(db, semester_id: int, class_id: int, *, context=None) -> str:
    """Fingerprint every input used to offer a repair, including merged peers.

    This is an optimistic concurrency token, not a grant of authority. The
    public caller serialises the semester transaction before validating it.
    """
    context = context or assignment_check_context(db, semester_id)
    if class_id not in context["groups"]:
        raise ValueError("Không tìm thấy lớp học phần.")
    audits = list(db.scalars(select(ValidationIssue).where(ValidationIssue.semester_id == semester_id))) if db is not None else []
    payload = {
        "version": 1, "class_id": class_id, "semester_id": semester_id,
        "semester": _record(context.get("semester")), "run": _record(context.get("run")),
        "state": sorted((cid, *choice) for cid, choice in context["state"].items()),
        "groups": [{"group": _record(group), "sessions": sorted(
            (_record(meeting) for meeting in group.sessions), key=lambda row: str(row.get("id", row)))}
            for _, group in sorted(context["groups"].items())],
        "lecturers": [_record(item) for _, item in sorted(context["lecturers"].items())],
        "profiles": [_record(item) for _, item in sorted(context.get("profiles", {}).items())],
        "policy": _record(context.get("policy")),
    }
    for key in ("courses", "caps", "constraints", "seminars", "issues"):
        payload[key] = sorted((_record(item) for item in context.get(key, [])), key=lambda row: str(row.get("id", row)))
    payload["audits"] = sorted((_record(item) for item in audits), key=lambda row: row["id"])
    encoded = json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def validate_resolution_preview(db, semester_id: int, class_id: int, preview_token: str | None, *, context=None) -> str:
    if not isinstance(preview_token, str) or not preview_token:
        raise ValueError("Cần mở danh sách kịch bản trước khi áp dụng phương án.")
    if len(preview_token) != 64 or any(character not in "0123456789abcdef" for character in preview_token):
        raise ValueError("Mã đối chiếu kịch bản không hợp lệ. Hãy mở lại danh sách kịch bản.")
    current = resolution_preview_token(db, semester_id, class_id, context=context)
    if not compare_digest(preview_token, current):
        raise ValueError("Dữ liệu đã thay đổi sau khi xem kịch bản. Hãy mở lại danh sách để kiểm tra trước khi áp dụng.")
    return current


def _merged_members(context, group):
    return [group, *(peer for peer in context["groups"].values()
                     if peer.id != group.id and confirmed_merge(group, peer))]


def _merge_is_feasible(db, semester_id, context, group, other, lecturer_id):
    """Check the proposed whole-group merge without mutating persistent rows."""
    members = {item.id: item for item in [*_merged_members(context, group), *_merged_members(context, other)]}
    if any(item.locked_assignment and item.assigned_lecturer_id != lecturer_id for item in members.values()):
        return []
    virtual = {}
    for cid, item in members.items():
        virtual[cid] = SimpleNamespace(**{
            **_record(item), "course": item.course, "sessions": item.sessions,
            "merged_group_id": "__PROPOSED_MERGE__", "merged_confirmed": True, "merge_status": "confirmed",
        })
    trial = {**context, "groups": {**context["groups"], **virtual}}
    if any(not check_assignment_change(db, semester_id, cid, lecturer_id, context=trial)["valid"] for cid in members):
        return []
    return sorted(members)


def _scenario(key: str, level: int, title: str, summary: str, options: list[dict], **extra) -> dict[str, Any]:
    # Prefer options that bend fewer rules, then the least loaded lecturer (keeps workload balanced).
    options = sorted(options, key=lambda o: (len(o["bends"]), len(o["moves"]), o["load"]["credits"]))
    return {"key": key, "level": level, "authority": AUTHORITY[level], "title": title, "summary": summary,
            "options": options, "available": bool(options) or key == "escalate", **extra}


def build_scenarios(db: Session, semester_id: int, class_id: int) -> dict[str, Any]:
    context = assignment_check_context(db, semester_id)
    group = context["groups"].get(class_id)
    if group is None:
        raise ValueError("Không tìm thấy lớp học phần.")
    semester = context["semester"]
    state = context["state"]
    checks = {lid: check_assignment_change(db, semester_id, class_id, lid, context=context)
              for lid, lecturer in context["lecturers"].items() if lecturer.status == "ACTIVE"}

    # Direct/consent/capability all operate on a whole confirmed teaching group.
    # Include peer-specific blockers in routing, rather than advertise an option
    # that only becomes invalid when the manual apply reaches the peer.
    peers = _merged_members(context, group)[1:]
    member_blockers = {}
    peer_override_mismatch = {}
    for lecturer_id, result in checks.items():
        peer_results = [check_assignment_change(db, semester_id, peer.id, lecturer_id, context=context) for peer in peers]
        anchor_codes = set(result["blocking_reasons"])
        member_blockers[lecturer_id] = {class_id: anchor_codes, **{
            peer.id: set(item["blocking_reasons"]) for peer, item in zip(peers, peer_results)
        }}
        peer_override_mismatch[lecturer_id] = any(set(item["blocking_reasons"]) - anchor_codes for item in peer_results)
        result["blocking_reasons"] = sorted(set(result["blocking_reasons"]).union(
            *(set(item["blocking_reasons"]) for item in peer_results)))
        result["valid"] = not result["blocking_reasons"]
    approvals = approved_override_rules(db, semester_id, context=context) if db is not None else {}

    direct, swaps, consent, capability, borrow, locked = [], [], [], [], [], []
    for lecturer_id, result in checks.items():
        codes = set(result["blocking_reasons"])
        is_current = state.get(class_id, (None,))[0] == lecturer_id
        if is_current:
            already_approved = (group.locked_assignment and group.assignment_source == "MANUAL_OVERRIDE"
                                and all(reasons <= approvals.get((cid, lecturer_id), frozenset())
                                        for cid, reasons in member_blockers[lecturer_id].items()))
            if result["valid"] or already_approved or not codes <= APPROVABLE_REASONS:
                continue
        reapproval_note = "Phê duyệt lại phân công hiện tại do có luật mới hoặc thay đổi phạm vi đã duyệt." if is_current else None
        locked_target = LOCK_WARNING in result["warnings"]
        if any(peer.id != class_id and confirmed_merge(group, peer) and peer.locked_assignment
               and peer.assigned_lecturer_id != lecturer_id for peer in context["groups"].values()):
            continue
        if result["valid"]:
            (locked if locked_target else direct).append(_option(context, lecturer_id,
                note="Thay giảng viên đã khóa." if locked_target else None))
            continue
        if "TIMETABLE_CONFLICT" in codes and codes <= {"TIMETABLE_CONFLICT", "MAX_WORKLOAD_EXCEEDED"} and not locked_target:
            swaps.extend(_swap_chains(db, semester_id, context, class_id, lecturer_id, result["affected_groups"]))
        elif codes <= CONSENT_REASONS and not peer_override_mismatch[lecturer_id]:
            consent.append(_option(context, lecturer_id, bends=codes, note=reapproval_note))
        elif codes <= APPROVABLE_REASONS:
            if peer_override_mismatch[lecturer_id]:
                continue
            if "LECTURER_DEPARTMENT_MISMATCH" in codes:
                borrow.append(_option(context, lecturer_id, bends=codes, note=reapproval_note))
            elif "COURSE_CAPABILITY_MISSING" in codes:
                capability.append(_option(context, lecturer_id, bends=codes, note=reapproval_note))

    merges = []
    for other in context["groups"].values():
        lecturer_id = state.get(other.id, (None,))[0]
        if other.id == class_id or lecturer_id is None or other.merged_group_id and other.merged_group_id == group.merged_group_id:
            continue
        if (not group.locked_assignment or group.assigned_lecturer_id == lecturer_id) and are_classes_mergeable(group, other):
            merge_class_ids = _merge_is_feasible(db, semester_id, context, group, other, lecturer_id)
            if not merge_class_ids:
                continue
            merges.append({**_option(context, lecturer_id, note=f"Ghép vào lớp {other.class_code} — dạy chung một buổi."),
                           "merge_with_class_id": other.id, "merge_with_class_code": other.class_code,
                           "merge_class_ids": merge_class_ids})

    scenarios = [
        _scenario("direct", 1, "Giao trực tiếp", "Các giảng viên này nhận được lớp ngay, không vi phạm ràng buộc nào.", direct),
        _scenario("swap", 1, "Đổi chéo trong bộ môn",
                  "Giảng viên có năng lực đang dạy lớp khác cùng giờ; chuyển lớp đó cho người khác rảnh để giải phóng họ.", swaps),
        _scenario("merge", 1, "Ghép lớp cùng môn cùng giờ",
                  "Lớp này học cùng giờ, cùng môn với một lớp đã có giảng viên; ghép để một giảng viên dạy chung.", merges),
        _scenario("locked", 1, "Thay giảng viên đã khóa",
                  "Cần Trưởng bộ môn xác nhận và ghi lý do để thay phân công đã khóa.", locked),
        _scenario("consent", 2, "Xin giảng viên dạy ngoài nguyện vọng",
                  "Giảng viên có năng lực nhưng đã đăng ký bận hoặc có nguyện vọng cứng. Chỉ áp dụng khi giảng viên đồng ý.", consent),
        _scenario("capability", 3, "Giao cho giảng viên chưa có năng lực ghi nhận",
                  "Xác nhận chuyên môn cho lớp này. Nếu đồng thời vượt nguyện vọng, cần giảng viên đồng ý.", capability),
        _scenario("borrow", 4, "Mượn giảng viên bộ môn khác",
                  "Giảng viên ngoài bộ môn; cần xác nhận lịch, chuyên môn và sự đồng ý nếu vượt nguyện vọng.", borrow),
        _scenario("escalate", 5, "Chuyển Phòng Đào tạo xử lý",
                  "Đề nghị dời lịch lớp sang ca có giảng viên rảnh, hoặc mời giảng viên thỉnh giảng.", []),
    ]
    blocked_summary = {}
    qualified_conflicts = []
    for lecturer_id, result in checks.items():
        lecturer = context["lecturers"][lecturer_id]
        codes = result["blocking_reasons"]
        overlaps = result.get("overlapping_details", [])
        if overlaps and "COURSE_CAPABILITY_MISSING" not in codes:
            qualified_conflicts.append({"lecturer": lecturer.canonical_name, "overlaps": overlaps})
        for code in result["blocking_reasons"]:
            blocked_summary.setdefault(REASON_LABELS.get(code, code), []).append(
                f"{lecturer.canonical_name} ({lecturer.code})" if lecturer.code else lecturer.canonical_name)
    return {
        "class": {"id": group.id, "class_code": group.class_code, "course_code": group.course.code, "course_name": group.course.name,
                  "credits": group.credits, "current_lecturer_id": state.get(class_id, (None,))[0],
                  "sessions": [{"weekday": s.weekday, "start_period": s.start_period, "end_period": s.end_period,
                                "room": s.room, "active_weeks": s.active_weeks or []} for s in group.sessions]},
        "scenarios": scenarios,
        "recommended": next((s["key"] for s in scenarios if s["available"] and s["options"]), "escalate"),
        "why_blocked": [{"reason": reason, "lecturers": names} for reason, names in
                        sorted(blocked_summary.items(), key=lambda item: -len(item[1]))],
        "qualified_conflicts": qualified_conflicts,
        "authority_ladder": [{"level": level, **info} for level, info in AUTHORITY.items()],
        "semester_id": semester.id,
        "preview_token": resolution_preview_token(db, semester_id, class_id, context=context),
    }


def _swap_chains(db, semester_id, context, class_id, lecturer_id, affected) -> list[dict]:
    """Find a small local repair, trying alternate replacements when the first fails."""
    affected = sorted(set(affected))
    groups, lecturers = context["groups"], context["lecturers"]
    if not affected or len(affected) > MAX_SWAP_CLASSES:
        return []
    # A merged group needs a joint move, so leave it to the merge workflow.
    if any(groups[cid].locked_assignment or groups[cid].merge_status == "confirmed" for cid in affected):
        return []
    replacements = [lid for lid, lecturer in lecturers.items() if lid != lecturer_id and lecturer.status == "ACTIVE"]
    checks_left = MAX_SWAP_CHECKS

    def search(index, state):
        nonlocal checks_left
        trial = {**context, "state": state}
        if index == len(affected):
            final = check_assignment_change(db, semester_id, class_id, lecturer_id, context=trial)
            return [] if final["valid"] else None
        other_id = affected[index]
        for replacement in replacements:
            if checks_left <= 0:
                return None
            checks_left -= 1
            if not check_assignment_change(db, semester_id, other_id, replacement, context=trial)["valid"]:
                continue
            tail = search(index + 1, {**state, other_id: (replacement, "MANUAL", False)})
            if tail is not None:
                return [{"class_id": other_id, "class_code": groups[other_id].class_code,
                         "from_lecturer_id": lecturer_id, "from_lecturer": lecturers[lecturer_id].canonical_name,
                         "to_lecturer_id": replacement, "to_lecturer": lecturers[replacement].canonical_name}, *tail]
        return None

    moves = search(0, context["state"])
    return [_option(context, lecturer_id, moves=moves)] if moves else []


def apply_scenario(db: Session, semester_id: int, class_id: int, payload: dict[str, Any], *, require_preview: bool = False) -> dict[str, Any]:
    from app.services.unassigned_diagnostics import override_lock_assignment, update_resolution_status
    key = payload.get("scenario")
    lecturer_id = payload.get("lecturer_id")
    reason = payload.get("reason") or ""
    approver = payload.get("approver") or ""
    if not isinstance(reason, str) or not isinstance(approver, str):
        raise ValueError("Người phê duyệt và lý do phải là văn bản.")
    reason, approver = reason.strip(), approver.strip()
    if len(reason) > 2000 or len(approver) > 200:
        raise ValueError("Lý do tối đa 2000 ký tự; người phê duyệt tối đa 200 ký tự.")
    report = build_scenarios(db, semester_id, class_id)
    if require_preview or payload.get("preview_token") is not None:
        validate_resolution_preview(db, semester_id, class_id, payload.get("preview_token"))
    scenario = next((s for s in report["scenarios"] if s["key"] == key), None)
    if scenario is None:
        raise ValueError("Kịch bản không hợp lệ.")
    level = scenario["level"]
    option = next((o for o in scenario["options"] if o["lecturer_id"] == lecturer_id), None)
    if key not in {"escalate", "merge"} and option is None:
        raise ValueError("Giảng viên này không còn thuộc kịch bản đã chọn; dữ liệu đã thay đổi, hãy mở lại danh sách kịch bản.")
    if key != "escalate" and (level >= 2 or key == "locked") and (len(reason) < 5 or not approver):
        raise ValueError(f"Kịch bản này cần người phê duyệt ({AUTHORITY[level]['approver']}) và lý do tối thiểu 5 ký tự.")
    if option and option.get("requires_lecturer_consent") and payload.get("lecturer_consent") is not True:
        raise ValueError("Cần xác nhận đã có sự đồng ý của giảng viên trước khi vượt nguyện vọng.")

    if key == "escalate":
        note = f"[Chuyển {AUTHORITY[5]['approver']}] {reason or 'Đề nghị dời lịch hoặc mời thỉnh giảng.'}" + (f" — {approver}" if approver else "")
        return {"applied": True, **update_resolution_status(db, semester_id, class_id, "ESCALATED", note)}
    if not isinstance(lecturer_id, int):
        raise ValueError("Cần chọn giảng viên.")

    if key == "direct":
        result = apply_manual_assignment(db, semester_id, class_id, lecturer_id, bool(payload.get("lock", False)))
    elif key == "swap":
        expected = [[move["class_id"], move["to_lecturer_id"]] for move in option["moves"]]
        if "moves" in payload and payload["moves"] != expected:
            raise ValueError("Phương án đổi chéo đã thay đổi. Hãy mở lại danh sách để kiểm tra.")
        changes = {}
        try:
            for move in option["moves"]:
                moved = apply_manual_assignment(db, semester_id, move["class_id"], move["to_lecturer_id"], bool(payload.get("lock", False)),
                                                pending_changes=changes)
                if not moved["valid"]:
                    raise ValueError(f"Không chuyển được lớp {move['class_code']}: {', '.join(_labels(moved['blocking_reasons']))}.")
            result = apply_manual_assignment(db, semester_id, class_id, lecturer_id, bool(payload.get("lock", False)),
                                             pending_changes=changes)
            if not result["valid"]:
                raise ValueError("Không giao được: " + ", ".join(_labels(result["blocking_reasons"])) + ".")
            save_manual_version(db, semester_id, changes)
            db.commit()
        except Exception:
            db.rollback()
            raise
    elif key == "merge":
        raise ValueError("Ghép lớp dùng chức năng ghép lớp hiện có.")
    else:
        result = override_lock_assignment(
            db, semester_id, class_id, lecturer_id,
            reason, user=approver, lock=True, lecturer_consent=payload.get("lecturer_consent") is True,
            scenario=key, authority_level=level)
        result["valid"] = True
    if not result.get("valid", False):
        raise ValueError("Không giao được: " + ", ".join(_labels(result.get("blocking_reasons", []))) + ".")
    return {"applied": True, "scenario": key, "level": level, **{k: v for k, v in result.items() if k != "valid"}}
