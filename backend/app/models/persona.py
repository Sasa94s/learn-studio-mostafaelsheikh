"""Persona and voice library models. Mirror frontend/src/types/persona.ts and lib/avatars/persona.ts."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator

Mood = Literal["neutral", "happy", "excited", "serious", "curious", "concerned"]

_Phrase = Field(default_factory=list, max_length=20)


class PersonaSpeakingModel(BaseModel):
    dialectStyle: Literal[
        "egyptian-arabic-tech-english", "modern-standard-arabic-tech-english", "english-concise"
    ] = "egyptian-arabic-tech-english"
    englishTermsShare: float = Field(0.25, ge=0, le=0.6)
    sentenceLength: Literal["short", "medium", "long"] = "medium"
    pacingWpm: int = Field(138, ge=115, le=165)
    humor: Literal["none", "light"] = "none"
    signaturePhrases: list[str] = _Phrase
    avoidPhrases: list[str] = _Phrase

    @field_validator("signaturePhrases", "avoidPhrases")
    @classmethod
    def _short_phrases(cls, v: list[str]) -> list[str]:
        if any(len(p) > 80 for p in v):
            raise ValueError("each phrase is at most 80 characters")
        return v


class PersonaTeachingModel(BaseModel):
    structure: Literal["problem-why-example-result", "concept-demo-pitfalls"] = "problem-why-example-result"
    analogyStyle: Literal["everyday-life", "engineering", "none"] = "engineering"
    termIntro: Literal["english-then-explain", "arabic-first"] = "english-then-explain"
    checkUnderstanding: Literal["every-step", "end-of-section", "never"] = "end-of-section"
    dialogueRole: Literal["expert", "curious-asker", "summarizer"] = "expert"


class MotionStyleModel(BaseModel):
    """How an avatar moves. Mirrors MotionStyle in frontend/src/types/avatarMotion.ts."""

    preset: Literal["calm-teacher", "lively-asker", "formal", "energetic", "custom"] = "calm-teacher"
    blinkPerMinute: int = Field(14, ge=6, le=30)
    idleEnergy: float = Field(0.3, ge=0, le=1)
    headMotion: float = Field(0.35, ge=0, le=1)
    expressiveness: float = Field(0.45, ge=0, le=1)
    gestureFrequency: float = Field(0.3, ge=0, le=1)
    gestureSize: float = Field(0.4, ge=0, le=1)
    dominantHand: Literal["left", "right"] = "right"
    eyeContact: float = Field(0.75, ge=0, le=1)
    lipStrength: float = Field(0.6, ge=0, le=1)
    lipSmoothing: float = Field(0.5, ge=0, le=1)
    smileBaseline: float = Field(0.15, ge=0, le=1)
    prompt: str | None = Field(None, max_length=200)


EmotionId = Literal[
    "neutral", "warm", "happy", "excited", "surprised", "curious", "thinking", "serious", "confident", "doubtful", "concerned"
]


class EmotionSettingsModel(BaseModel):
    """Which emotions a performance may show. Mirrors EmotionSettings in frontend/src/types/animationScript.ts."""

    mode: Literal["auto", "custom"] = "auto"
    strength: float = Field(1, ge=0, le=1.5)
    levels: dict[EmotionId, Annotated[float, Field(ge=0, le=1.5)]] = Field(default_factory=dict)


class AvatarVoiceMotionModel(BaseModel):
    """Where the movement comes from while it speaks. Mirrors AvatarVoiceMotion in frontend/src/types/voiceMotion.ts."""

    source: Literal["model", "simple"] = "simple"
    head: float = Field(1, ge=0, le=2)
    body: float = Field(1, ge=0, le=2)
    brow: float = Field(1, ge=0, le=2)
    eyes: float = Field(1, ge=0, le=2)


class PersonaDeliveryModel(BaseModel):
    voiceModelId: str | None = Field(None, pattern=r"^[A-Za-z0-9_-]{1,80}$")
    pitchShiftSemitones: int = Field(0, ge=-12, le=12)
    defaultMood: Mood = "neutral"
    gestureIntensity: float = Field(0.4, ge=0, le=1)
    pointAtPanels: bool = True
    motion: MotionStyleModel | None = None
    voiceMotion: AvatarVoiceMotionModel | None = None
    visibleParts: Literal["face", "face-hands", "upper-body", "full-body"] = "upper-body"
    emotions: EmotionSettingsModel | None = None


class PersonaExampleModel(BaseModel):
    source: str = Field("", max_length=120)
    text: str = Field(min_length=1, max_length=1500)


class AvatarPersonaModel(BaseModel):
    speaking: PersonaSpeakingModel = Field(default_factory=PersonaSpeakingModel)
    teaching: PersonaTeachingModel = Field(default_factory=PersonaTeachingModel)
    delivery: PersonaDeliveryModel = Field(default_factory=PersonaDeliveryModel)
    examples: list[PersonaExampleModel] = Field(default_factory=list, max_length=10)


class VoiceConsentModel(BaseModel):
    ownVoice: Literal[True]
    confirmedAt: str = Field(min_length=1, max_length=40)


class VoiceSampleModel(BaseModel):
    """Short WAV clip for the Preview button. Mirrors frontend/src/lib/audio/voicePreview.ts."""

    dataUrl: str = Field(max_length=700_000, pattern=r"^data:audio/wav;base64,[A-Za-z0-9+/=]+$")
    durationSec: float = Field(gt=0, le=10)
    text: str = Field("", max_length=300)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")


class VoiceModelVersionModel(BaseModel):
    """One version of the owner's own RVC voice. Metadata only; the model files are never sent here."""

    id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,80}$")
    name: str = Field(min_length=1, max_length=120)
    versionLabel: str = Field(min_length=1, max_length=40)
    engine: Literal["rvc-applio"]
    kind: Literal["speaking", "singing"] | None = None
    modelFileName: str = Field(pattern=r"(?i)^[^/\\]{1,120}\.pth$")
    modelSha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    indexFileName: str | None = Field(None, pattern=r"(?i)^[^/\\]{1,120}\.index$")
    indexSha256: str | None = Field(None, pattern=r"^[0-9a-f]{64}$")
    consent: VoiceConsentModel
    notes: str = Field("", max_length=1000)
    previewSample: VoiceSampleModel | None = None
    createdAt: str = Field(min_length=1, max_length=40)
