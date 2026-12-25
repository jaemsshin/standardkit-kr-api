// StandardKit KR Fact API + MCP server — Cloudflare Worker (ES module, zero dependencies).
// Free tier v1: no auth, CORS open, static verified data only.
//
// Routes:
//   GET /                                   landing page (HTML, or JSON with Accept: application/json)
//   GET /health                             liveness
//   GET /openapi.json                       OpenAPI 3.1 spec
//   GET /v1/holidays?year=2026|2027         Korean holidays (2026–2027)
//   GET /v1/business-days?start=&end=       count business days in a range
//   GET /v1/business-days/add?start=&days=  add/subtract business days
//   GET /v1/rates/2027                      verified 2027 minimum wage, 4대보험, withholding, transit deduction
//   GET /v1/rates/2027/insurance?monthlySalary=  employee & employer contributions
//   POST /mcp                               MCP Streamable HTTP (JSON-RPC 2.0)
//   GET /mcp                                MCP server metadata

import {
  SERVICE,
  VERSION,
  UPDATED,
  TIER,
  HOLIDAY_COVERAGE,
  DISCLAIMER,
  SOURCES,
  HOLIDAYS,
  INDUSTRIES_2026,
  RATES_2027,
} from "./data.js";

const DAY_MS = 86400000;
const MAX_RANGE_DAYS = 3660; // ~10 years
const MAX_ADD_DAYS = 1000;
const MAX_SALARY = 100000000; // 1억원/월
const MCP_PROTOCOLS = ["2024-11-05", "2025-03-26", "2025-06-18"];
const MCP_DEFAULT_PROTOCOL = "2025-03-26";
const HOMEPAGE = "https://standardkit-daily.pages.dev/";

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/* ------------------------------------------------------------------ *
 * Date helpers (UTC-only, YYYY-MM-DD strings)
 * ------------------------------------------------------------------ */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDate(value) {
  if (typeof value !== "string") return null;
  const m = ISO_DATE_RE.exec(value.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function iso(dt) {
  return dt.toISOString().slice(0, 10);
}

function shiftDays(dt, n) {
  const x = new Date(dt.getTime());
  x.setUTCDate(x.getUTCDate() + n);
  return x;
}

function isWeekend(dt) {
  const w = dt.getUTCDay();
  return w === 0 || w === 6;
}

function weekdayName(dt) {
  return WEEKDAY_NAMES[dt.getUTCDay()];
}

const HOLIDAY_MAP = Object.create(null);
for (const h of HOLIDAYS) {
  HOLIDAY_MAP[h.date] = { ...h, weekday: weekdayName(parseDate(h.date)) };
}

const COVERAGE_FROM_MS = parseDate(HOLIDAY_COVERAGE.from).getTime();
const COVERAGE_TO_MS = parseDate(HOLIDAY_COVERAGE.to).getTime();

function coverageWarnings(startMs, endMs) {
  if (startMs < COVERAGE_FROM_MS || endMs > COVERAGE_TO_MS) {
    return [
      "Public holiday data covers 2026-01-01 to 2027-12-31 only; dates outside that range are treated as weekends-only.",
    ];
  }
  return [];
}

/* ------------------------------------------------------------------ *
 * Core domain logic (also exercised directly by the local tests)
 * ------------------------------------------------------------------ */

export function getHolidays(year) {
  const years = year == null ? HOLIDAY_COVERAGE.years.slice() : [year];
  const holidays = HOLIDAYS.filter((h) => years.includes(Number(h.date.slice(0, 4)))).map(
    (h) => HOLIDAY_MAP[h.date],
  );
  return {
    years,
    count: holidays.length,
    holidays,
    coverage: HOLIDAY_COVERAGE,
  };
}

export function countBusinessDays(startDt, endDt) {
  let total = 0;
  let weekendDays = 0;
  let weekdayHolidays = 0;
  const excluded = [];
  for (let t = startDt.getTime(); t <= endDt.getTime(); t += DAY_MS) {
    const dt = new Date(t);
    total += 1;
    if (isWeekend(dt)) {
      weekendDays += 1;
      continue;
    }
    const h = HOLIDAY_MAP[iso(dt)];
    if (h) {
      weekdayHolidays += 1;
      excluded.push(h);
    }
  }
  return {
    total_days: total,
    weekend_days: weekendDays,
    weekday_holidays: weekdayHolidays,
    business_days: total - weekendDays - weekdayHolidays,
    excluded_holidays: excluded,
  };
}

export function addBusinessDays(startDt, days) {
  if (days === 0) {
    return {
      result_dt: startDt,
      skipped: [],
    };
  }
  const step = days > 0 ? 1 : -1;
  const target = Math.abs(days);
  let cursor = startDt;
  let counted = 0;
  const skipped = [];
  while (counted < target) {
    cursor = shiftDays(cursor, step);
    const s = iso(cursor);
    const wd = weekdayName(cursor);
    if (isWeekend(cursor)) {
      skipped.push({ date: s, reason: "weekend", weekday: wd });
      continue;
    }
    const h = HOLIDAY_MAP[s];
    if (h) {
      skipped.push({ ...h, reason: "holiday" });
      continue;
    }
    counted += 1;
  }
  skipped.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { result_dt: cursor, skipped };
}

const EMPLOYEE_SIZE_OPTIONS = {
  under150: { rate: 0.0025, label: "150인 미만 (0.25%)" },
  priority150: { rate: 0.0045, label: "150인 이상 우선지원대상기업 (0.45%)" },
  large150: { rate: 0.0065, label: "150인~1,000인 미만 대규모 (0.65%)" },
  large1000: { rate: 0.0085, label: "1,000인 이상·국가·지자체 (0.85%)" },
};

const DEFAULT_INDUSTRY = "기타의 각종사업";

function floor10(n) {
  return Math.floor(n / 10 + 1e-9) * 10;
}

function clamp(v, lo, hi) {
  return Math.min(Math.max(v, lo), hi);
}

export function calcInsurance2027(monthlySalary, opts = {}) {
  const P = RATES_2027.insurance.national_pension;
  const H = RATES_2027.insurance.health_insurance;
  const L = RATES_2027.insurance.long_term_care;
  const E = RATES_2027.insurance.employment_insurance;
  const I = RATES_2027.insurance.industrial_accident;

  const sizeKey = opts.employees || "under150";
  const size = EMPLOYEE_SIZE_OPTIONS[sizeKey];

  let industryIdx = INDUSTRIES_2026.findIndex((i) => i.name === DEFAULT_INDUSTRY);
  if (opts.industry != null && opts.industry !== "") {
    if (typeof opts.industry === "number") {
      industryIdx = opts.industry;
    } else {
      const byName = INDUSTRIES_2026.findIndex((i) => i.name === String(opts.industry).trim());
      if (byName >= 0) industryIdx = byName;
      else if (/^\d+$/.test(String(opts.industry).trim())) industryIdx = Number(String(opts.industry).trim());
    }
  }
  const industry = INDUSTRIES_2026[industryIdx];

  // 국민연금: 기준소득월액 = 월 소득의 천원 미만 절사 후 하한/상한 적용
  const pensionBaseRaw = Math.floor(monthlySalary / 1000) * 1000;
  const pensionBase = clamp(pensionBaseRaw, P.monthly_income_floor_krw, P.monthly_income_cap_krw);
  const pensionClamped = pensionBaseRaw < P.monthly_income_floor_krw ? "min" : pensionBaseRaw > P.monthly_income_cap_krw ? "max" : null;
  const employeePension = floor10(pensionBase * P.employee_rate);
  const employerPension = floor10(pensionBase * P.employer_rate);

  // 건강보험: 보수월액 × 3.595%, 월 보험료(본인) 하한/상한 적용
  const healthRaw = floor10(monthlySalary * H.employee_rate);
  const empHealthFloor = H.employee_monthly_premium_floor_krw;
  const empHealthCap = H.employee_monthly_premium_cap_krw;
  let employeeHealth = healthRaw;
  let healthClamped = null;
  if (employeeHealth < empHealthFloor) {
    employeeHealth = empHealthFloor;
    healthClamped = "min";
  } else if (employeeHealth > empHealthCap) {
    employeeHealth = empHealthCap;
    healthClamped = "max";
  }
  const employerHealth = employeeHealth;

  // 장기요양: 건강보험료 × (0.9994% ÷ 7.19%)
  const ltcRatio = L.rate_of_income / H.total_rate;
  const employeeLtc = floor10(employeeHealth * ltcRatio);
  const employerLtc = employeeLtc;

  // 고용보험(실업급여): 현행 법정 1.8% (근로자 0.9% / 사업주 0.9%)
  const employeeEmployment = floor10(monthlySalary * E.unemployment_employee_rate);
  const employerEmployment = floor10(monthlySalary * E.unemployment_employer_rate);

  // 사업주만: 고용안정·직업능력개발 + 산재(업종별 + 출퇴근재해 0.06%)
  const employerStability = floor10(monthlySalary * size.rate);
  const industryTotalRate = industry.base_rate + I.commute_accident_rate;
  const employerIndustrial = floor10(monthlySalary * industryTotalRate);

  const employeeTotal = employeePension + employeeHealth + employeeLtc + employeeEmployment;
  const employerTotal =
    employerPension + employerHealth + employerLtc + employerEmployment + employerStability + employerIndustrial;

  return {
    year: 2027,
    monthly_salary_krw: monthlySalary,
    assumptions: {
      employee_size: sizeKey,
      employee_size_label: size.label,
      stability_training_rate: size.rate,
      industry: industry.name,
      industry_index: industryIdx,
      industry_base_rate: industry.base_rate,
      commute_accident_rate: I.commute_accident_rate,
      industry_total_rate: Number(industryTotalRate.toFixed(4)),
      long_term_care_rate_on_health_premium: Number(ltcRatio.toFixed(6)),
      rounding: "10원 미만 절사 (floor to 10 KRW)",
    },
    employee: {
      national_pension: employeePension,
      health_insurance: employeeHealth,
      long_term_care: employeeLtc,
      employment_insurance: employeeEmployment,
      total: employeeTotal,
    },
    employer: {
      national_pension: employerPension,
      health_insurance: employerHealth,
      long_term_care: employerLtc,
      employment_insurance: employerEmployment,
      stability_training: employerStability,
      industrial_accident: employerIndustrial,
      total: employerTotal,
    },
    totals: {
      employee_total: employeeTotal,
      employer_total: employerTotal,
      combined_total: employeeTotal + employerTotal,
      monthly_net_pay_krw: monthlySalary - employeeTotal,
      monthly_labor_cost_krw: monthlySalary + employerTotal,
    },
    bases: {
      national_pension_income_base_krw: pensionBase,
      national_pension_clamped: pensionClamped,
      health_raw_employee_premium_krw: healthRaw,
      health_clamped: healthClamped,
      employee_health_premium_floor_krw: empHealthFloor,
      employee_health_premium_cap_krw: empHealthCap,
      national_pension_income_floor_krw: P.monthly_income_floor_krw,
      national_pension_income_cap_krw: P.monthly_income_cap_krw,
    },
    notes: [
      "국민연금 10%(근로자·사업주 각 5%)는 확정(법률 제20903호 부칙 제4조)이며, 기준소득월액 하한 41만원·상한 659만원은 2026-07-01~2027-06-30 기준입니다(2027-07 이후 미고시).",
      "건강보험 7.19%는 동결(제15차 건정심 2026-09-08)이며, 월 보험료 상·하한은 2026년 기준입니다.",
      "장기요양 0.9994%(건강보험료의 13.90%)는 2026-12-22 국무회의 의결 완료·관보 공포 번호 미확인 상태입니다.",
      "고용보험 실업급여는 현행 법정 1.8%(각 0.9%)로 계산했습니다. 2.0% 인상안은 입법예고 단계로 미확정입니다.",
      "산재보험은 2027년 요율 미고시로 2026년 고시 업종별 요율 + 출퇴근재해 0.06%를 사업주 부담으로 적용했습니다.",
      "보수 외 소득, 비과세, 지역가입자·감면·경감은 반영하지 않았습니다.",
    ],
    meta: makeMeta(SOURCES.insurance_2027),
  };
}

/* ------------------------------------------------------------------ *
 * Response / metadata helpers
 * ------------------------------------------------------------------ */

function baseHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-expose-headers": "X-StandardKit-Tier, X-StandardKit-Version",
    "x-standardkit-tier": TIER,
    "x-standardkit-version": VERSION,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  };
}

