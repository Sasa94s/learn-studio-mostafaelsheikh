# مفتاح تشغيل CI

تشغيل GitHub Actions في هذا المستودع **متوقف افتراضيًا** لتوفير دقائق Actions المدفوعة.
كل وظيفة (job) في كل workflow تحمل الشرط نفسه:

```yaml
if: vars.CI_ENABLED == 'true' || github.event_name == 'workflow_dispatch'
```

الوظيفة التي كان لها شرط `if:` من قبل تحتفظ به، ويُضمّ إليه الشرط الجديد بـ `&&`:

```yaml
if: (vars.CI_ENABLED == 'true' || github.event_name == 'workflow_dispatch') && (<الشرط القديم>)
```

## كيف يعمل

- `CI_ENABLED` **متغيّر** (variable) في GitHub Actions، وليس سرًّا (secret).
- عندما يكون غير مُعرَّف، أو قيمته أي شيء غير `true`، تبدأ الـ workflow عند الـ push وطلبات الدمج
  والجدولة، لكن كل وظائفها **تُتخطّى** (skipped). الوظيفة المُتخطّاة لا تستخدم أي runner ولا تُحتسب لها دقائق.
- كل workflow فيها `workflow_dispatch:` داخل `on:`، لذا فإن **Actions ← (الـ workflow) ← Run workflow**
  يشغّل الوظائف دائمًا، أيًّا كانت قيمة المتغيّر.
- الوظيفة المُتخطّاة تُعدّ ناجحة في فحوص الحالة المطلوبة (required status checks)، فلا تُحجب طلبات الدمج
  أثناء إيقاف CI.

## تشغيل CI

لهذا المستودع (وهو تابع لحساب شخصي، فاستخدم متغيّر المستودع):

```bash
gh variable set CI_ENABLED --body true --repo Sasa94s/learn-studio-mostafaelsheikh
```

إذا انتقل المستودع يومًا إلى منظمة (organization)، يمكن لمتغيّر واحد أن يشغّل كل المستودعات معًا:

```bash
gh variable set CI_ENABLED --body true --org <ORG> --visibility all
```

متغيّر المستودع يتقدّم على متغيّر المنظمة الذي يحمل الاسم نفسه.

من واجهة الويب: **Settings ← Secrets and variables ← Actions ← Variables ← New repository variable**،
الاسم `CI_ENABLED` والقيمة `true`.

## إيقاف CI

```bash
gh variable delete CI_ENABLED --repo Sasa94s/learn-studio-mostafaelsheikh
# أو أبقِ المتغيّر واجعل قيمته أي شيء غير true:
gh variable set CI_ENABLED --body false --repo Sasa94s/learn-studio-mostafaelsheikh
```

على مستوى المنظمة: `gh variable delete CI_ENABLED --org <ORG>`.

## تشغيل workflow واحدة يدويًا

```bash
gh workflow run <ملف أو اسم الـ workflow> --ref <الفرع>
```

أو من **Actions ← (الـ workflow) ← Run workflow**.

## الـ workflows المشمولة

| الـ workflow | الملف | الوظائف |
| --- | --- | --- |
| Check | `check.yml` | `frontend` و`backend` و`firestore` و`docs` |
| Publish docs | `docs-publish.yml` | `publish` (عند الـ push إلى `main` بتغييرات في `docs/`) |
| Mac app | `mac-app.yml` | `build` (يدويًا فقط، على جهاز macOS) |

أثناء إيقاف CI تظهر هذه الوظائف متخطّاة (skipped) في طلبات الدمج وعند الـ push إلى `main`.

## قاعدة لأي workflow جديدة

**أي workflow جديدة يجب أن تحمل شرط `if:` نفسه على كل وظيفة فيها، وأن تضم `workflow_dispatch:` داخل `on:`.**
الوظيفة التي لا تحمل الشرط تعمل، وتُحتسب لها دقائق، حتى وCI متوقف.
الـ workflows القابلة لإعادة الاستخدام (`on: workflow_call`) تحتاج الشرط على وظائفها أيضًا،
وكذلك الوظائف التي تكتفي باستدعاء workflow أخرى عبر `uses:`.

افحص ملفات الـ workflow بأداة [actionlint](https://github.com/rhysd/actionlint) قبل الـ push.
