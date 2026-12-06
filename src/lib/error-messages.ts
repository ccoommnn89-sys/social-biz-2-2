const messages: Array<[RegExp, string]> = [
  [/invalid login credentials|invalid email or password|email or password is incorrect/i, "البريد الإلكتروني أو كلمة المرور غير صحيحة."],
  [/user not found|no user found|account does not exist/i, "هذا الحساب غير موجود. تأكد من بيانات الدخول أو أنشئ حساباً جديداً."],
  [/email not confirmed|email_not_confirmed/i, "لم يتم تأكيد البريد الإلكتروني بعد. افتح رسالة التأكيد ثم حاول تسجيل الدخول."],
  [/user already registered|already registered|email.*already.*(use|exist)/i, "هذا البريد الإلكتروني مسجّل مسبقاً. جرّب تسجيل الدخول."],
  [/password.*(at least|short|characters)|weak password|password should/i, "كلمة المرور ضعيفة. استخدم ٨ أحرف على الأقل واختر كلمة مرور أقوى."],
  [/invalid email|email.*valid/i, "صيغة البريد الإلكتروني غير صحيحة."],
  [/too many requests|rate limit|request rate/i, "محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم حاول مرة ثانية."],
  [/network|fetch failed|failed to fetch|load failed/i, "تعذر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة ثانية."],
  [/timeout|timed out/i, "انتهت مهلة الاتصال. حاول مرة ثانية."],
  [/permission denied|not authorized|unauthorized|row-level security/i, "ما عندك صلاحية لتنفيذ هذا الإجراء."],
  [/duplicate key|unique constraint/i, "هذه البيانات مسجّلة مسبقاً."],
  [/not-null constraint|null value/i, "أكمل الحقول المطلوبة قبل المتابعة."],
  [/foreign key constraint/i, "تعذر إكمال العملية بسبب ارتباط البيانات بسجل آخر."],
  [/invalid.*token|token.*expired|jwt expired/i, "انتهت صلاحية الجلسة. سجّل الدخول مرة ثانية."],
];

export function getArabicErrorMessage(error: unknown, fallback = "تعذر إكمال العملية. حاول مرة ثانية."): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const normalized = raw.trim();
  if (!normalized) return fallback;
  if (/[\u0600-\u06FF]/.test(normalized)) return normalized;
  const match = messages.find(([pattern]) => pattern.test(normalized));
  return match?.[1] ?? fallback;
}
