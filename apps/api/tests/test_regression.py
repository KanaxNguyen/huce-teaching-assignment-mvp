"""Self-contained regressions; never connect to a developer's persistent DB."""
from datetime import date

import pytest
from openpyxl import load_workbook
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session

from app.db.session import Base
from app.exporters.excel import export_latest
from app.models.entities import (
    Assignment, ClassSection, ClassSession, Constraint, Course, Lecturer,
    LecturerCourseCapability, OptimizationRun, Semester,
)
from app.optimization.occurrences import meeting_occurrences
from app.optimization.solver import _slot_match, solve
from app.services.importer import dashboard


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine, expire_on_commit=False) as session:
        semester = Semester(name="Regression", department_name="Toán", head_name="QA",
                            start_date=date(2026, 8, 3), end_date=date(2027, 1, 31))
        lecturer = Lecturer(code="REG-A", canonical_name="Regression lecturer")
        course = Course(code="REG-M1", name="Regression course")
        session.add_all([semester, lecturer, course]); session.flush()
        session.add(LecturerCourseCapability(lecturer_id=lecturer.id, course_id=course.id,
                                            allowed=True, confirmed=True))
        classes = []
        for index in range(158):
            item = ClassSection(semester_id=semester.id, course_id=course.id, class_code=f"REG-{index:03}",
                                credits=1, source_file="generated", source_sheet="QA", source_row=index + 1)
            session.add(item); session.flush()
            first = 1 + 3 * ((index // 7) % 5)
            session.add(ClassSession(class_id=item.id, weekday=2 + index % 7,
                start_period=first, end_period=first + 2, active_weeks=[index // 35 + 1],
                raw_weeks="generated", room="QA", source_row=index + 1))
            classes.append(item)
        # Five class-specific denials plus one hard absence leave exactly six.
        for item in classes[:5]:
            session.add(Constraint(semester_id=semester.id, name="Do not assign", constraint_type="FORBIDDEN_ASSIGNMENT",
                hardness="hard", weight=1, lecturer_id=lecturer.id, target={"class_id": item.id}, active=True, confirmed=True))
        absence = Constraint(semester_id=semester.id, name="Thursday week one", constraint_type="UNAVAILABLE",
            hardness="hard", weight=1, lecturer_id=lecturer.id,
            target={"weekday": 5, "periods": [4, 5, 6], "weeks": [1]}, active=True, confirmed=True)
        session.add(absence); session.commit()
        run = solve(session, 5, False, semester.id)
        session.info.update(semester_id=semester.id, lecturer_id=lecturer.id, absence_id=absence.id,
                            run_id=run.id, expected_unassigned={*[item.id for item in classes[:5]], classes[10].id})
        yield session
    engine.dispose()


def test_hard_unavailable_not_bypassed(db):
    semester = db.get(Semester, db.info["semester_id"])
    absence = db.get(Constraint, db.info["absence_id"])
    run = db.get(OptimizationRun, db.info["run_id"])
    meetings = db.scalars(select(ClassSession)).all()
    conflicts = [s for s in meetings if _slot_match(s, absence.target, semester)]
    assert len(conflicts) == 1
    assert meeting_occurrences(conflicts[0], semester, absence.target)
    assigned_ids = set(db.scalars(select(Assignment.class_id).where(Assignment.run_id == run.id)))
    assert conflicts[0].class_id not in assigned_ids


def test_export_unassigned_fallback(db, tmp_path):
    file = export_latest(db, tmp_path, db.info["semester_id"])
    book = load_workbook(file)
    try:
        rows = list(book["Phân công"].values)[2:]
        assert len(rows) == 158
        unassigned = [row for row in rows if row[12] == "Chưa phân công"]
        assert len(unassigned) == 6
        assert all(row[12] for row in rows)
    finally:
        book.close()


def test_run_persistence_unassigned(db):
    db.expire_all()
    run = db.get(OptimizationRun, db.info["run_id"])
    assert {item["class_id"] for item in run.summary["unassigned"]} == db.info["expected_unassigned"]


def test_dashboard_metrics(db):
    metrics = dashboard(db, db.info["semester_id"])
    assert metrics["classes"] == 158
    assert metrics["unassigned_classes"] == 6
    assert metrics["optimization_status"] == "optimal"


def test_solver_maximum_valid_solution(db):
    run = db.get(OptimizationRun, db.info["run_id"])
    assert run.status == "optimal"
    assert len(run.summary["unassigned"]) == 6
    assert db.scalar(select(func.count(Assignment.id)).where(Assignment.run_id == run.id)) == 152
