FROM python:3.11-slim

# No database driver here: DataPallas opens the databases and runs the SQL (py/datapallas.py).
# curl: the compose healthcheck.
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create non-root user
# /chat2db-key: the datapallas-agora-ch2db-key volume takes this folder's owner at its first mount, so appuser can make the key there.
RUN useradd --create-home appuser \
    && mkdir -p /app/py /chat2db-key \
    && chown -R appuser:appuser /app /chat2db-key

USER appuser
WORKDIR /app

# Add user local bin to PATH (where pip installs executables)
ENV PATH="/home/appuser/.local/bin:${PATH}"

# Copy requirements and install Python dependencies
COPY --chown=appuser:appuser requirements.txt .
RUN python -m pip install --no-cache-dir --upgrade pip \
    && python -m pip install --no-cache-dir -r requirements.txt

# Copy Python modules
COPY --chown=appuser:appuser py/ /app/py/

# Add Python modules to path
ENV PYTHONPATH="${PYTHONPATH}:/app/py"

# Expose FastAPI port
EXPOSE 8888

# Start FastAPI via uvicorn
CMD ["uvicorn", "api:app", "--host", "0.0.0.0", "--port", "8888", "--app-dir", "/app/py"]
