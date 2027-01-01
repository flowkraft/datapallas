# Your notebooks

Anything you create in JupyterLab lands here, on your own machine, and survives restarting or
rebuilding the container.

## Reaching your data

The DataZeus course data every DataPallas package ships is here as `datasets/`, read-only: the
same files the lessons use, and no notebook can change them. Save what you make (a cleaned
copy, a new file) in your own folders, not under `datasets/`.

The Northwind databases DataPallas ships are reachable from a notebook. Two ways, and the
Learn Python course uses both:

**DuckDB — no server, reads files directly.**

```python
# the version DataPallas uses, so a file written here opens there too, and the other way round
%pip install duckdb==2.0.1
import duckdb
# read_only=True: datasets/ is mounted read-only
con = duckdb.connect("datasets/northwind-co/northwind_co.duckdb", read_only=True)
con.sql("SELECT * FROM northwind_co_s.Orders LIMIT 5").df()
```

**PostgreSQL — the same Northwind you query in CloudBeaver.**

```python
%pip install "psycopg[binary]"
```

From inside the container, `localhost` is the container itself — use `host.docker.internal`
for a database running on your machine, or the compose service name if it is another app.

## Why `%pip install` and not a custom image

The image ships pandas, numpy, matplotlib and scipy — enough for Learn Python's pandas and
plotting episodes.
Everything else (duckdb, polars, psycopg) is one cell away, and installing from a notebook is
what you would actually do at work. Baking a custom image would mean a build step between you
and your first cell, which is the thing this setup exists to avoid.

Installs do not survive a container rebuild. That is not a bug worth fixing here — Learn Python has an episode about making an
environment reproducible, and doing it by hand first is what makes that episode land.
