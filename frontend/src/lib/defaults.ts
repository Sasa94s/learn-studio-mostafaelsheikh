import { BlueprintPreset } from "@/types/blueprint";
import { Course } from "@/types/course";

export const DEFAULT_PRESETS: BlueprintPreset[] = [
  {
    id: "preset_mostafa_tl_master",
    name: "Mostafa Master — Technical Lead (Dual Theme)",
    slug: "mostafa-master-tl",
    version: "1.0.0",
    description:
      "Canonical learn.mostafaelsheikh.com production preset anchored to brand-kit d328f34. Zero glasses, warm stone/charcoal palette, Technical Lead drone.",
    tags: ["canonical", "technical-lead", "human-supervised", "dual-theme"],
    updatedAt: "2026-12-21T00:00:00Z",
    createdBy: "Mostafa ElSheikh",
    primaryChar: {
      portraitReferenceFile: "88433858-F163-4683-85C2-78B6DB00058B.png",
      likenessLockStrength: 0.92,
      noGlassesEnforced: true,
      hairStyle: "short-cropped-dark",
      eyebrowThickness: "natural-thick",
      eyeColor: "warm-brown",
      beardLengthMm: 3.0,
      mustacheTrim: "neat-short",
      skinSubsurfaceScattering: 0.55,
      skinWarmthKelvinShift: 60,
      renderTarget: "blender-cycles",
      realismLevel: 0.85,
      materialRoughness: 0.48,
      rimLightIntensity: 0.32,
      rimLightColorToken: "--accent",
      garmentType: "dark-charcoal-crewneck",
      garmentColorHex: "#2F3336",
      chestLogoEnabled: false,
      aspectRatio: "16:9",
      shotType: "waist-up-medium",
      focalLengthMm: 50,
      subjectCenterXPercent: 64,
      eyeLineYPercent: 33,
      rigStandard: "arkit-52",
      defaultExpression: "approachable-confident",
      gestureIntensity: 0.45,
      blinkRatePerMin: 15,
      headNodAmplitudeDeg: 3,
      badgeTextAr: "بإشراف مصطفى",
      badgeTextEn: "Human-supervised",
      discloseSynthesizedAudioIfUsed: true,
    },
    secondaryChar: {
      inheritProportionsFromPrimary: true,
      noGlassesEnforced: true,
      stylizationLevel: 0.65,
      eyeScaleMultiplier: 1.14,
      jawSoftness: 0.25,
      silhouetteSimplification: 0.55,
      shaderModel: "matte-satin-adult",
      specularSoftness: 0.58,
      hairSculptClumping: 0.5,
      beardSculptStyle: "clean-sculpted-trim",
      exaggerationCap: 0.2,
      syncWardrobeWithPrimary: true,
      garmentColorHex: "#2F3336",
      syncCameraWithPrimary: true,
      syncRigWithPrimary: true,
      badgeTextAr: "مولّد بالذكاء الاصطناعي",
      badgeTextEn: "AI-generated",
    },
    background: {
      themeExportMode: "dual-export",
      enforceBrandTokensOnly: true,
      forbidBluePurpleNeon: true,
      studioPreset: "warm-stone-minimalist",
      wallTextureIntensity: 0.35,
      shelvingVisible: true,
      deskPropsDensity: "minimal",
      plantAccents: true,
      keyLightKelvinLightTheme: 5200,
      keyLightKelvinDarkTheme: 3200,
      keyLightAngleDeg: 38,
      fillLightRatio: 0.45,
      ambientOcclusionStrength: 0.42,
      apertureFStop: 2.8,
      backgroundBlurPx: 6,
      vignetteOpacity: 0.12,
      diagramZoneXPercent: 5,
      diagramZoneWidthPercent: 38,
      captionSafeBottomPercent: 16,
      topChromeSafePercent: 11,
    },
    dialogueTheme: {
      arabicFont: "IBM Plex Sans Arabic",
      latinFont: "Plus Jakarta Sans",
      monoFont: "JetBrains Mono",
      defaultDirection: "rtl",
      dialectStyle: "egyptian-arabic-tech-english",
      teachingPersona: "experienced-colleague-engineer",
      pacingWpm: 138,
      pedagogicalStructure: "problem-why-example-result",
      forbidSalesFiller: true,
      captionPosition: "bottom-center",
      captionBgOpacity: 0.88,
      captionFontSizePx: 20,
      maxCharsPerCaptionLine: 44,
      highlightTechTermsWithAccent: true,
      exportSubtitleFormats: ["vtt", "srt"],
      diagramCardRadiusPx: 12,
      badgePlacement: "top-right",
      showBadgeMetadataTooltip: true,
      audioPath: "path-a-human-recording",
      forbidUnauthorizedVoiceClone: true,
      visemeStandard: "Oculus_15_ARKit_Mapped",
      forcedAlignmentTool: "whisperx",
      separateAudioCaptionsLipsync: true,
    },
    droneDesign: {
      activeLens: "technical-lead",
      useExactBrandKitSvgPaths: true,
      brandKitCommitRef: "origin/main d328f34",
      bodyFormFactor: "spherical-disc",
      scalePercentOfFrame: 11,
      shellFinish: "matte-warm-ceramic",
      shellHexLight: "#FBFBF7",
      shellHexDark: "#E7E6DE",
      bezelHex: "#171814",
      thrusterStyle: "slim-brushed-bronze-pods",
      equatorialRingAccent: true,
      anchorXPercent: 84,
      anchorYPercent: 34,
      minHeadClearancePercent: 7,
      idleHoverAmplitudePx: 3.5,
      idleHoverPeriodSec: 6.0,
      presenterYawTrackingDeg: 3,
      conceptCueNodDeg: 1.5,
      returnToCalmIdleDuringSpeech: true,
      allOrbitalSweepSec: 4.5,
      tlStructuralPulseSec: 4.5,
      tlBreatheScaleMax: 1.018,
      saDrawingTraceSec: 4.8,
      switchTransitionMs: 330,
      switchTransitionEasing: "cubic-bezier(0.22, 1, 0.36, 1)",
      switchTransitionOrigin: "synced-roleLens.motion.ts@d328f34",
      reducedMotionStaticLens: true,
      exportStillFrameAlternative: true,
    },
  },
  {
    id: "preset_ai_sa_architecture",
    name: "AI Draft — Solution Architect (Dark Studio)",
    slug: "ai-draft-sa-dark",
    version: "1.0.0",
    description:
      "Pre-configured for unreviewed AI-generated architectural deep dives using Secondary Stylized AI Avatar and Solution Architect drafting trace.",
    tags: ["ai-generated", "solution-architect", "dark"],
    updatedAt: "2026-12-21T00:00:00Z",
    createdBy: "AI Content Pipeline",
    primaryChar: {
      portraitReferenceFile: "88433858-F163-4683-85C2-78B6DB00058B.png",
      likenessLockStrength: 0.92,
      noGlassesEnforced: true,
      hairStyle: "short-cropped-dark",
      eyebrowThickness: "natural-thick",
      eyeColor: "warm-brown",
      beardLengthMm: 3.0,
      mustacheTrim: "neat-short",
      skinSubsurfaceScattering: 0.55,
      skinWarmthKelvinShift: 40,
      renderTarget: "ai-video-keyframe",
      realismLevel: 0.85,
      materialRoughness: 0.5,
      rimLightIntensity: 0.36,
      rimLightColorToken: "--accent",
      garmentType: "dark-charcoal-crewneck",
      garmentColorHex: "#2F3336",
      chestLogoEnabled: false,
      aspectRatio: "16:9",
      shotType: "waist-up-medium",
      focalLengthMm: 50,
      subjectCenterXPercent: 64,
      eyeLineYPercent: 33,
      rigStandard: "arkit-52",
      defaultExpression: "focused-emphasis",
      gestureIntensity: 0.4,
      blinkRatePerMin: 14,
      headNodAmplitudeDeg: 2.5,
      badgeTextAr: "بإشراف مصطفى",
      badgeTextEn: "Human-supervised",
      discloseSynthesizedAudioIfUsed: true,
    },
    secondaryChar: {
      inheritProportionsFromPrimary: true,
      noGlassesEnforced: true,
      stylizationLevel: 0.72,
      eyeScaleMultiplier: 1.16,
      jawSoftness: 0.28,
      silhouetteSimplification: 0.6,
      shaderModel: "matte-satin-adult",
      specularSoftness: 0.62,
      hairSculptClumping: 0.52,
      beardSculptStyle: "clean-sculpted-trim",
      exaggerationCap: 0.2,
      syncWardrobeWithPrimary: true,
      garmentColorHex: "#2F3336",
      syncCameraWithPrimary: true,
      syncRigWithPrimary: true,
      badgeTextAr: "مولّد بالذكاء الاصطناعي",
      badgeTextEn: "AI-generated",
    },
    background: {
      themeExportMode: "dark",
      enforceBrandTokensOnly: true,
      forbidBluePurpleNeon: true,
      studioPreset: "dark-architectural-study",
      wallTextureIntensity: 0.4,
      shelvingVisible: true,
      deskPropsDensity: "minimal",
      plantAccents: true,
      keyLightKelvinLightTheme: 5200,
      keyLightKelvinDarkTheme: 3100,
      keyLightAngleDeg: 42,
      fillLightRatio: 0.4,
      ambientOcclusionStrength: 0.5,
      apertureFStop: 2.4,
      backgroundBlurPx: 8,
      vignetteOpacity: 0.18,
      diagramZoneXPercent: 5,
      diagramZoneWidthPercent: 40,
      captionSafeBottomPercent: 16,
      topChromeSafePercent: 11,
    },
    dialogueTheme: {
      arabicFont: "IBM Plex Sans Arabic",
      latinFont: "Plus Jakarta Sans",
      monoFont: "JetBrains Mono",
      defaultDirection: "rtl",
      dialectStyle: "egyptian-arabic-tech-english",
      teachingPersona: "staff-architect-mentor",
      pacingWpm: 132,
      pedagogicalStructure: "problem-why-example-result",
      forbidSalesFiller: true,
      captionPosition: "bottom-center",
      captionBgOpacity: 0.9,
      captionFontSizePx: 20,
      maxCharsPerCaptionLine: 44,
      highlightTechTermsWithAccent: true,
      exportSubtitleFormats: ["vtt", "srt"],
      diagramCardRadiusPx: 12,
      badgePlacement: "top-right",
      showBadgeMetadataTooltip: true,
      audioPath: "path-b-synthesized-script",
      forbidUnauthorizedVoiceClone: true,
      visemeStandard: "Oculus_15_ARKit_Mapped",
      forcedAlignmentTool: "whisperx",
      separateAudioCaptionsLipsync: true,
    },
    droneDesign: {
      activeLens: "solution-architect",
      useExactBrandKitSvgPaths: true,
      brandKitCommitRef: "origin/main d328f34",
      bodyFormFactor: "spherical-disc",
      scalePercentOfFrame: 11,
      shellFinish: "matte-warm-ceramic",
      shellHexLight: "#FBFBF7",
      shellHexDark: "#E7E6DE",
      bezelHex: "#0E0F0C",
      thrusterStyle: "slim-brushed-bronze-pods",
      equatorialRingAccent: true,
      anchorXPercent: 84,
      anchorYPercent: 34,
      minHeadClearancePercent: 7,
      idleHoverAmplitudePx: 3.0,
      idleHoverPeriodSec: 6.5,
      presenterYawTrackingDeg: 3,
      conceptCueNodDeg: 1.5,
      returnToCalmIdleDuringSpeech: true,
      allOrbitalSweepSec: 4.5,
      tlStructuralPulseSec: 4.5,
      tlBreatheScaleMax: 1.018,
      saDrawingTraceSec: 4.8,
      switchTransitionMs: 330,
      switchTransitionEasing: "cubic-bezier(0.22, 1, 0.36, 1)",
      switchTransitionOrigin: "synced-roleLens.motion.ts@d328f34",
      reducedMotionStaticLens: true,
      exportStillFrameAlternative: true,
    },
  },
];

