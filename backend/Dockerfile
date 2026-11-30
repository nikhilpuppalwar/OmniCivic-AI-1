FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN mkdir -p uploads/reports

EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

# Seed MongoDB on first boot if incidents collection is empty, then start Uvicorn
CMD ["sh", "-c", "python -c \"from db import get_sync_db; exit(0 if get_sync_db()['incidents'].count_documents({}) > 0 else 1)\" || python -m scripts.seed_data; exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