const CORS_PREFLIGHT_HEADERS = {
  ...baseHeaders(),
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "Content-Type, Accept, MCP-Protocol-Version, Authorization",
  "access-control-max-age": "86400",
};

function makeMeta(source, extra = {}) {
  const m = {
    service: SERVICE,
    version: VERSION,
    tier: TIER,
    updated: UPDATED,
  };
  if (source) m.source = source;
  m.disclaimer = DISCLAIMER;
  return { ...m, ...extra };
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  const headers = {
    ...baseHeaders(),
    "content-type": "application/json; charset=utf-8",
    "cache-control": status === 200 ? "public, max-age=3600" : "no-store",
    ...extraHeaders,
  };
  return new Response(JSON.stringify(payload), { status, headers });
}

function htmlResponse(html, status = 200) {
  return new Response(html, {
    status,
    headers: {
      ...baseHeaders(),
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}

function errorResponse(status, code, message, extra = {}) {
  return jsonResponse(
    {
      error: { code, message, ...extra },
      meta: makeMeta(),
    },
    status,
    { "cache-control": "no-store" },
  );
}

/* ------------------------------------------------------------------ *
 * REST handlers
 * ------------------------------------------------------------------ */

function handleHolidays(url) {
  const yearRaw = url.searchParams.get("year");
  let year = null;
  if (yearRaw !== null && yearRaw.trim() !== "") {
    if (!/^\d{4}$/.test(yearRaw.trim()) || !HOLIDAY_COVERAGE.years.includes(Number(yearRaw.trim()))) {
      return errorResponse(400, "INVALID_YEAR", "year must be 2026 or 2027 (holiday data covers 2026–2027).", {
        allowed_years: HOLIDAY_COVERAGE.years,
      });
    }
    year = Number(yearRaw.trim());
  }
  const payload = getHolidays(year);
  return jsonResponse({ ...payload, meta: makeMeta(SOURCES.holidays) });
}

function handleBusinessDays(url) {
  const startRaw = url.searchParams.get("start");
  const endRaw = url.searchParams.get("end");
  const startDt = parseDate(startRaw);
  const endDt = parseDate(endRaw);
  if (!startRaw) return errorResponse(400, "MISSING_PARAM", "Query parameter 'start' is required (YYYY-MM-DD).");
  if (!endRaw) return errorResponse(400, "MISSING_PARAM", "Query parameter 'end' is required (YYYY-MM-DD).");
  if (!startDt) return errorResponse(400, "INVALID_DATE", "start must be a valid date in YYYY-MM-DD format.", { start: startRaw });
  if (!endDt) return errorResponse(400, "INVALID_DATE", "end must be a valid date in YYYY-MM-DD format.", { end: endRaw });
  if (startDt.getTime() > endDt.getTime()) {
    return errorResponse(400, "INVALID_RANGE", "start must be on or before end.", { start: iso(startDt), end: iso(endDt) });
  }
  const rangeDays = Math.round((endDt.getTime() - startDt.getTime()) / DAY_MS) + 1;
  if (rangeDays > MAX_RANGE_DAYS) {
    return errorResponse(400, "RANGE_TOO_LARGE", `Date range is too large (${rangeDays} days); maximum is ${MAX_RANGE_DAYS} days.`, {
      max_days: MAX_RANGE_DAYS,
    });
  }
  const calc = countBusinessDays(startDt, endDt);
  return jsonResponse({
    start: iso(startDt),
    end: iso(endDt),
    ...calc,
    warnings: coverageWarnings(startDt.getTime(), endDt.getTime()),
    meta: makeMeta(SOURCES.holidays),
  });
}

function handleBusinessDaysAdd(url) {
  const startRaw = url.searchParams.get("start");
  const daysRaw = url.searchParams.get("days");
  const startDt = parseDate(startRaw);
  if (!startRaw) return errorResponse(400, "MISSING_PARAM", "Query parameter 'start' is required (YYYY-MM-DD).");
  if (daysRaw === null || daysRaw.trim() === "") {
    return errorResponse(400, "MISSING_PARAM", "Query parameter 'days' is required (integer, e.g. 3 or -2).");
  }
  if (!startDt) return errorResponse(400, "INVALID_DATE", "start must be a valid date in YYYY-MM-DD format.", { start: startRaw });
  if (!/^-?\d+$/.test(daysRaw.trim())) {
    return errorResponse(400, "INVALID_DAYS", "days must be an integer (positive, negative or 0).", { days: daysRaw });
  }
  const days = Number(daysRaw.trim());
  if (!Number.isSafeInteger(days) || Math.abs(days) > MAX_ADD_DAYS) {
    return errorResponse(400, "INVALID_DAYS", `days must be between -${MAX_ADD_DAYS} and ${MAX_ADD_DAYS}.`, { days: daysRaw });
  }

  const startIso = iso(startDt);
  const startHoliday = HOLIDAY_MAP[startIso];
  const startIsBusinessDay = !isWeekend(startDt) && !startHoliday;
  const { result_dt: resultDt, skipped } = addBusinessDays(startDt, days);
  const warnings = coverageWarnings(
    Math.min(startDt.getTime(), resultDt.getTime()),
    Math.max(startDt.getTime(), resultDt.getTime()),
  );

  return jsonResponse({
    start: startIso,
    start_weekday: weekdayName(startDt),
    start_is_business_day: startIsBusinessDay,
    days,
    result: iso(resultDt),
    result_weekday: weekdayName(resultDt),
    skipped_count: skipped.length,
    skipped,
    warnings,
    meta: makeMeta(SOURCES.holidays),
  });
}

function ratesPayload() {
  const I = RATES_2027.insurance.industrial_accident;
  return {
    year: RATES_2027.year,
    effective_date: "2027-01-01",
    minimum_wage: RATES_2027.minimum_wage,
    insurance: {
      national_pension: RATES_2027.insurance.national_pension,
      health_insurance: RATES_2027.insurance.health_insurance,
      long_term_care: RATES_2027.insurance.long_term_care,
      employment_insurance: RATES_2027.insurance.employment_insurance,
      industrial_accident: {
        ...I,
        industries: INDUSTRIES_2026.map((i) => ({
          name: i.name,
          base_rate: i.base_rate,
          total_rate: Number((i.base_rate + I.commute_accident_rate).toFixed(4)),
        })),
      },
    },
    freelancer_withholding: RATES_2027.freelancer_withholding,
    transit_tax_deduction: RATES_2027.transit_tax_deduction,
    meta: makeMeta(SOURCES.rates_2027),
  };
}

function handleRates2027() {
  return jsonResponse(ratesPayload());
}

function handleInsurance2027(url) {
  const salaryRaw = url.searchParams.get("monthlySalary");
  if (salaryRaw === null || salaryRaw.trim() === "") {
    return errorResponse(
      400,
      "MISSING_PARAM",
      "Query parameter 'monthlySalary' is required (monthly gross salary in KRW, e.g. 3000000).",
    );
  }
  const cleaned = salaryRaw.trim().replace(/,/g, "");
  if (!/^\d+$/.test(cleaned)) {
    return errorResponse(400, "INVALID_SALARY", "monthlySalary must be a positive integer in KRW (no currency symbols).", {
      monthlySalary: salaryRaw,
    });
  }
  const salary = Number(cleaned);
  if (!Number.isSafeInteger(salary) || salary < 1 || salary > MAX_SALARY) {
    return errorResponse(400, "INVALID_SALARY", `monthlySalary must be between 1 and ${MAX_SALARY} KRW.`, {
      monthlySalary: salaryRaw,
      max: MAX_SALARY,
    });
  }

  const employees = url.searchParams.get("employees");
  if (employees != null && employees !== "" && !Object.prototype.hasOwnProperty.call(EMPLOYEE_SIZE_OPTIONS, employees)) {
    return errorResponse(400, "INVALID_EMPLOYEES", "employees must be one of: under150, priority150, large150, large1000.", {
      allowed: Object.keys(EMPLOYEE_SIZE_OPTIONS),
    });
  }

  const industryRaw = url.searchParams.get("industry");
  let industry;
  if (industryRaw != null && industryRaw !== "") {
    const trimmed = industryRaw.trim();
    const byName = INDUSTRIES_2026.findIndex((i) => i.name === trimmed);
    if (byName >= 0) {
      industry = byName;
    } else if (/^\d+$/.test(trimmed) && Number(trimmed) < INDUSTRIES_2026.length) {
      industry = Number(trimmed);
    } else {
      return errorResponse(
        400,
        "INVALID_INDUSTRY",
        "industry must be an industry name listed in GET /v1/rates/2027 (insurance.industrial_accident.industries) or its 0-based index.",
        { industry: industryRaw, default_industry: DEFAULT_INDUSTRY },
      );
    }
  }

  const result = calcInsurance2027(salary, { employees: employees || undefined, industry });
  return jsonResponse(result);
}

/* ------------------------------------------------------------------ *
 * Landing page + OpenAPI
 * ------------------------------------------------------------------ */

function landingJson(origin) {
  return {
    service: SERVICE,
    version: VERSION,
    tier: TIER,
    updated: UPDATED,
    description:
      "Free public API + MCP server for verified Korean facts: 2026–2027 public holidays and business days, 2027 minimum wage, 4대보험 rates, freelancer withholding and transit tax deduction changes.",
    homepage: HOMEPAGE,
    endpoints: [
      { method: "GET", path: "/health", description: "Liveness check" },
      { method: "GET", path: "/openapi.json", description: "OpenAPI 3.1 specification" },
      { method: "GET", path: "/v1/holidays", description: "Korean holidays for 2026 and/or 2027 (?year=2026)" },
      { method: "GET", path: "/v1/business-days", description: "Count business days (?start=YYYY-MM-DD&end=YYYY-MM-DD)" },
      { method: "GET", path: "/v1/business-days/add", description: "Add business days (?start=YYYY-MM-DD&days=N)" },
      { method: "GET", path: "/v1/rates/2027", description: "Verified 2027 rates and changes" },
      { method: "GET", path: "/v1/rates/2027/insurance", description: "4대보험 calculation (?monthlySalary=3000000)" },
      { method: "POST", path: "/mcp", description: "MCP Streamable HTTP endpoint (JSON-RPC 2.0)" },
      { method: "GET", path: "/mcp", description: "MCP server metadata and instructions" },
    ],
    mcp: {
      endpoint: origin + "/mcp",
      transport: "streamable-http",
      protocolVersions: MCP_PROTOCOLS,
      tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
    },
    data: {
      holiday_coverage: HOLIDAY_COVERAGE,
      sources: SOURCES,
    },
    disclaimer: DISCLAIMER,
    meta: makeMeta(),
  };
}

function landingHtml(origin) {
  const rows = [
    ["GET", "/health", "Liveness check", ""],
    ["GET", "/openapi.json", "OpenAPI 3.1 spec", ""],
    ["GET", "/v1/holidays", "2026–2027 공휴일·대체공휴일·선거일", "?year=2027"],
    ["GET", "/v1/business-days", "기간 내 영업일 수 계산", "?start=2026-12-24&amp;end=2027-01-05"],
    ["GET", "/v1/business-days/add", "영업일 더하기/빼기", "?start=2026-12-24&amp;days=3"],
    ["GET", "/v1/rates/2027", "2027 최저임금·4대보험 요율·원천징수·대중교통 공제", ""],
    ["GET", "/v1/rates/2027/insurance", "4대보험 근로자·사업주 부담 계산", "?monthlySalary=3000000"],
    ["POST", "/mcp", "MCP Streamable HTTP (JSON-RPC 2.0)", ""],
    ["GET", "/mcp", "MCP 서버 메타데이터", ""],
  ];
  const trs = rows
    .map(
      ([m, p, d, q]) =>
        `<tr><td><code>${m}</code></td><td><code>${p}${q}</code></td><td>${d}</td></tr>`,
    )
    .join("\n");
  const tools = MCP_TOOLS.map((t) => `<li><code>${t.name}</code> — ${escapeHtml(t.description)}</li>`).join("\n");
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>StandardKit KR Fact API · MCP</title>
<meta name="description" content="무료 한국형 팩트 API + MCP: 2026–2027 공휴일·영업일, 2027 최저임금·4대보험 요율. Free v1, no auth.">
<style>
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Pretendard","Noto Sans KR",sans-serif;line-height:1.6;background:#f7f7f5;color:#1c1c1a}
main{max-width:880px;margin:0 auto;padding:28px 18px 48px}
h1{font-size:1.6rem;margin:0 0 6px;letter-spacing:-.02em}
.lead{margin:0 0 18px;color:#4a4a46}
.badges{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 22px;padding:0;list-style:none}
.badges li{font-size:.8rem;background:#e9efe9;color:#214d2a;border-radius:999px;padding:3px 10px}
section{background:#fff;border:1px solid #e4e4df;border-radius:12px;padding:16px 18px;margin:0 0 16px}
h2{font-size:1.05rem;margin:0 0 10px}
table{width:100%;border-collapse:collapse;font-size:.86rem}
th,td{text-align:left;padding:7px 6px;border-bottom:1px solid #eeeeea;vertical-align:top;word-break:break-word}
th{font-weight:600;color:#66665f}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.85em;background:#f2f2ee;padding:1px 5px;border-radius:4px}
pre{background:#161614;color:#eaeae4;padding:12px 14px;border-radius:8px;overflow:auto;font-size:.8rem;line-height:1.5;margin:8px 0 0}
ul{margin:6px 0 0;padding-left:20px}
a{color:#1f5fbf}
.foot{font-size:.8rem;color:#66665f}
</style>
</head>
<body>
<main>
<h1>StandardKit KR Fact API <span style="font-weight:400;color:#66665f">+ MCP</span></h1>
<p class="lead">한국 생활·급여·세무 팩트를 <strong>무료·인증 없이</strong> JSON API와 MCP(Streamable HTTP)로 제공합니다. Free v1 · Cloudflare Workers · 데이터 갱신 ${UPDATED}</p>
<ul class="badges">
  <li>tier: ${TIER}</li>
  <li>version: ${VERSION}</li>
  <li>auth: none</li>
  <li>CORS: *</li>
  <li>updated: ${UPDATED}</li>
</ul>

<section>
<h2>REST endpoints</h2>
<table>
<thead><tr><th>Method</th><th>Path</th><th>설명</th></tr></thead>
<tbody>
${trs}
</tbody>
</table>
<pre>curl "${origin}/v1/holidays?year=2027"
curl "${origin}/v1/business-days?start=2026-12-24&amp;end=2027-01-05"
curl "${origin}/v1/business-days/add?start=2026-12-24&amp;days=3"
curl "${origin}/v1/rates/2027"
curl "${origin}/v1/rates/2027/insurance?monthlySalary=3000000"</pre>
</section>

<section>
<h2>MCP server</h2>
<p><code>POST ${origin}/mcp</code> — Streamable HTTP, JSON-RPC 2.0 (protocol ${MCP_DEFAULT_PROTOCOL}; also accepts ${MCP_PROTOCOLS.filter((p) => p !== MCP_DEFAULT_PROTOCOL).join(", ")}). 인증 없음.</p>
<ul>
${tools}
</ul>
<pre>curl -X POST "${origin}/mcp" -H "content-type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'</pre>
</section>

<section>
<h2>Data &amp; sources</h2>
<ul>
<li><strong>공휴일</strong> (${HOLIDAY_COVERAGE.from} ~ ${HOLIDAY_COVERAGE.to}, ${HOLIDAYS.length}건): ${escapeHtml(SOURCES.holidays)}</li>
<li><strong>2027 요율</strong>: ${escapeHtml(SOURCES.rates_2027)}</li>
<li><strong>4대보험 계산</strong>: ${escapeHtml(SOURCES.insurance_2027)}</li>
</ul>
<p class="foot">${DISCLAIMER.map(escapeHtml).join("<br>")}</p>
</section>

<p class="foot">생활 도구 22종 전체 보기 → <a href="${HOMEPAGE}">${HOMEPAGE}</a> · OpenAPI: <a href="/openapi.json">/openapi.json</a></p>
</main>
</body>
</html>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function openapiSpec(origin) {
  const errResp = {
    description: "Invalid request",
    content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
  };
  const jsonContent = (schema) => ({ "application/json": { schema } });
  const metaRef = { $ref: "#/components/schemas/Meta" };
  return {
    openapi: "3.1.0",
    info: {
      title: "StandardKit KR Fact API",
      version: VERSION,
      summary: "Free, auth-free Korean facts API + MCP server (2026–2027 holidays & business days, 2027 rates).",
      description:
        "Static, verified Korean public data exposed as a REST JSON API and an MCP (Streamable HTTP JSON-RPC 2.0) server on Cloudflare Workers Free tier. " +
        "Free v1 requires no authentication. Responses carry X-StandardKit-Tier: free-v1 and a meta object with source and updated date. " +
        DISCLAIMER.join(" "),
      contact: { name: "StandardKit", url: HOMEPAGE },
    },
    servers: [{ url: origin, description: "Production (Cloudflare Workers)" }],
    "x-standardkit-tier": TIER,
    "x-data-updated": UPDATED,
    paths: {
      "/": {
        get: {
          operationId: "getLanding",
          summary: "Landing page (HTML, or JSON directory when Accept: application/json)",
          responses: {
            "200": {
              description: "HTML landing page or JSON endpoint directory",
              content: { "text/html": { schema: { type: "string" } }, "application/json": { schema: { type: "object" } } },
            },
          },
        },
      },
      "/health": {
        get: {
          operationId: "getHealth",
          summary: "Health check",
          responses: {
            "200": {
              description: "Service is healthy",
              content: jsonContent({
                type: "object",
                required: ["ok", "service", "version", "updated"],
                properties: {
                  ok: { type: "boolean", const: true },
                  service: { type: "string", const: SERVICE },
                  version: { type: "string", const: VERSION },
                  updated: { type: "string", const: UPDATED },
                },
              }),
            },
          },
        },
      },
      "/openapi.json": {
        get: {
          operationId: "getOpenApi",
          summary: "This OpenAPI 3.1 document",
          responses: { "200": { description: "OpenAPI document", content: jsonContent({ type: "object" }) } },
        },
      },
      "/v1/holidays": {
        get: {
          operationId: "getHolidays",
          summary: "Korean public holidays, substitute holidays and election days (2026–2027)",
          parameters: [
            {
              name: "year",
              in: "query",
              required: false,
              description: "Return only this year. Omit for both 2026 and 2027.",
              schema: { type: "integer", enum: [2026, 2027] },
            },
          ],
          responses: {
            "200": { description: "Holiday list", content: jsonContent({ $ref: "#/components/schemas/HolidaysResponse" }) },
            "400": errResp,
          },
        },
      },
      "/v1/business-days": {
        get: {
          operationId: "countBusinessDays",
          summary: "Count calendar days, weekends, weekday holidays and business days in a range",
          parameters: [
            { name: "start", in: "query", required: true, description: "Start date (inclusive)", schema: { type: "string", format: "date" } },
            { name: "end", in: "query", required: true, description: "End date (inclusive)", schema: { type: "string", format: "date" } },
          ],
          responses: {
            "200": { description: "Business day count", content: jsonContent({ $ref: "#/components/schemas/BusinessDaysResponse" }) },
            "400": errResp,
          },
        },
      },
      "/v1/business-days/add": {
        get: {
          operationId: "addBusinessDays",
          summary: "Add (or subtract) N business days from a start date",
          parameters: [
            { name: "start", in: "query", required: true, description: "Start date (day 0)", schema: { type: "string", format: "date" } },
            {
              name: "days",
              in: "query",
              required: true,
              description: "Business days to add; negative subtracts; 0 returns start.",
              schema: { type: "integer", minimum: -MAX_ADD_DAYS, maximum: MAX_ADD_DAYS },
            },
          ],
          responses: {
            "200": { description: "Resulting date and skipped dates", content: jsonContent({ $ref: "#/components/schemas/AddBusinessDaysResponse" }) },
            "400": errResp,
          },
        },
      },
      "/v1/rates/2027": {
        get: {
          operationId: "getRates2027",
          summary: "Verified 2027 minimum wage, 4대보험 rates, freelancer withholding and transit tax deduction changes",
          responses: {
            "200": { description: "2027 rates", content: jsonContent({ $ref: "#/components/schemas/RatesResponse" }) },
          },
        },
      },
      "/v1/rates/2027/insurance": {
        get: {
          operationId: "calcInsurance2027",
          summary: "Calculate 2027 employee and employer 4대보험 contributions",
          parameters: [
            {
              name: "monthlySalary",
              in: "query",
              required: true,
              description: "Monthly gross salary (보수월액) in KRW, 1–100,000,000",
              schema: { type: "integer", minimum: 1, maximum: MAX_SALARY },
              example: 3000000,
            },
            {
              name: "employees",
              in: "query",
              required: false,
              description: "Employer size for 고용안정·직업능력개발 rate (default under150 = 0.25%)",
              schema: { type: "string", enum: Object.keys(EMPLOYEE_SIZE_OPTIONS), default: "under150" },
            },
            {
              name: "industry",
              in: "query",
              required: false,
              description: "Industry name or 0-based index from /v1/rates/2027 insurance.industrial_accident.industries (default 기타의 각종사업)",
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": { description: "Contribution breakdown", content: jsonContent({ $ref: "#/components/schemas/InsuranceResponse" }) },
            "400": errResp,
          },
        },
      },
      "/mcp": {
        get: {
          operationId: "getMcpMetadata",
          summary: "MCP server metadata, tool list and instructions",
          responses: { "200": { description: "MCP metadata", content: jsonContent({ type: "object" }) } },
        },
        post: {
          operationId: "mcpJsonRpc",
          summary: "MCP Streamable HTTP endpoint (JSON-RPC 2.0): initialize, ping, tools/list, tools/call",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["jsonrpc", "method"],
                  properties: {
                    jsonrpc: { type: "string", const: "2.0" },
                    id: { oneOf: [{ type: "string" }, { type: "integer" }] },
                    method: { type: "string", enum: ["initialize", "notifications/initialized", "ping", "tools/list", "tools/call"] },
                    params: { type: "object" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "JSON-RPC response", content: jsonContent({ type: "object" }) },
            "202": { description: "Notification accepted (no body)" },
            "400": errResp,
          },
        },
      },
    },
    components: {
      schemas: {
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: { code: { type: "string" }, message: { type: "string" } },
              additionalProperties: true,
            },
            meta: metaRef,
          },
        },
        Meta: {
          type: "object",
          required: ["service", "version", "tier", "updated", "disclaimer"],
          properties: {
            service: { type: "string" },
            version: { type: "string" },
            tier: { type: "string", const: TIER },
            updated: { type: "string" },
            source: { type: "string" },
            disclaimer: { type: "array", items: { type: "string" } },
          },
          additionalProperties: true,
        },
        Holiday: {
          type: "object",
          required: ["date", "name", "name_en", "type", "weekday"],
          properties: {
            date: { type: "string", format: "date" },
            name: { type: "string" },
            name_en: { type: "string" },
            type: { type: "string", enum: ["public", "substitute", "election"] },
            weekday: { type: "string", enum: WEEKDAY_NAMES },
          },
        },
        HolidaysResponse: {
          type: "object",
          required: ["years", "count", "holidays", "coverage", "meta"],
          properties: {
            years: { type: "array", items: { type: "integer" } },
            count: { type: "integer" },
            holidays: { type: "array", items: { $ref: "#/components/schemas/Holiday" } },
            coverage: { type: "object", additionalProperties: true },
            meta: metaRef,
          },
        },
        BusinessDaysResponse: {
          type: "object",
          required: ["start", "end", "total_days", "weekend_days", "weekday_holidays", "business_days", "excluded_holidays", "meta"],
          properties: {
            start: { type: "string", format: "date" },
            end: { type: "string", format: "date" },
            total_days: { type: "integer" },
            weekend_days: { type: "integer" },
            weekday_holidays: { type: "integer" },
            business_days: { type: "integer" },
            excluded_holidays: { type: "array", items: { $ref: "#/components/schemas/Holiday" } },
            warnings: { type: "array", items: { type: "string" } },
            meta: metaRef,
          },
        },
        AddBusinessDaysResponse: {
          type: "object",
          required: ["start", "days", "result", "result_weekday", "skipped_count", "skipped", "meta"],
          properties: {
            start: { type: "string", format: "date" },
            start_weekday: { type: "string" },
            start_is_business_day: { type: "boolean" },
            days: { type: "integer" },
            result: { type: "string", format: "date" },
            result_weekday: { type: "string" },
            skipped_count: { type: "integer" },
            skipped: { type: "array", items: { type: "object", additionalProperties: true } },
            warnings: { type: "array", items: { type: "string" } },
            meta: metaRef,
          },
        },
        RatesResponse: {
          type: "object",
          required: ["year", "effective_date", "minimum_wage", "insurance", "freelancer_withholding", "transit_tax_deduction", "meta"],
          properties: {
            year: { type: "integer", const: 2027 },
            effective_date: { type: "string", format: "date" },
            minimum_wage: { type: "object", additionalProperties: true },
            insurance: { type: "object", additionalProperties: true },
            freelancer_withholding: { type: "object", additionalProperties: true },
            transit_tax_deduction: { type: "object", additionalProperties: true },
            meta: metaRef,
          },
        },
        InsuranceResponse: {
          type: "object",
          required: ["year", "monthly_salary_krw", "assumptions", "employee", "employer", "totals", "bases", "notes", "meta"],
          properties: {
            year: { type: "integer", const: 2027 },
            monthly_salary_krw: { type: "integer" },
            assumptions: { type: "object", additionalProperties: true },
            employee: {
              type: "object",
              required: ["national_pension", "health_insurance", "long_term_care", "employment_insurance", "total"],
              properties: {
                national_pension: { type: "integer" },
                health_insurance: { type: "integer" },
                long_term_care: { type: "integer" },
                employment_insurance: { type: "integer" },
                total: { type: "integer" },
              },
            },
            employer: {
              type: "object",
              required: ["national_pension", "health_insurance", "long_term_care", "employment_insurance", "stability_training", "industrial_accident", "total"],
              properties: {
                national_pension: { type: "integer" },
                health_insurance: { type: "integer" },
                long_term_care: { type: "integer" },
                employment_insurance: { type: "integer" },
                stability_training: { type: "integer" },
                industrial_accident: { type: "integer" },
                total: { type: "integer" },
              },
            },
            totals: { type: "object", additionalProperties: true },
            bases: { type: "object", additionalProperties: true },
            notes: { type: "array", items: { type: "string" } },
            meta: metaRef,
          },
        },
      },
    },
  };
}

/* ------------------------------------------------------------------ *
 * MCP (Streamable HTTP, JSON-RPC 2.0)
 * ------------------------------------------------------------------ */

const MCP_INSTRUCTIONS =
  "StandardKit KR Fact API — free, read-only Korean facts for AI assistants. " +
  "Tools: kr_get_holidays (2026–2027 Korean public holidays), kr_count_business_days (business days in a date range), " +
  "kr_add_business_days (add/subtract business days), kr_get_2027_rates (2027 minimum wage, 4대보험 rates, freelancer withholding, transit tax deduction), " +
  "kr_calc_2027_insurance (employee & employer 4대보험 contributions for a monthly salary). " +
  "Dates are YYYY-MM-DD. Holiday data covers 2026-01-01 to 2027-12-31. " +
  DISCLAIMER.join(" ");

const MCP_TOOLS = [
  {
    name: "kr_get_holidays",
    description:
      "Get Korean public holidays, substitute holidays and election days for 2026 and/or 2027 (46 entries total). Returns date, Korean/English name, type and weekday, plus source metadata.",
    inputSchema: {
      type: "object",
      properties: {
        year: { type: "integer", enum: [2026, 2027], description: "Year to return. Omit to get both 2026 and 2027." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "kr_count_business_days",
    description:
      "Count business days (weekdays excluding Korean public holidays, substitute holidays and election days) between start and end, inclusive. Also returns total days, weekend days, weekday holiday count and the excluded holiday list.",
    inputSchema: {
      type: "object",
      properties: {
        start: { type: "string", description: "Start date, YYYY-MM-DD (inclusive)." },
        end: { type: "string", description: "End date, YYYY-MM-DD (inclusive)." },
      },
      required: ["start", "end"],
      additionalProperties: false,
    },
  },
  {
    name: "kr_add_business_days",
    description:
      "Add N business days to a start date (day 0), or subtract with a negative N. Skips weekends, Korean public holidays and substitute holidays. Returns the resulting date and the skipped dates.",
    inputSchema: {
      type: "object",
      properties: {
        start: { type: "string", description: "Start date, YYYY-MM-DD (day 0)." },
        days: { type: "integer", minimum: -MAX_ADD_DAYS, maximum: MAX_ADD_DAYS, description: "Business days to add (negative subtracts, 0 returns start)." },
      },
      required: ["start", "days"],
      additionalProperties: false,
    },
  },
  {
    name: "kr_get_2027_rates",
    description:
      "Get verified 2027 Korean rates and changes with effective dates and sources: minimum wage (10,700 KRW/h, 2,236,300 KRW/month), national pension 10%, health insurance 7.19%, long-term care 0.9994%, employment insurance 1.8% (pending 2.0% proposal), 2026-notified industrial accident rates, freelancer withholding 2.2%, and the 2027 transit tax deduction change.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "kr_calc_2027_insurance",
    description:
      "Calculate 2027 employee and employer 4대보험 contributions (national pension, health insurance, long-term care, employment insurance; employer adds stability/training and industrial accident) from a monthly gross salary. Applies verified floors/caps and returns a full breakdown, net pay and notes.",
    inputSchema: {
      type: "object",
      properties: {
        monthlySalary: { type: "integer", minimum: 1, maximum: MAX_SALARY, description: "Monthly gross salary (보수월액) in KRW, e.g. 3000000." },
        employees: {
          type: "string",
          enum: Object.keys(EMPLOYEE_SIZE_OPTIONS),
          description: "Optional employer size for 고용안정·직업능력개발 rate (default under150 = 0.25%).",
        },
        industry: { type: "string", description: "Optional industry name (or 0-based index) for industrial accident rate; default 기타의 각종사업." },
      },
      required: ["monthlySalary"],
      additionalProperties: false,
    },
  },
];

class McpInvalidParams extends Error {
  constructor(message, data) {
    super(message);
    this.data = data;
  }
}

function parseSalaryArg(value) {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isInteger(value)) throw new McpInvalidParams("monthlySalary must be a positive integer in KRW.", { monthlySalary: value });
    return value;
  }
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/,/g, "");
    if (/^\d+$/.test(cleaned)) return Number(cleaned);
  }
  throw new McpInvalidParams("monthlySalary is required and must be a positive integer in KRW, e.g. 3000000.", { monthlySalary: value });
}

function runTool(name, args) {
  const a = args && typeof args === "object" ? args : {};
  switch (name) {
    case "kr_get_holidays": {
      if (a.year == null) {
        return { ...getHolidays(null), meta: makeMeta(SOURCES.holidays) };
      }
      const y = typeof a.year === "string" && /^\d{4}$/.test(a.year.trim()) ? Number(a.year.trim()) : a.year;
      if (!Number.isInteger(y) || !HOLIDAY_COVERAGE.years.includes(y)) {
        throw new McpInvalidParams("year must be 2026 or 2027 (holiday data covers 2026–2027).", { year: a.year, allowed: HOLIDAY_COVERAGE.years });
      }
      return { ...getHolidays(y), meta: makeMeta(SOURCES.holidays) };
    }
    case "kr_count_business_days": {
      if (a.start == null) throw new McpInvalidParams("Missing required argument 'start' (YYYY-MM-DD).", { missing: "start" });
      if (a.end == null) throw new McpInvalidParams("Missing required argument 'end' (YYYY-MM-DD).", { missing: "end" });
      const s = parseDate(a.start);
      const e = parseDate(a.end);
      if (!s) throw new McpInvalidParams("start must be a valid date in YYYY-MM-DD format.", { start: a.start });
      if (!e) throw new McpInvalidParams("end must be a valid date in YYYY-MM-DD format.", { end: a.end });
      if (s.getTime() > e.getTime()) throw new McpInvalidParams("start must be on or before end.", { start: iso(s), end: iso(e) });
      const rangeDays = Math.round((e.getTime() - s.getTime()) / DAY_MS) + 1;
      if (rangeDays > MAX_RANGE_DAYS) throw new McpInvalidParams(`Date range is too large (${rangeDays} days); maximum is ${MAX_RANGE_DAYS} days.`, { max_days: MAX_RANGE_DAYS });
      return {
        start: iso(s),
        end: iso(e),
        ...countBusinessDays(s, e),
        warnings: coverageWarnings(s.getTime(), e.getTime()),
        meta: makeMeta(SOURCES.holidays),
      };
    }
    case "kr_add_business_days": {
      if (a.start == null) throw new McpInvalidParams("Missing required argument 'start' (YYYY-MM-DD).", { missing: "start" });
      if (a.days == null) throw new McpInvalidParams("Missing required argument 'days' (integer).", { missing: "days" });
      const s = parseDate(a.start);
      if (!s) throw new McpInvalidParams("start must be a valid date in YYYY-MM-DD format.", { start: a.start });
      const days = typeof a.days === "string" && /^-?\d+$/.test(a.days.trim()) ? Number(a.days.trim()) : a.days;
      if (!Number.isInteger(days) || Math.abs(days) > MAX_ADD_DAYS) {
        throw new McpInvalidParams(`days must be an integer between -${MAX_ADD_DAYS} and ${MAX_ADD_DAYS}.`, { days: a.days });
      }
      const startIso = iso(s);
      const startIsBusinessDay = !isWeekend(s) && !HOLIDAY_MAP[startIso];
      const { result_dt: r, skipped } = addBusinessDays(s, days);
      return {
        start: startIso,
        start_weekday: weekdayName(s),
        start_is_business_day: Boolean(startIsBusinessDay),
        days,
        result: iso(r),
        result_weekday: weekdayName(r),
        skipped_count: skipped.length,
        skipped,
        warnings: coverageWarnings(Math.min(s.getTime(), r.getTime()), Math.max(s.getTime(), r.getTime())),
        meta: makeMeta(SOURCES.holidays),
      };
    }
    case "kr_get_2027_rates": {
      return ratesPayload();
    }
    case "kr_calc_2027_insurance": {
      if (a.monthlySalary == null) throw new McpInvalidParams("Missing required argument 'monthlySalary' (monthly gross salary in KRW).", { missing: "monthlySalary" });
      const salary = parseSalaryArg(a.monthlySalary);
      if (salary < 1 || salary > MAX_SALARY) throw new McpInvalidParams(`monthlySalary must be between 1 and ${MAX_SALARY} KRW.`, { monthlySalary: a.monthlySalary, max: MAX_SALARY });
      if (a.employees != null && !Object.prototype.hasOwnProperty.call(EMPLOYEE_SIZE_OPTIONS, a.employees)) {
        throw new McpInvalidParams("employees must be one of: under150, priority150, large150, large1000.", { allowed: Object.keys(EMPLOYEE_SIZE_OPTIONS) });
      }
      let industry;
      if (a.industry != null && a.industry !== "") {
        const trimmed = String(a.industry).trim();
        const byName = INDUSTRIES_2026.findIndex((i) => i.name === trimmed);
        if (byName >= 0) industry = byName;
        else if (/^\d+$/.test(trimmed) && Number(trimmed) < INDUSTRIES_2026.length) industry = Number(trimmed);
        else {
          throw new McpInvalidParams("industry must be an industry name from kr_get_2027_rates (insurance.industrial_accident.industries) or its 0-based index.", { industry: a.industry });
        }
      }
      return calcInsurance2027(salary, { employees: a.employees || undefined, industry });
    }
    default:
      throw new McpInvalidParams("Unknown tool: " + name, { tool: name });
  }
}

function rpcResult(id, result) {
  return jsonResponse({ jsonrpc: "2.0", id, result }, 200, { "cache-control": "no-store" });
}

function rpcError(id, code, message, data, status = 200) {
  const error = { code, message };
  if (data !== undefined) error.data = data;
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, error }, status, { "cache-control": "no-store" });
}

async function handleMcpPost(request, trace) {
  let body;
  try {
    body = await request.json();
  } catch {
    trace.kind = "mcp";
    trace.name = "mcp:parse_error";
    return rpcError(null, -32700, "Parse error: request body must be valid JSON.", undefined, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    trace.kind = "mcp";
    trace.name = "mcp:invalid_request";
    return rpcError(null, -32600, "Invalid Request: expected a single JSON-RPC 2.0 object.", undefined, 400);
  }
  const { jsonrpc, method, params } = body;
  const hasId = Object.prototype.hasOwnProperty.call(body, "id");
  const id = hasId ? body.id : null;
  if (jsonrpc !== "2.0" || typeof method !== "string") {
    trace.kind = "mcp";
    trace.name = "mcp:invalid_request";
    return rpcError(id, -32600, "Invalid Request: jsonrpc must be '2.0' and method must be a string.", undefined, 400);
  }

  // Notifications (no id): accept with 202 and empty body.
  if (!hasId || method.startsWith("notifications/")) {
    trace.kind = "mcp";
    trace.name = "mcp:" + method;
    return new Response(null, {
      status: 202,
      headers: { ...baseHeaders(), "cache-control": "no-store" },
    });
  }

  if (method === "initialize") {
    trace.kind = "mcp";
    trace.name = "mcp:initialize";
    const requested = params && typeof params.protocolVersion === "string" ? params.protocolVersion : null;
    const protocolVersion = requested && MCP_PROTOCOLS.includes(requested) ? requested : MCP_DEFAULT_PROTOCOL;
    return rpcResult(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: SERVICE, title: "StandardKit KR Fact API", version: VERSION },
      instructions: MCP_INSTRUCTIONS,
    });
  }

  if (method === "ping") {
    trace.kind = "mcp";
    trace.name = "mcp:ping";
    return rpcResult(id, {});
  }

  if (method === "tools/list") {
    trace.kind = "mcp";
    trace.name = "mcp:tools/list";
    return rpcResult(id, { tools: MCP_TOOLS });
  }

  if (method === "tools/call") {
    const toolName = params && typeof params.name === "string" ? params.name : null;
    if (!toolName) {
      trace.kind = "mcp";
      trace.name = "mcp:tools/call:missing_name";
      return rpcError(id, -32602, "Invalid params: 'name' is required for tools/call.", { param: "name" });
    }
    const tool = MCP_TOOLS.find((t) => t.name === toolName);
    trace.kind = tool ? "mcp_tool" : "mcp";
    trace.name = tool ? toolName : "mcp:tools/call:unknown_tool";
    if (!tool) {
      return rpcError(id, -32602, `Unknown tool: ${toolName}. Available tools: ${MCP_TOOLS.map((t) => t.name).join(", ")}.`, { tool: toolName });
    }
    const args = params.arguments;
    if (args != null && (typeof args !== "object" || Array.isArray(args))) {
      return rpcError(id, -32602, "Invalid params: 'arguments' must be an object.", { tool: toolName });
    }
    try {
      const payload = runTool(toolName, args || {});
      return rpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        isError: false,
      });
    } catch (err) {
      if (err instanceof McpInvalidParams) {
        return rpcError(id, -32602, err.message, { tool: toolName, ...(err.data || {}) });
      }
      throw err;
    }
  }

  trace.kind = "mcp";
  trace.name = "mcp:" + method;
  return rpcError(id, -32601, `Method not found: ${method}. Supported methods: initialize, notifications/initialized, ping, tools/list, tools/call.`, { method });
}

function mcpMetadata(origin) {
  return {
    service: SERVICE,
    version: VERSION,
    updated: UPDATED,
    tier: TIER,
    transport: "streamable-http",
    protocolVersion: MCP_DEFAULT_PROTOCOL,
    protocolVersions: MCP_PROTOCOLS,
    endpoint: origin + "/mcp",
    methods: ["initialize", "notifications/initialized", "ping", "tools/list", "tools/call"],
    tools: MCP_TOOLS,
    instructions: MCP_INSTRUCTIONS,
    initialize_example: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: MCP_DEFAULT_PROTOCOL,
        capabilities: {},
        clientInfo: { name: "curl", version: "0" },
      },
    },
    call_example: {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "kr_count_business_days", arguments: { start: "2026-12-24", end: "2027-01-05" } },
    },
    meta: makeMeta(),
  };
}

/* ------------------------------------------------------------------ *
 * Router + per-request structured log (usage measurement)
 * ------------------------------------------------------------------ */

function methodNotAllowed(allow) {
  return errorResponse(405, "METHOD_NOT_ALLOWED", `Method not allowed. Allowed: ${allow}.`, { allowed: allow });
}

async function route(request, url, path, trace) {
  const origin = url.origin;
  const method = request.method;
  trace.kind = "rest";
  trace.name = method + " " + path;

  if (path === "/") {
    if (method !== "GET" && method !== "HEAD") return methodNotAllowed("GET");
    trace.name = "GET /";
    const accept = request.headers.get("accept") || "";
    if (accept.includes("application/json") && !accept.includes("text/html")) {
      return jsonResponse(landingJson(origin));
    }
    return htmlResponse(landingHtml(origin));
  }

  if (path === "/health") {
    if (method !== "GET") return methodNotAllowed("GET");
    trace.name = "GET /health";
    return jsonResponse({ ok: true, service: SERVICE, version: VERSION, updated: UPDATED }, 200, {
      "cache-control": "no-store",
    });
  }

  if (path === "/openapi.json") {
    if (method !== "GET") return methodNotAllowed("GET");
    trace.name = "GET /openapi.json";
    return jsonResponse(openapiSpec(origin));
  }

  if (path === "/v1/holidays") {
    if (method !== "GET") return methodNotAllowed("GET");
    return handleHolidays(url);
  }

  if (path === "/v1/business-days") {
    if (method !== "GET") return methodNotAllowed("GET");
    return handleBusinessDays(url);
  }

  if (path === "/v1/business-days/add") {
    if (method !== "GET") return methodNotAllowed("GET");
    return handleBusinessDaysAdd(url);
  }

  if (path === "/v1/rates/2027") {
    if (method !== "GET") return methodNotAllowed("GET");
    return handleRates2027();
  }

  if (path === "/v1/rates/2027/insurance") {
    if (method !== "GET") return methodNotAllowed("GET");
    return handleInsurance2027(url);
  }

  if (path === "/mcp") {
    if (method === "POST") return handleMcpPost(request, trace);
    if (method === "GET") {
      trace.kind = "mcp";
      trace.name = "mcp:metadata";
      return jsonResponse(mcpMetadata(origin), 200, { "cache-control": "no-store" });
    }
    return methodNotAllowed("GET, POST");
  }

  return errorResponse(404, "NOT_FOUND", `No route for ${method} ${path}. See GET / for the endpoint list.`);
}

function normalizePath(pathname) {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.replace(/\/+$/, "");
  return pathname;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = normalizePath(url.pathname);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_PREFLIGHT_HEADERS });
    }

    const t0 = Date.now();
    const trace = { kind: "rest", name: request.method + " " + path };
    let response;
    try {
      response = await route(request, url, path, trace);
    } catch (err) {
      trace.kind = "error";
      trace.name = request.method + " " + path;
      response = errorResponse(500, "INTERNAL_ERROR", "Unexpected server error.");
    }

    // Structured, anonymized usage log (no IP, no query values, no user agent).
    // Read later in Cloudflare dashboard > Workers > standardkit-kr-api > Logs, or with `wrangler tail`.
    try {
      const cf = request.cf || {};
      console.log(
        JSON.stringify({
          event: "api_hit",
          kind: trace.kind,
          name: trace.name,
          status: response.status,
          ms: Date.now() - t0,
          country: cf.country || null,
          colo: cf.colo || null,
          ts: new Date().toISOString(),
        }),
      );
    } catch {
      /* logging must never break a response */
    }
    return response;
  },
};
