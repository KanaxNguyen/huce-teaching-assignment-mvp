"""One current assignment authority, with immutable manual versions."""
from copy import deepcopy
import hashlib
import json
from sqlalchemy import select
from app.models.entities import Assignment, ClassSection, OptimizationRun, Semester, ValidationIssue


def assignment_state(db, semester_id, run=None):
    from app.services.source_authority import latest_plan_run
    run = run or latest_plan_run(db, semester_id)
    groups = db.scalars(select(ClassSection).where(ClassSection.semester_id == semester_id)).all()
    if run and run.semester_id == semester_id and run.status in {"optimal", "feasible"}:
        return {a.class_id: (a.lecturer_id, a.source, a.locked)
                for a in db.scalars(select(Assignment).where(Assignment.run_id == run.id))}
    return {g.id: (g.assigned_lecturer_id, g.assignment_source, g.locked_assignment)
            for g in groups if g.assigned_lecturer_id is not None}


def _approval_digest(value):
    encoded = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def override_rule_fingerprints(db, semester_id, class_id, lecturer_id, *, context=None):
    """Describe the exact class scope and currently matching hard rule records.

    Reason codes are categories, not approvals: two UNAVAILABLE records can
    refer to different weeks. Record IDs and complete content make additions
    and in-place edits distinguishable, even when the reason code stays equal.
    """
    from app.optimization.occurrences import confirmed_merge
    from app.optimization.solver import _normalized_type, _slot_match
    from app.services.capability_resolution import _plain_text
    from app.services.manual_assignment import assignment_check_context

    context = context or assignment_check_context(db, semester_id)
    group = context["groups"].get(class_id)
    lecturer = context["lecturers"].get(lecturer_id)
    if group is None or lecturer is None:
        return {"scope": None, "rules": {}}
    semester = context["semester"]
    members = [peer for peer in context["groups"].values()
               if peer.id == class_id or confirmed_merge(group, peer)]
    scope = {
        "semester_id": semester_id, "class_id": class_id, "class_code": group.class_code,
        "lecturer_id": lecturer_id,
        "semester_dates": [semester.start_date, semester.end_date],
        "source_revision": semester.source_revision,
        "source_versions": [semester.active_schedule_source_id, semester.active_preference_source_id,
                            group.source_version_id],
        "course": [group.course_id, group.course.code, group.course.name],
        "merge": [group.merged_group_id, group.merged_confirmed, group.merge_status,
                  sorted(peer.id for peer in members)],
        "sessions": sorted([
            [session.id, session.weekday, session.start_period, session.end_period,
             session.room, session.start_date, session.end_date, sorted(set(session.active_weeks or []))]
            for session in group.sessions
        ], key=lambda item: item[0]),
    }
    equivalent_ids = {course.id for course in context["courses"]
                      if len(_plain_text(group.course.name)) >= 3
                      and _plain_text(course.name) == _plain_text(group.course.name)} | {group.course_id}
    relevant_caps = sorted([
        [cap.id, cap.course_id, cap.department_id, cap.allowed, cap.confirmed, cap.source]
        for cap in context["caps"] if cap.lecturer_id == lecturer_id and cap.course_id in equivalent_ids
        and cap.source != "HYPOTHETICAL_ALL"
    ], key=lambda item: item[0])
    rules = {
        "COURSE_CAPABILITY_MISSING": {"capability": _approval_digest({
            "records": relevant_caps, "semester_department": semester.department_id,
            "allow_provisional": bool(context["policy"] and context["policy"].allow_provisional_capability),
        })},
        "LECTURER_DEPARTMENT_MISMATCH": {"department": _approval_digest(
            [semester.department_id, lecturer.department_id])},
    }
    constraint_records = {}
    for constraint in context["constraints"]:
        if constraint.lecturer_id != lecturer_id or constraint.hardness != "hard":
            continue
        target = constraint.target or {}
        kind = _normalized_type(constraint.constraint_type)
        matches = [_slot_match(session, target, semester) for session in group.sessions]
        if kind in {"AVOID_DAYS", "PREFERRED_DAYS"}:
            matches = [session.weekday in (target.get("weekdays") or []) for session in group.sessions]
        code = None
        if kind == "FORBIDDEN_ASSIGNMENT" and (
                target.get("class_id") == class_id or target.get("course_id") == group.course_id
                or target.get("course_code") == group.course.code):
            code = "FORBIDDEN_ASSIGNMENT"
        elif kind in {"UNAVAILABLE", "BUSY_EVENT", "AVOID_PERIOD", "AVOID_DAYS"} and any(matches):
            is_seminar = constraint.constraint_type.casefold() in {"seminar", "seminar_commitment"} or (
                kind == "BUSY_EVENT" and target.get("context_type") == "SEMINAR")
            if not is_seminar:
                code = "HARD_AVAILABILITY_CONFLICT"
        elif kind in {"PREFERRED", "PREFERRED_DAYS"} and not all(matches):
            code = "HARD_PREFERENCE_CONFLICT"
        if code:
            content = {column.name: getattr(constraint, column.name) for column in constraint.__table__.columns}
            rules.setdefault(code, {})[str(constraint.id)] = _approval_digest(content)
            constraint_records[str(constraint.id)] = content
    return {"scope": _approval_digest(scope), "rules": rules,
            "scope_data": json.loads(json.dumps(scope, default=str)),
            "constraint_records": constraint_records}


