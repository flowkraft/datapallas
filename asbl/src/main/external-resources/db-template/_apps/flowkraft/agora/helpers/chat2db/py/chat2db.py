"""
Chat2DB - Natural Language to SQL Workflow

Core engine for Chat2DB: natural language → SQL → results → visualization.
Served via FastAPI (see api.py). UI is rendered by the Next.js frontend.

This module uses Athena (the data & analytics oracle) exclusively.
"""

import base64
import io
import os
import threading
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import datapallas
import pandas as pd
from guards import run_chart_code
from letta_chat2db import LettaChat2DB


@dataclass
class QueryResult:
    """Result of a Chat2DB query or conversational response."""
    question: str
    sql: str
    df: pd.DataFrame
    explanation: Optional[str] = None
    execution_time_ms: float = 0.0
    # The rows kept (at most max_rows), and whether more were left out
    total_rows: int = 0
    truncated: bool = False
    error: Optional[str] = None
    # For conversational responses (chit-chat, guidance) where no SQL is generated
    text_response: Optional[str] = None
    # Visualization: Athena's suggested Python code + rendered base64 PNG
    viz_code: Optional[str] = None
    viz_image: Optional[str] = None  # base64-encoded PNG
    # Diagram and HTML content for inline preview
    plantuml_code: Optional[str] = None
    html_content: Optional[str] = None
    # Ordered content segments preserving Athena's rendering order
    content_segments: Optional[list] = None
    # Athena's raw response (full markdown, unprocessed) for copy-to-clipboard
    raw_content: Optional[str] = None


@dataclass
class OpenDatabase:
    """A database somebody connected or asked about on the Chat2DB page, for everybody who asks about it.

    Keyed by connection id. Chat2DB holds no connection to it: DataPallas runs every query (datapallas.run_sql). What
    is kept here is what the questions need: its name and type, and the table index Athena is sent.
    """
    connection_id: str
    name: str
    db_type: str
    schema: str
    last_used: float = field(default_factory=time.monotonic)


