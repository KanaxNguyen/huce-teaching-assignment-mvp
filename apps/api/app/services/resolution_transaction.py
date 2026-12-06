"""Keep preview validation and human assignment changes in one write transaction."""
from app.db.session import Base


def begin_resolution_mutation(db):
    """Exclude writes until the checked decision is committed or rolled back.

    A preview hashes mutable master data as well as the semester plan. SQLite
    needs an immediate write transaction before the first read; PostgreSQL
    takes short-lived table locks so even existing mutation routes cannot alter
    those inputs between the check and the write. Plain reads remain available.
    Call before loading request state, only for an explicit human mutation.
    """
    db.flush()
    connection = db.connection()
    if connection.dialect.name == "sqlite":
        driver = connection.connection.driver_connection
        if not driver.in_transaction:
            connection.exec_driver_sql("BEGIN IMMEDIATE")
    elif connection.dialect.name == "postgresql":
        quote = connection.dialect.identifier_preparer.quote
        tables = ", ".join(quote(name) for name in sorted(Base.metadata.tables))
        connection.exec_driver_sql(f"LOCK TABLE {tables} IN SHARE ROW EXCLUSIVE MODE")
    db.expire_all()
