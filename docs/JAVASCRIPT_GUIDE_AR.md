<!-- TEAM P03 | STEP P03-068 | Review this file, then remove this marker only. -->

# partsync — دليل JavaScript وبدء التطوير

المشروع مكتوب بـ **JavaScript وJSX** ويستخدم ES Modules. لا توجد ملفات `.ts` أو `.tsx`، ولا توجد خطوة `tsc` ضمن أوامر البناء.

## هيكل المشروع

| المسار                   | المسؤولية                                                 |
| ------------------------ | --------------------------------------------------------- |
| `client/src/pages/`      | صفحات React ومسارات العرض                                 |
| `client/src/components/` | مكونات الواجهة: layout وshared وui وdomain وretail وscene |
| `client/src/hooks/`      | Hooks الخاصة بالواجهة والبيانات                           |
| `client/src/services/`   | خدمات AI وSupabase والبحث والمتاجر والحفظ                 |
| `client/src/lib/`        | قواعد التوافق والأسعار والحسابات والأدوات المشتركة        |
| `client/src/store/`      | حالة التجميعة وإعدادات الواجهة                            |
| `client/src/i18n/`       | ملفات اللغة العربية والإنجليزية                           |
| `client/public/`         | الصور وملفات البيانات الثابتة ولقطات المتاجر              |
| `server/api/`            | مسارات تسجيل الحسابات والـ AI                             |
| `server/lib/`            | منطق الخادم المشترك، ومنه وكيل Gemini                     |
| `server/supabase/`       | SQL migrations وSupabase Edge Functions                   |
| `server/scripts/`        | أدوات الفحص والصيانة وتحديث بيانات المتاجر                |
| `server/test/`           | اختبارات خادم Node                                        |
| `docs/`                  | التوثيق الحالي وأرشيف المستندات السابقة                   |
| `team/`                  | خريطة ملكية الملفات وخطة الأفراد الخمسة                   |

## المتطلبات والتثبيت

- Node.js 22 أو أحدث.
- pnpm متوافق مع `pnpm-lock.yaml`.

من جذر المستودع:

```bash
pnpm install --frozen-lockfile
```

## إعداد ملفات البيئة

أنشئ ملفين محليين من القوالب ولا ترفع الملفين الناتجين إلى Git:

```powershell
Copy-Item client/.env.example client/.env.local
Copy-Item server/.env.example server/.env
```

- `client/.env.local`: متغيرات `VITE_*` العامة فقط. أي قيمة فيها يمكن أن تظهر في ملفات المتصفح.
- `server/.env`: أسرار Supabase وGemini وإعدادات خادم Node. لا تنسخ هذا الملف إلى `client/`.
- لا تضع `SUPABASE_SECRET_KEY` أو مفاتيح Gemini داخل أي متغير يبدأ بـ `VITE_`.

## التشغيل

تشغيل الواجهة والخادم معًا من الجذر:

```bash
pnpm dev
```

التشغيل المستقل:

```bash
pnpm dev:client
pnpm dev:server
```

العناوين الافتراضية:

- Client: `http://localhost:5173`
- API Server: `http://localhost:3001`
- فحص الخادم: `http://localhost:3001/api/health`

## أهم أوامر الجودة

```bash
pnpm lint
pnpm test
pnpm test:server
pnpm audit:env
pnpm audit:prices
pnpm audit:all
```

فحوص JavaScript المباشرة التي لا تحتاج إلى تثبيت حزم الواجهة يمكن تشغيلها بـ Node، مثل:

```bash
node server/scripts/verify-ai-function.mjs
node server/scripts/verify-signup-resilience.mjs
node server/scripts/verify-catalogue-categories.mjs
node server/scripts/verify-price-integrity.mjs
```

## قواعد كتابة الكود

1. استخدم `.js` للمنطق والخدمات و`.jsx` لمكونات React.
2. استخدم `import` و`export` بدل CommonJS داخل تطبيق العميل والخادم.
3. لا تنسخ منطق الأسعار أو التوافق إلى صفحات متعددة؛ استخدم الدوال المشتركة داخل `client/src/lib/`.
4. لا تتصل الواجهة مباشرة بمفاتيح Gemini أو بمفتاح Supabase Service Role؛ تمر طلبات الخادم عبر `/api/*`.
5. أضف أي نص واجهة جديد إلى ملفي الترجمة العربي والإنجليزي.
6. أضف اختبارات عند تعديل حسابات الأسعار أو التوافق أو عقود API.
7. لا تحذف تعليقات الأمان أو الشرح. علامات `TEAM Pxx | STEP Pxx-nnn` مؤقتة للتنسيق، وتحذف فقط عند إتمام مراجعة الملف بحسب `team/FILE_OWNERSHIP.csv`.

## العمل ضمن فريق من خمسة أفراد

راجع `team/TEAM_SPLIT_AR.md` لمعرفة مالك كل ملف، ثم استخدم ملف `.sparse-checkout.person-0N` للحصول على نطاق العمل المخصص. ملفات `.gitignore.person-0N` مساعدة لاستبعاد الملفات المحلية غير المتتبعة فقط؛ لا تمنح صلاحيات وصول ولا تخفي الملفات المتتبعة بالفعل.
