FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN groupadd --system sanad && useradd --system --gid sanad --create-home sanad

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY alembic alembic
COPY alembic.ini .
COPY app app
COPY clients clients
COPY data data
COPY scripts scripts

RUN mkdir -p /app/data/documents /app/logs \
    && chown -R sanad:sanad /app

USER sanad
EXPOSE 8000

CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