/**
 * v1.0.1 of the master preset: a tighter close-up with warmer dark-theme light.
 * Shipped so the preset diff viewer has a real version pair to compare.
 */
const MASTER_V101: BlueprintPreset = JSON.parse(JSON.stringify(DEFAULT_PRESETS[0]));
MASTER_V101.id = "preset_mostafa_tl_master_v101";
MASTER_V101.version = "1.0.1";
MASTER_V101.updatedAt = "2026-12-21T12:00:00Z";
MASTER_V101.description = "v1.0.1: chest-up close-up at 65mm, warmer 3000K dark key light, slower drone hover.";
MASTER_V101.primaryChar.shotType = "chest-up-closeup";
MASTER_V101.primaryChar.focalLengthMm = 65;
MASTER_V101.primaryChar.eyeLineYPercent = 31;
MASTER_V101.background.keyLightKelvinDarkTheme = 3000;
MASTER_V101.background.vignetteOpacity = 0.16;
MASTER_V101.droneDesign.idleHoverPeriodSec = 7;
DEFAULT_PRESETS.splice(1, 0, MASTER_V101);

export const DEFAULT_COURSES: Course[] = [
  {
    id: "course_payment_systems",
    slug: "reliable-payment-apis",
    titleAr: "تصميم خدمات المدفوعات الموثوقة",
    titleEn: "Designing Reliable Payment APIs",
    domain: "Software Engineering",
    level: "Intermediate",
    description:
      "Practical backend engineering track covering idempotency, distributed retries, ledger consistency, and failure recovery.",
    defaultPresetId: "preset_mostafa_tl_master",
    updatedAt: "2026-12-21T00:00:00Z",
    lessons: [
      {
        id: "lesson_idempotency_pilot",
        slug: "prevent-duplicate-payments-idempotency",
        titleAr: "إزاي نمنع تكرار عملية الدفع؟",
        titleEn: "How Do We Prevent Duplicate Payments? (Idempotency)",
        kind: "standard",
        activeLens: "technical-lead",
        contentSource: "human-supervised",
        presetId: "preset_mostafa_tl_master",
        summary:
          "45–60s pilot lesson explaining network retries, duplicate charges, and implementing an Idempotency-Key store safely.",
        reviewerSignoff: {
          approvedBy: "Mostafa ElSheikh",
          approvedAt: "2026-12-21T00:00:00Z",
        },
        concepts: [
          {
            id: "concept_idemp_video",
            title: "شرح الفكرة: ليه الـ Retry ممكن يخصم مرتين؟",
            type: "video-reading",
            estimatedMinutes: 3,
            readingMarkdown: `### المشكلة العملية
في أي نظام مدفوعات عبر الإنترنت، الـ **Network Timeout** أمر طبيعي ومتكرر. العميل يضغط **ادفع**، الطلب \`POST /pay\` يوصل للسيرفر والخصم ينجح فعلاً، لكن الـ response يقع في الطريق.

### الحل: \`Idempotency-Key\`
الـ Client يبعت مفتاح فريد مع كل محاولة دفع (مثلاً \`Idempotency-Key: pay_9481\`). السيرفر بيخزن المفتاح مع نتيجة أول عملية:
- **أول مرة:** ينفّذ الخصم ويحفظ النتيجة.
- **أي إعادة إرسال بنفس المفتاح:** يرجّع نفس الـ \`200 OK\` المحفوظ بدون خصم جديد.`,
            videoMeta: {
              durationSec: 54,
              audioPath: "path-a-human-recording",
              diagramSnippet: "POST /pay + Idempotency-Key: pay_9481 -> 1x Charge (200 OK)",
              scriptSegments: [
                {
                  id: "seg_1",
                  shotCode: "S02",
                  startSec: 3.5,
                  endSec: 12.5,
                  spokenText:
                    "خلّينا نفترض إن عندنا خدمة بتعالج المدفوعات. لو نفس الطلب اتبعت مرتين، إزاي نضمن إن المبلغ ما يتخصمش مرتين؟",
                  visualNote: "Waist-up presenter + clean POST /pay flow on left card",
                  droneCue: "calm_idle",
                  expression: "warm_explaining",
                },
                {
                  id: "seg_2",
                  shotCode: "S03",
                  startSec: 12.5,
                  endSec: 24.0,
                  spokenText:
                    "المشكلة بتحصل كتير في الشبكات: المستخدم يضغط دفع، السيرفر ينفّذ الخصم، بس الـ response يقع قبل ما يرجع. الـ client يعمل retry، فيبعت نفس الـ POST request تاني… وهنا ممكن العميل يتخصم منه مرتين.",
                  visualNote: "Split retry timeline showing timeout + 2x charge risk in --danger",
                  droneCue: "subtle_nod",
                  expression: "focused_problem",
                },
                {
                  id: "seg_3",
                  shotCode: "S04",
                  startSec: 24.0,
                  endSec: 37.5,
                  spokenText:
                    "الحل العملي هو الـ Idempotency Key. الـ client بيبعت مع كل محاولة دفع مفتاح فريد في الـ header، زي pay_9481. السيرفر يحفظ المفتاح ده مع نتيجة أول عملية ناجحة.",
                  visualNote: "Highlight Idempotency-Key header in --accent + key store check",
                  droneCue: "concept_cue",
                  expression: "confident_solution",
                },
                {
                  id: "seg_4",
                  shotCode: "S05",
                  startSec: 37.5,
                  endSec: 46.0,
                  spokenText:
                    "لو نفس الطلب وصل تاني بنفس الـ key، السيرفر مش بيعيد الخصم؛ بيرجّع نفس النتيجة المحفوظة. كده الـ retry يبقى آمن تماماً، والخصم يحصل مرة واحدة بس.",
                  visualNote: "Retry hits cached receipt -> green --ok 1x Charge badge",
                  droneCue: "calm_idle",
                  expression: "warm_explaining",
                },
              ],
            },
          },
          {
            id: "concept_idemp_quiz",
            title: "اختبار سريع: سلوك الـ Idempotency Key",
            type: "quiz",
            estimatedMinutes: 2,
            readingMarkdown: "تأكد من فهمك للحالات الحدية قبل كتابة الكود.",
            quizQuestions: [
              {
                id: "q_1",
                prompt:
                  "وصل نفس الـ Idempotency-Key مرتين لنفس عملية الدفع بعد نجاح المرة الأولى. إيه السلوك الصحيح للسيرفر؟",
                multiSelect: false,
                correctOptionIds: ["opt_b"],
                options: [
                  {
                    id: "opt_a",
                    text: "ينفّذ خصم جديد ويرجع رقم عملية جديد",
                    explanation: "خطأ — ده هيسبب Double Charge للعميل.",
                  },
                  {
                    id: "opt_b",
                    text: "يرجّع نفس النتيجة المحفوظة من أول محاولة بدون إعادة الخصم",
                    explanation: "صحيح — كده الـ client retry يكون آمن 100%.",
                  },
                  {
                    id: "opt_c",
                    text: "يرجع HTTP 500 ويوقف الخدمة",
                    explanation: "خطأ — خطأ 500 هيخلي الـ client يعمل retries أكتر بلا داعي.",
                  },
                ],
              },
            ],
          },
          {
            id: "concept_idemp_code",
            title: "تحدي برمجي: بناء Middleware للـ Idempotency",
            type: "code-problem",
            estimatedMinutes: 8,
            readingMarkdown:
              "اكتب دالة `processPayment(store, key, amount)` بحيث تخصم المبلغ مرة واحدة فقط لكل `key` وترجّع نفس الـ receipt عند التكرار.",
            codeProblem: {
              language: "javascript",
              instructions:
                "أكمل الدالة `processPayment(store, key, amount)`:\n1. لو `key` فاضي، ارمي Error.\n2. لو `store.has(key)`، رجّع النتيجة المحفوظة مع `replayed: true` وبدون زيادة عداد الخصم.\n3. غير كده احفظ `{ key, amount, status: 'CHARGED', replayed: false }` في `store` ورجّعه.",
              starterCode: `function processPayment(store, key, amount) {
  if (!key) {
    throw new Error("Idempotency-Key is required");
  }
  // TODO: check store for existing key and return cached receipt with replayed: true
  const receipt = { key, amount, status: "CHARGED", replayed: false };
  store.set(key, receipt);
  return receipt;
}`,
              solutionCode: `function processPayment(store, key, amount) {
  if (!key) {
    throw new Error("Idempotency-Key is required");
  }
  if (store.has(key)) {
    const existing = store.get(key);
    return { ...existing, replayed: true };
  }
  const receipt = { key, amount, status: "CHARGED", replayed: false };
  store.set(key, receipt);
  return receipt;
}`,
              criteria: [
                {
                  id: "crit_1",
                  label: "First call charges once and returns status CHARGED",
                  kind: "js-assertion",
                  expression:
                    "const s = new Map(); const r1 = processPayment(s, 'pay_9481', 250); return r1.status === 'CHARGED' && r1.amount === 250 && r1.replayed === false && s.size === 1;",
                  weight: 35,
                },
                {
                  id: "crit_2",
                  label: "Duplicate key returns cached receipt without creating a second charge",
                  kind: "js-assertion",
                  expression:
                    "const s = new Map(); processPayment(s, 'pay_9481', 250); const r2 = processPayment(s, 'pay_9481', 250); return r2.replayed === true && r2.amount === 250 && s.size === 1;",
                  weight: 45,
                },
                {
                  id: "crit_3",
                  label: "Missing key throws validation error",
                  kind: "js-assertion",
                  expression:
                    "const s = new Map(); try { processPayment(s, '', 100); return false; } catch (e) { return true; }",
                  weight: 20,
                },
              ],
            },
          },
          {
            id: "concept_idemp_python",
            title: "تمرين Python: مفتاح الـ idempotency",
            type: "code-problem",
            estimatedMinutes: 8,
            readingMarkdown:
              "نفس الفكرة بس في **Python**. الكود بيشتغل في المتصفح عندك (Pyodide)، من غير أي server.",
            codeProblem: {
              language: "python",
              instructions:
                "اكتب `charge(store, key, amount)`:\n\n1. لو `key` فاضي ارمي `ValueError`.\n2. لو `key` موجود في `store` رجّع نفس الإيصال مع `replayed = True`.\n3. غير كده خزّن `{\"key\": key, \"amount\": amount, \"replayed\": False}` ورجّعه.\n\nالـ `store` هنا `dict`.",
              starterCode: `def charge(store, key, amount):
    if not key:
        raise ValueError("Idempotency-Key is required")
    # TODO: return the stored receipt with replayed=True when the key repeats
    receipt = {"key": key, "amount": amount, "replayed": False}
    store[key] = receipt
    return receipt
`,
              solutionCode: `def charge(store, key, amount):
    if not key:
        raise ValueError("Idempotency-Key is required")
    if key in store:
        return {**store[key], "replayed": True}
    receipt = {"key": key, "amount": amount, "replayed": False}
    store[key] = receipt
    return receipt
`,
              criteria: [
                {
                  id: "py_crit_1",
                  label: "First call charges and is not a replay",
                  kind: "io-case",
                  expression: "",
                  functionName: "charge",
                  argsJson: '[{}, "pay_1", 250]',
                  expectedJson: '{"key": "pay_1", "amount": 250, "replayed": false}',
                  weight: 30,
                },
                {
                  id: "py_crit_2",
                  label: "A repeated key returns the stored receipt as a replay",
                  kind: "py-assertion",
                  expression:
                    "store = {}\ncharge(store, 'pay_2', 100)\nsecond = charge(store, 'pay_2', 100)\nreturn second['replayed'] is True and len(store) == 1",
                  weight: 40,
                },
                {
                  id: "py_crit_3",
                  label: "Replay keeps the original amount even if a different amount is sent",
                  kind: "py-assertion",
                  expression:
                    "store = {}\ncharge(store, 'pay_3', 100)\nreturn charge(store, 'pay_3', 999)['amount'] == 100",
                  weight: 20,
                  hidden: true,
                },
                {
                  id: "py_crit_4",
                  label: "Empty key raises ValueError",
                  kind: "py-assertion",
                  expression: "try:\n    charge({}, '', 1)\nexcept ValueError:\n    return True\nreturn False",
                  weight: 10,
                  hidden: true,
                },
              ],
            },
          },
        ],
      },
      {
        id: "lesson_project_gateway",
        slug: "project-idempotent-payment-gateway",
        titleAr: "مشروع عملي: بوابة دفع مقاومة للتكرار",
        titleEn: "Capstone Project: Idempotent Payment Gateway Service",
        kind: "project",
        activeLens: "solution-architect",
        contentSource: "ai-generated",
        presetId: "preset_ai_sa_architecture",
        summary:
          "Hands-on project combining architectural reading, video overview, and either an in-browser coding submission or manual ZIP/repo upload.",
        projectConfig: {
          mode: "both",
          deliverableChecklist: [
            "POST /payments endpoint accepting Idempotency-Key header",
            "Request payload hash mismatch returns HTTP 409 Conflict",
            "TTL expiration policy documented for key store (24h)",
            "Automated retry test proving 1x ledger debit under 5 concurrent retries",
          ],
          acceptedFileExtensions: [".zip", ".tar.gz", ".pdf", ".md"],
          maxUploadMb: 25,
          rubricNotes:
            "Evaluated on concurrency safety (unique index / distributed lock), HTTP status semantics, and clear architecture notes.",
          starterWorkspaceCode: `// Minimal Gateway Handler Prototype
export async function handlePayRequest(headers, body, repo) {
  const key = headers["idempotency-key"];
  if (!key) return { status: 400, error: "Missing Idempotency-Key" };
  // Implement lock + payload hash check + single debit here
  return { status: 200, receiptId: key };
}`,
        },
        concepts: [
          {
            id: "concept_proj_overview",
            title: "ملخص المشروع ومتطلبات التسليم",
            type: "project-overview",
            estimatedMinutes: 10,
            readingMarkdown: `### هدف المشروع
ابنِ خدمة دفع مصغرة تتعامل بأمان مع إعادة الإرسال المتزامنة (**Concurrent Retries**) وتكتشف لو نفس المفتاح استُخدم مع مبلغ مختلف (\`409 Conflict\`).

### طرق التسليم المتاحة
يمكنك التسليم مباشرة من مساحة الكود بالأسفل، أو رفع ملف \`.zip\` / رابط مستودع GitHub.`,
            videoMeta: {
              durationSec: 60,
              audioPath: "path-b-synthesized-script",
              diagramSnippet: "Client Retries (x5) -> Unique Key Lock -> Single Ledger Commit",
              scriptSegments: [
                {
                  id: "pseg_1",
                  shotCode: "P01",
                  startSec: 0,
                  endSec: 15,
                  spokenText:
                    "في المشروع ده هنحوّل فكرة الـ Idempotency لخدمة حقيقية تتحمل 5 طلبات متزامنة بنفس المفتاح بدون أي خصم مكرر.",
                  visualNote: "Solution Architect lens drone + concurrency lock architecture diagram",
                  droneCue: "intro_lens_pulse",
                  expression: "focused_problem",
                },
              ],
            },
          },
          {
            id: "concept_proj_exercise",
            title: "تمرين تحضيري: تصميم جدول Idempotency في PostgreSQL",
            type: "exercise",
            estimatedMinutes: 5,
            readingMarkdown:
              "قبل كتابة الكود، صمم الـ Schema اللي بتضمن عدم تكرار المفتاح على مستوى قاعدة البيانات.",
            exerciseSteps: [
              "أنشئ جدول `idempotency_keys` بعمود `key TEXT PRIMARY KEY`.",
              "أضف عمود `request_hash TEXT NOT NULL` لاكتشاف تغيير الـ payload.",
              "أضف عمود `response_body JSONB` و `expires_at TIMESTAMPTZ`.",
            ],
            exerciseHints: [
              "استخدم `INSERT ... ON CONFLICT (key) DO NOTHING` لمنع سباق التنفيذ (Race Condition).",
            ],
            exerciseSolution: `CREATE TABLE idempotency_keys (
  key TEXT PRIMARY KEY,
  request_hash TEXT NOT NULL,
  status_code INT NOT NULL,
  response_body JSONB,
  created_at TIMESTAMPTZ DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);`,
          },
        ],
      },
    ],
  },
];