def approved_override_rules(db, semester_id, *, context=None):
    """Return only exact, still-current approvals from the latest pair decision.

    Old audits naming a reason code alone cannot prove which input was
    approved, so rule-bending from those records deliberately fails closed.
    """
    audits = db.scalars(select(ValidationIssue).where(
        ValidationIssue.semester_id == semester_id,
        ValidationIssue.code == "MANUAL_LOCK_OVERRIDE",
    ).order_by(ValidationIssue.id))
    latest = {}
    for audit in audits:
        details = audit.details if isinstance(audit.details, dict) else {}
        lecturer_id = details.get("new_lecturer_id")
        peers = details.get("merged_peers") if isinstance(details.get("merged_peers"), list) else []
        for class_id in [details.get("class_id"), *peers]:
            if type(class_id) is int and type(lecturer_id) is int:
                latest[class_id, lecturer_id] = details
    if not latest:
        return {}
    from app.services.manual_assignment import OVERRIDE_BYPASSABLE, assignment_check_context
    context = context or assignment_check_context(db, semester_id)
    approvals = {}
    for (class_id, lecturer_id), details in latest.items():
        approvals[class_id, lecturer_id] = frozenset()
        evidence = details.get("approval_fingerprints")
        saved = evidence.get(str(class_id)) if isinstance(evidence, dict) else None
        if not isinstance(saved, dict):
            continue
        current = override_rule_fingerprints(db, semester_id, class_id, lecturer_id, context=context)
        if not current["scope"] or saved.get("scope") != current["scope"]:
            continue
        approved = set()
        reason_codes = details.get("bypassed_rules")
        saved_rules = saved.get("rules")
        if not isinstance(reason_codes, list) or not isinstance(saved_rules, dict):
            continue
        for code in {code for code in reason_codes if isinstance(code, str)} & OVERRIDE_BYPASSABLE:
            recorded = saved_rules.get(code)
            actual = current["rules"].get(code, {})
            if not isinstance(recorded, dict) or not recorded:
                continue
            if code in {"HARD_AVAILABILITY_CONFLICT", "HARD_PREFERENCE_CONFLICT"} and details.get("lecturer_consent") is not True:
                continue
            if all(recorded.get(key) == digest for key, digest in actual.items()):
                approved.add(code)
        approvals[class_id, lecturer_id] = frozenset(approved)
    return approvals


def save_manual_version(db, semester_id, changes):
    """Persist a complete editable solution without rewriting solver history/metrics.

    `changes`: class_id -> (lecturer_id, source, locked). Caller commits atomically.
    Manual versions are feasible snapshots, not new optimality certificates.
    """
    from app.services.source_authority import latest_plan_run, run_context
    previous = latest_plan_run(db, semester_id)
    state = assignment_state(db, semester_id, previous)
    state.update(changes)
    summary = deepcopy(previous.summary) if previous else {}
    summary.pop("code", None)
    summary.update(solution_origin="MANUAL", parent_run_id=previous.id if previous else None,
                   experiment=None, manual_changes=sorted(changes))
    groups = db.scalars(select(ClassSection).where(ClassSection.semester_id == semester_id)).all()
    prior_unassigned = {r["class_id"]: r for r in summary.get("unassigned", [])}
    summary["unassigned"] = [prior_unassigned.get(g.id, {"class_id": g.id, "reasons": []})
                             for g in groups if g.id not in state]
    run = OptimizationRun(semester_id=semester_id, **run_context(db.get(Semester, semester_id)),
                          status="feasible", score=None, summary=summary)
    db.add(run)
    db.flush()
    for cid, (lid, source, locked) in state.items():
        db.add(Assignment(semester_id=semester_id, run_id=run.id, class_id=cid,
                          lecturer_id=lid, source=source or "IMPORT", locked=locked))
    return run