class Chat2DB:
    """
    Chat2DB engine — natural language to SQL with visualization.

    Uses Athena (the data & analytics oracle) for natural language to SQL; DataPallas runs the SQL.
    Served via FastAPI; the Next.js frontend handles the chat UI.

    Usage (programmatic):
        chat = Chat2DB()
        chat.connect("db-northwind-postgres")
        result = chat.ask("What are the top 5 products by sales?", connection_id="db-northwind-postgres")
        result.df  # pandas DataFrame with results
        result.explanation  # AI-generated explanation
    """

    def __init__(self, max_rows: int = 0):
        """
        Args:
            max_rows: The most rows an answer keeps (MAX_RESULT_ROWS, 1000 by default); DataPallas's own cap
                      on what a query may return comes first.
        """
        self.max_rows = max_rows or int(os.environ.get('MAX_RESULT_ROWS', '1000'))

        # The databases connected here, by connection id (see OpenDatabase).
        self._databases: Dict[str, OpenDatabase] = {}
        self._databases_lock = threading.Lock()

        # Initialize Letta AI client (Athena)
        self._letta = LettaChat2DB()

        # Each user's last query result, for follow-up viz requests like "now chart that".
        # Per user, so one person's "chart that" never draws somebody else's rows.
        self._last_results: Dict[str, Tuple[pd.DataFrame, float]] = {}

        # Databases (and last results) unused this long are forgotten, or a long-running server would keep every
        # database anybody ever asked about.
        self.idle_seconds = int(os.environ.get('CHAT2DB_IDLE_MINUTES', '30')) * 60
        self._stop_sweeping = threading.Event()
        threading.Thread(target=self._sweep_idle_loop, name='chat2db-idle-sweep', daemon=True).start()

    # -------------------------------------------------------------------------
    # Connections
    # -------------------------------------------------------------------------

    def connect(self, connection_id: str) -> OpenDatabase:
        """Note a database for the questions about it: its name, type and table index, as DataPallas describes them.

        Asked again at every connect, so an administrator's change to the connection is seen the next time anybody
        connects. Raises datapallas.Refused when DataPallas does not describe it (no such connection, not reachable).
        """
        described = datapallas.connection(connection_id)
        server = described.get('databaseserver')
        if not isinstance(server, dict):
            raise datapallas.Refused(400, f"'{connection_id}' is not a database connection.")
        db_type = str(server.get('type') or '')
        name = str(described.get('name') or connection_id)
        database = OpenDatabase(connection_id=connection_id, name=name, db_type=db_type,
                                schema=self._table_index(connection_id, name, datapallas.schema(connection_id)))
        with self._databases_lock:
            # Case-insensitive: Athena is handed the id lower-cased, and her SQL tool sends it back so.
            self._databases[connection_id.lower()] = database
        return database

    def database(self, connection_id: Optional[str]) -> Optional[OpenDatabase]:
        """The database connected here for this id, or None (the Agora connects one only after DataPallas let the
        caller use it)."""
        if not connection_id:
            return None
        with self._databases_lock:
            database = self._databases.get(connection_id.lower())
        if database is not None:
            database.last_used = time.monotonic()
        return database

    def connected_ids(self) -> List[str]:
        """The ids of the databases connected here."""
        with self._databases_lock:
            return [database.connection_id for database in self._databases.values()]

    def _run(self, database: OpenDatabase, sql: str) -> Tuple[pd.DataFrame, bool, float]:
        """The rows DataPallas answers for one query (at most max_rows of them), whether more were left out, and the
        milliseconds DataPallas took.

        The SQL is sent as written, its trailing semicolon dropped (Oracle's driver rejects it). DataPallas refuses
        anything but one read-only query, and an answer bigger than its row cap (datapallas.Refused).
        """
        answer = datapallas.run_sql(database.connection_id, sql.strip().rstrip(';').rstrip())
        database.last_used = time.monotonic()
        rows = answer.get('data') or []
        df = pd.DataFrame.from_records(rows[:self.max_rows], coerce_float=True)
        return df, bool(answer.get('truncated')) or len(rows) > self.max_rows, float(answer.get('executionTimeMs') or 0)

    def _sweep_idle_loop(self):
        while not self._stop_sweeping.wait(60):
            self.sweep_idle()

    def sweep_idle(self):
        """Forget databases and last results unused for idle_seconds."""
        cutoff = time.monotonic() - self.idle_seconds
        with self._databases_lock:
            for key in [key for key, database in self._databases.items() if database.last_used < cutoff]:
                print(f"Forgot idle connection '{self._databases.pop(key).connection_id}'")
        for user, (_, last_used) in list(self._last_results.items()):
            if last_used < cutoff:
                self._last_results.pop(user, None)

    def _last_df(self, user: str) -> Optional[pd.DataFrame]:
        entry = self._last_results.get(user)
        return entry[0] if entry else None

    @staticmethod
    def _table_index(connection_id: str, name: str, described: dict) -> str:
        """The table index Athena is sent: the table names (to keep the prompt small; she reads a table's columns in
        the connection's schema files on disk), with their columns for a sample database, which has no such files."""
        is_sample = 'rbt-sample' in connection_id.lower()
        parts = []
        if is_sample:
            parts.append("SCHEMA: sample database — table names WITH their columns are listed below,")
            parts.append("everything needed to write SQL directly. Write a ```sql block; the engine runs it.")
        else:
            parts.append("TABLE INDEX: Only table names listed (not columns) to keep context minimal.")
            parts.append("For column details, this connection's config/schema files are on disk under")
            parts.append("config/connections/<CONNECTION CODE>/ — grep them using the connection code above.")
        parts.append("")
        tables = [table for table in described.get('tables') or [] if table.get('tableName')]
        if not tables:
            parts.append(f"Connected to: {name}")
            parts.append("(Table list could not be fetched automatically)")
            return "\n".join(parts)
        parts.append(f"TABLES ({len(tables)}):")
        for table in tables:
            shown = f'"{table["tableName"]}"' if ' ' in table['tableName'] else table['tableName']
            columns = table.get('columns') or [] if is_sample else []
            if columns:
                listed = ", ".join(f"{c.get('columnName')} {c.get('typeName') or ''}".rstrip() for c in columns)
                parts.append(f"  - {shown}({listed})")
            else:
                parts.append(f"  - {shown}")
        return "\n".join(parts)

    # -------------------------------------------------------------------------
    # Visualization
    # -------------------------------------------------------------------------

    def _execute_viz(self, viz_code: str, df: pd.DataFrame) -> Optional[str]:
        """
        Execute Athena's visualization code and capture the result as base64 PNG.

        The code runs with `df` (the query result), `pd` (pandas) and the plotting
        libraries pre-injected, under guards.run_chart_code's lid (what it imports,
        which built-ins it has, which names it may use).

        Args:
            viz_code: Python code from Athena (matplotlib, seaborn or pandas .plot; only a matplotlib figure is captured).
            df: The query result DataFrame.

        Returns:
            Base64-encoded PNG string, or None if execution fails.
        """
        try:
            import matplotlib
            matplotlib.use('Agg')  # Non-interactive backend
            import matplotlib.pyplot as plt

            # Close any leftover figures
            plt.close('all')

            # Build a safe namespace for exec
            namespace = {
                'df': df,
                'pd': pd,
                'plt': plt,
            }

            # Try to inject plotly if available
            try:
                import plotly.express as px
                import plotly.graph_objects as go
                namespace['px'] = px
                namespace['go'] = go
            except ImportError:
                pass

            # Try to inject seaborn if available
            try:
                import seaborn as sns
                namespace['sns'] = sns
            except ImportError:
                pass

            # Execute Athena's code
            run_chart_code(viz_code, namespace)

            # Capture the current matplotlib figure
            fig = plt.gcf()
            if fig.get_axes():
                buf = io.BytesIO()
                fig.savefig(buf, format='png', bbox_inches='tight', dpi=100)
                buf.seek(0)
                img_b64 = base64.b64encode(buf.read()).decode('utf-8')
                buf.close()
                plt.close('all')
                return img_b64

            plt.close('all')
            return None

        except Exception as e:
            print(f"⚠️ Visualization failed: {e}")
            return None

    # -------------------------------------------------------------------------
    # Query Methods
    # -------------------------------------------------------------------------

    def ask(self, question: str, send_schema: bool = True,
            connection_id: Optional[str] = None, user: str = '',
            images: Optional[List[str]] = None) -> QueryResult:
        """
        Ask a natural language question about your data.

        Args:
            question: Natural language question (e.g., "Show top 5 products by revenue")
            send_schema: If True (default), send table names as an index to help Athena.
                        She can grep the full schema on disk for column details.
                        Set False for chit-chat or non-database topics.
            connection_id: The database the question is about, connected with connect(), or here
                        when it is not held. Empty for a DataPallas product question.
            user: Who is asking; keeps their last result apart from everybody else's.
            images: Pictures sent with the question (data: URLs); Athena sees them after the prompt.

        Returns:
            QueryResult with SQL, DataFrame, and optional explanation.

        Example:
            result = chat.ask("Which customers have the highest order totals?", connection_id="db-northwind")
            result.df  # View the data
            result.sql  # See the generated SQL
        """
        try:
            database = self._database_asked_about(connection_id)
        except Exception as e:
            return QueryResult(question=question, sql="", df=pd.DataFrame(), error=str(e))
        connected = database is not None
        # The table index only makes sense with a live connection AND Send Tables on.
        # With no connection this is a pure DataPallas product question (no schema).
        schema_to_send = database.schema if (send_schema and connected) else None
        asked_id = database.connection_id.lower() if connected else None
        db_type = database.db_type if connected else None
        response = self._letta.generate_sql(question, schema_to_send, db_connected=connected, connection_id=asked_id, db_type=db_type, images=images)
        return self._finish(question, response, database, user)

    def _database_asked_about(self, connection_id: Optional[str]) -> Optional[OpenDatabase]:
        """The database a question names, or None for a product question (no code).

        A code not held here (Chat2DB was restarted, or its idle sweep forgot it, since the user pressed Connect) is
        connected now, as /api/connect does: the Agora asks DataPallas whether the caller may use it before every question.
        What DataPallas does not describe raises datapallas.Refused, in its own words: an error, never a quiet product
        question, which would look like an answer about the database.
        """
        if not connection_id:
            return None
        database = self.database(connection_id)
        return database if database is not None else self.connect(connection_id)

    def ask_stream(self, question: str, send_schema: bool = True,
                   connection_id: Optional[str] = None, user: str = '',
                   images: Optional[List[str]] = None):
        """Streaming counterpart of ask(). Yields event dicts:

          {"type": "delta",  "text": str}                Athena's reply, token by token
          {"type": "result", "result": QueryResult}      final structured result
          {"type": "error",  "detail": str}

        Athena's narrative streams live; the SQL is executed and the chart rendered
        only after she finishes (they are Python post-steps), then emitted in "result".
        connection_id, user and images as in ask().
        """
        try:
            database = self._database_asked_about(connection_id)
        except Exception as e:
            yield {"type": "error", "message": str(e)}
            return
        connected = database is not None
        # The table index only makes sense with a live connection AND Send Tables on.
        # With no connection this is a pure DataPallas product question (no SQL).
        schema_to_send = database.schema if (send_schema and connected) else None
        asked_id = database.connection_id.lower() if connected else None
        db_type = database.db_type if connected else None
        full = ""
        try:
            for delta in self._letta.stream_generate(question, schema_to_send, db_connected=connected, connection_id=asked_id, db_type=db_type, images=images):
                full += delta
                yield {"type": "delta", "text": delta}
        except Exception as e:
            yield {"type": "error", "message": f"Athena stream failed: {e}"}
            return

        response = self._letta.enrich_response(full)
        try:
            result = self._finish(question, response, database, user)
        except Exception as e:
            yield {"type": "error", "message": str(e)}
            return
        yield {"type": "result", "result": result}

    def _finish(self, question: str, response, database: Optional[OpenDatabase], user: str) -> QueryResult:
        """Post-Athena processing shared by ask() and ask_stream(): decide whether the
        reply is conversational / viz-only / a SQL query, run the SQL, render the chart.
        """
        sql = response.sql

        # No live DB connection → product-question mode: never execute SQL even if
        # Athena included a snippet. Fall through to the conversational branch below.
        if sql and database is None:
            sql = None

        # No SQL extracted - this could be:
        # 1. Conversational response ("Hello!", "How are you?")
        # 2. DataPallas guidance ("How do I burst a PDF?")
        # 3. Clarification question from Athena
        # All are valid responses - not errors!
        if not sql:
            # Athena may return viz code without SQL (e.g. follow-up "pie chart please")
            # Execute it against the stored DataFrame from this user's previous query
            last_df = self._last_df(user)
            if response.viz_code and last_df is not None and len(last_df) > 0:
                self._last_results[user] = (last_df, time.monotonic())
                viz_image = self._execute_viz(response.viz_code, last_df)
                return QueryResult(
                    question=question,
                    sql="",
                    df=last_df,
                    total_rows=len(last_df),
                    viz_code=response.viz_code,
                    viz_image=viz_image,
                    # Use narrative (code blocks stripped) — don't show raw Python in UI
                    text_response=response.narrative,
                    explanation=response.narrative,
                    plantuml_code=response.plantuml_code,
                    html_content=response.html_content,
                    content_segments=response.content_segments,
                    raw_content=response.content,
                )

            # Pure conversational response (no SQL, no viz)
            return QueryResult(
                question=question,
                sql="",
                df=pd.DataFrame(),
                text_response=response.narrative,
                viz_code=response.viz_code,
                plantuml_code=response.plantuml_code,

                html_content=response.html_content,
                content_segments=response.content_segments,
                raw_content=response.content,
            )
        
        # DataPallas runs it: it refuses anything but one read-only query, and an answer over its row cap
        try:
            df, truncated, took = self._run(database, sql)
        except datapallas.Refused as e:
            return QueryResult(question=question, sql=sql, df=pd.DataFrame(), error=str(e))
        self._last_results[user] = (df, time.monotonic())  # Store for follow-up viz requests

        result = QueryResult(
            question=question,
            sql=sql,
            df=df,
            execution_time_ms=took,
            total_rows=len(df),
            truncated=truncated,
            viz_code=response.viz_code,
            plantuml_code=response.plantuml_code,
            html_content=response.html_content,
            content_segments=response.content_segments,
            raw_content=response.content,
            # Athena's inline narrative (text around code blocks)
            explanation=response.narrative,
        )

        # Execute visualization if Athena suggested one
        if response.viz_code and len(df) > 0:
            result.viz_image = self._execute_viz(response.viz_code, df)
        return result

    def sql(self, query: str, connection_id: str) -> Tuple[pd.DataFrame, bool, float]:
        """Run one query on a database connected here: its rows (at most max_rows), whether more were left out, and
        the milliseconds it took. LookupError for a database not connected here; datapallas.Refused for what
        DataPallas refuses (anything but one read-only query) or could not run."""
        database = self.database(connection_id)
        if database is None:
            raise LookupError(f"The connection '{connection_id}' is not connected in Chat2DB: "
                              "the user connects it on the /chat2db page first.")
        return self._run(database, query)

    def close(self):
        """Stop the idle sweep and Athena's client."""
        self._stop_sweeping.set()
        with self._databases_lock:
            self._databases.clear()
        self._letta.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        self.close()
