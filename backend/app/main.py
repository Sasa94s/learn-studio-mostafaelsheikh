from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings, validate_settings
from app.routers import auth, avatars, bundles, courses, evaluator, fonts, media, presets, private_avatars, voice_models

validate_settings(settings)

app = FastAPI(
    title="Mostafa ElSheikh | Learn Studio API",
    version="0.1.0",
    description="Optional FastAPI backend for blueprint presets, courses, RBAC, and AI video kit bundling.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(presets.router)
app.include_router(avatars.router)
app.include_router(private_avatars.router)
app.include_router(voice_models.router)
app.include_router(fonts.router)
app.include_router(media.router)
app.include_router(courses.router)
app.include_router(bundles.router)
app.include_router(evaluator.router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "learn-studio-api"}
