"""Transactional operations used by the connected timetable workspace.

All solver decisions continue to use the existing eligibility and objective code.
No schema migration is required: edits are versioned and audited in existing tables.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from app.api.routes import get_classes, get_dashboard, get_problems, get_workload
from app.api.lecturer_routes import review_lecturers
from app.api.source_routes import sources
from app.db.session import get_db
from app.models.entities import ClassSection, Semester, ValidationIssue
from app.optimization.solver import _overlap
from app.services.assignment_state import assignment_state, save_manual_version
from app.services.manual_assignment import apply_manual_assignment, check_assignment_change
from app.services.source_authority import latest_plan_run

router = APIRouter(prefix="/api/v1/workspace", tags=["workspace"])


class Revision(BaseModel):
    expected_revision: int = Field(ge=0)
    expected_run_id: int | None = None


class BulkAssignment(Revision):
    class_ids: list[int] = Field(min_length=1, max_length=500)
    lecturer_id: int | None = Field(default=None, gt=0)
    approve: bool = False


class MeetingMove(Revision):
    meeting_index: int = Field(ge=0)
    weekday: int = Field(ge=2, le=8)
    start_period: int = Field(ge=1, le=16)
    room: str = Field(min_length=1, max_length=200)
    reason: str = Field(min_length=5, max_length=1000)
    actor: str = Field(min_length=2, max_length=200)
    expected_meeting: dict


def require_semester(db, sid):
    semester = db.scalar(select(Semester).where(Semester.id == sid).with_for_update())
    if not semester:
        raise HTTPException(404, "Không tìm thấy học kỳ.")
    return semester


def check_revision(db, semester, payload):
    # SQLite ignores SELECT FOR UPDATE. An early write serializes decisions
    # before reading the current plan; PostgreSQL also holds this row lock.
    guard = db.execute(update(Semester).where(
        Semester.id == semester.id, Semester.source_revision == payload.expected_revision,
    ).values(source_revision=Semester.source_revision).execution_options(synchronize_session=False))
    if guard.rowcount != 1:
        raise HTTPException(409, "Nguồn đã thay đổi. Tải lại trước khi lưu.")
    db.refresh(semester)
    run = latest_plan_run(db, semester.id)
    if semester.source_revision != payload.expected_revision or (run.id if run else None) != payload.expected_run_id:
        raise HTTPException(409, "Dữ liệu đã thay đổi ở phiên khác. Tải lại trước khi lưu.")
    return run


@router.get("")
def workspace(semester_id: int = Query(...), db: Session = Depends(get_db)):
    semester = require_semester(db, semester_id)
    run = latest_plan_run(db, semester_id)
    audit = db.scalars(select(ValidationIssue).where(
        ValidationIssue.semester_id == semester_id,
        ValidationIssue.code.in_(["WORKSPACE_BULK_ASSIGNMENT", "WORKSPACE_APPROVAL", "TIMETABLE_ADJUSTMENT", "MANUAL_LOCK_OVERRIDE", "SOURCE_ACTIVATED"]),
    ).order_by(ValidationIssue.id.desc()).limit(8)).all()
    classes = get_classes(semester_id=semester_id, run_id=run.id if run else None, db=db)
    for row in classes:
        group = db.get(ClassSection, row["id"])
        row["sessions"] = [{"weekday": s.weekday, "start_period": s.start_period,
            "end_period": s.end_period, "room": s.room, "start_date": s.start_date,
            "end_date": s.end_date, "raw_weeks": s.raw_weeks, "active_weeks": s.active_weeks,
            "session_id": s.id} for s in sorted(group.sessions, key=lambda item: item.id)]
    return {
        "revision": semester.source_revision,
        "run_id": run.id if run else None,
        "classes": classes,
        "dashboard": get_dashboard(semester_id=semester_id, run_id=run.id if run else None, db=db),
        "workload": get_workload(semester_id=semester_id, run_id=run.id if run else None, db=db),
        "lecturers": review_lecturers(semester_id, db),
        "sources": sources(semester_id, db),
        "problems": get_problems(semester_id, db),
        "activity": [{"id": item.id, "message": item.message} for item in audit],
    }


@router.post("/assignments/bulk")
def bulk_assignment(payload: BulkAssignment, semester_id: int = Query(...), db: Session = Depends(get_db)):
    semester = require_semester(db, semester_id)
    check_revision(db, semester, payload)
    state = assignment_state(db, semester_id)
    pending = {}
    ids = list(dict.fromkeys(payload.class_ids))
    try:
        for cid in ids:
            lecturer_id = state.get(cid, (None,))[0] if payload.approve else payload.lecturer_id
            if not lecturer_id:
                raise HTTPException(422, "Có lớp chưa được gán giảng viên; chưa lưu bất kỳ thay đổi nào.")
            result = apply_manual_assignment(db, semester_id, cid, lecturer_id,
                                             lock=payload.approve, pending_changes=pending)
            if not result["valid"]:
                raise HTTPException(422, {"message": "Không thể lưu toàn bộ phân công. Không có lớp nào được thay đổi.",
                                         "class_id": cid, **result})
        version = save_manual_version(db, semester_id, pending)
        db.add(ValidationIssue(semester_id=semester_id, severity="info",
            code="WORKSPACE_APPROVAL" if payload.approve else "WORKSPACE_BULK_ASSIGNMENT",
            message=f"{'Đã duyệt và khóa' if payload.approve else 'Đã phân công'} {len(ids)} lớp học phần.",
            details={"class_ids": ids, "lecturer_id": payload.lecturer_id, "run_id": version.id},
            resolution_status="RESOLVED"))
        db.commit()
        return {"saved": len(ids), "run_id": version.id}
    except Exception:
        db.rollback()
        raise


def meeting_values(meeting):
    return {"weekday": meeting.weekday, "start_period": meeting.start_period,
            "end_period": meeting.end_period, "room": meeting.room}


@router.patch("/classes/{class_id}/meeting")
def move_meeting(class_id: int, payload: MeetingMove, semester_id: int = Query(...), db: Session = Depends(get_db)):
    semester = require_semester(db, semester_id)
    parent = check_revision(db, semester, payload)
    groups = db.scalars(select(ClassSection).options(selectinload(ClassSection.sessions)).where(
        ClassSection.semester_id == semester_id).order_by(ClassSection.id)).all()
    group = next((g for g in groups if g.id == class_id), None)
    if group is None or payload.meeting_index >= len(group.sessions):
        raise HTTPException(404, "Không tìm thấy buổi học trong học kỳ này.")
    if group.merged_confirmed:
        raise HTTPException(422, "Lớp ghép cần điều chỉnh đồng bộ qua nguồn lịch mới; chưa hỗ trợ tách một buổi của lớp ghép.")
    meeting = sorted(group.sessions, key=lambda s: s.id)[payload.meeting_index]
    before = meeting_values(meeting)
    if before != payload.expected_meeting:
        raise HTTPException(409, "Buổi học đã được chỉnh sửa. Tải lại trước khi lưu.")
    duration = meeting.end_period - meeting.start_period + 1
    if payload.start_period + duration - 1 > 16 or not payload.room.strip() or not payload.reason.strip() or not payload.actor.strip():
        raise HTTPException(422, "Ngày, tiết, phòng, người xác nhận hoặc lý do không hợp lệ.")
    state = assignment_state(db, semester_id)
    try:
        meeting.weekday, meeting.start_period = payload.weekday, payload.start_period
        meeting.end_period, meeting.room = payload.start_period + duration - 1, payload.room.strip()
        for other in groups:
            for session in other.sessions:
                if session.id == meeting.id or not _overlap(meeting, session, semester):
                    continue
                if session.room.strip().casefold() == meeting.room.casefold() or other.class_code == group.class_code:
                    raise HTTPException(422, f"Trùng phòng hoặc lớp với {other.class_code}. Chưa lưu thay đổi.")
        if class_id in state:
            result = check_assignment_change(db, semester_id, class_id, state[class_id][0])
            if not result["valid"]:
                raise HTTPException(422, {"message": "Lịch mới vi phạm ràng buộc giảng viên. Chưa lưu thay đổi.", **result})
        # Carry the complete current plan forward before invalidating its context.
        # This avoids resurrecting imported assignments left unassigned by the solver.
        for item in groups:
            assignment = state.get(item.id)
            item.assigned_lecturer_id = assignment[0] if assignment else None
            item.assignment_source = assignment[1] if assignment else None
            item.locked_assignment = bool(assignment and assignment[2])
        semester.source_revision += 1
        db.flush()
        version = save_manual_version(db, semester_id, state)
        version.summary = {**version.summary, "parent_run_id": parent.id if parent else None,
                           "solution_origin": "TIMETABLE_ADJUSTMENT", "changed_meeting": meeting.id}
        db.add(ValidationIssue(semester_id=semester_id, severity="info", code="TIMETABLE_ADJUSTMENT",
            message=f"{payload.actor.strip()} đã điều chỉnh lịch lớp {group.class_code}.",
            details={"class_id": class_id, "meeting_id": meeting.id, "before": before, "after": meeting_values(meeting),
                     "reason": payload.reason.strip(), "actor": payload.actor.strip(),
                     "at": datetime.now(timezone.utc).isoformat(), "source_revision": semester.source_revision,
                     "run_id": version.id}, resolution_status="RESOLVED"))
        db.commit()
        return {"saved": True, "revision": semester.source_revision, "run_id": version.id}
    except Exception:
        db.rollback()
        raise
