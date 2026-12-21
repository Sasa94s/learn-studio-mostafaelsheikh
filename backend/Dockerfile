# Build from the repository root so the shared schema and brand kit are available:
#   docker build -f backend/Dockerfile -t learn-studio-api .
FROM python:3.12-slim
WORKDIR /srv
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/app backend/app
COPY shared shared
COPY frontend/public/brand-kit frontend/public/brand-kit
WORKDIR /srv/backend
ENV SHARED_DIR=/srv/shared BRAND_KIT_DIR=/srv/frontend/public/brand-kit
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
