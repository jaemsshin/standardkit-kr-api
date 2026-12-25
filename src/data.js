// StandardKit KR Fact API — verified static data (updated 2026-12-25).
// Sources are recorded per dataset; do not edit values without re-verifying the official source.

export const SERVICE = "standardkit-kr-api";
export const VERSION = "1.0.0";
export const UPDATED = "2026-12-25";
export const TIER = "free-v1";

export const HOLIDAY_COVERAGE = { from: "2026-01-01", to: "2027-12-31", years: [2026, 2027] };

export const DISCLAIMER = [
  "임시공휴일과 재·보궐선거일은 포함하지 않았습니다.",
  "시행령 공포 전 항목은 status 필드(예: pending_*)로 구분했으니 계산 전에 확인하세요.",
  "소득 상·하한, 비과세, 감면·경감 등 개인별 조건은 반영하지 않았습니다.",
  "참고용 정보이며 법률·세무·노무 자문이 아닙니다.",
];

export const SOURCES = {
  holidays: "관공서의 공휴일에 관한 규정에 따른 2026–2027년 공휴일·대체공휴일 및 2026-06-03 전국동시지방선거일 (StandardKit 생활툴 age-dday 내장 검증 데이터, 2026-12-24 기준)",
  rates_2027: "고용노동부고시 제2026-60호(최저임금), 국민연금법 제88조·부칙, 건강보험정책심의위원회 2026-09-08 의결, 장기요양위원회 2026-10-30 의결, 보험료징수법 시행령 제12조, 고용노동부고시 제2025-91호(산재, 2026년 기준), 2027년 세법개정안(프리랜서 원천징수), 조세특례제한법 일부개정법률(법률 제22152호, 2026-12-22 공포, 2027-01-01 시행)",
  insurance_2027: "StandardKit 생활툴 insurance 계산기 2027년 예정 요율 로직(2026-12-18 확인)과 동일 기준",
};

// 2026–2027 Korean public holidays, substitute holidays and election day (46 entries).
export const HOLIDAYS = [
  {"date": "2026-01-01", "name": "1월 1일 (신정)", "name_en": "New Year's Day", "type": "public"},
  {"date": "2026-02-16", "name": "설날 연휴 (설 전날)", "name_en": "Seollal holiday (day before)", "type": "public"},
  {"date": "2026-02-17", "name": "설날", "name_en": "Seollal (Korean New Year)", "type": "public"},
  {"date": "2026-02-18", "name": "설날 연휴 (설 다음 날)", "name_en": "Seollal holiday (day after)", "type": "public"},
  {"date": "2026-03-01", "name": "3·1절", "name_en": "Independence Movement Day", "type": "public"},
  {"date": "2026-03-02", "name": "대체공휴일 (3·1절)", "name_en": "Substitute holiday for Independence Movement Day", "type": "substitute"},
  {"date": "2026-05-01", "name": "노동절", "name_en": "Labour Day", "type": "public"},
  {"date": "2026-05-05", "name": "어린이날", "name_en": "Children's Day", "type": "public"},
  {"date": "2026-05-24", "name": "부처님오신날", "name_en": "Buddha's Birthday", "type": "public"},
  {"date": "2026-05-25", "name": "대체공휴일 (부처님오신날)", "name_en": "Substitute holiday for Buddha's Birthday", "type": "substitute"},
  {"date": "2026-06-03", "name": "전국동시지방선거일", "name_en": "Local Election Day", "type": "election"},
  {"date": "2026-06-06", "name": "현충일", "name_en": "Memorial Day", "type": "public"},
  {"date": "2026-07-17", "name": "제헌절", "name_en": "Constitution Day", "type": "public"},
  {"date": "2026-08-15", "name": "광복절", "name_en": "Liberation Day", "type": "public"},
  {"date": "2026-08-17", "name": "대체공휴일 (광복절)", "name_en": "Substitute holiday for Liberation Day", "type": "substitute"},
  {"date": "2026-09-24", "name": "추석 연휴 (추석 전날)", "name_en": "Chuseok holiday (day before)", "type": "public"},
  {"date": "2026-09-25", "name": "추석", "name_en": "Chuseok (Korean Thanksgiving)", "type": "public"},
  {"date": "2026-09-26", "name": "추석 연휴 (추석 다음 날)", "name_en": "Chuseok holiday (day after)", "type": "public"},
  {"date": "2026-10-03", "name": "개천절", "name_en": "National Foundation Day", "type": "public"},
  {"date": "2026-10-05", "name": "대체공휴일 (개천절)", "name_en": "Substitute holiday for National Foundation Day", "type": "substitute"},
  {"date": "2026-10-09", "name": "한글날", "name_en": "Hangeul Day", "type": "public"},
  {"date": "2026-12-25", "name": "기독탄신일 (성탄절)", "name_en": "Christmas Day", "type": "public"},
  {"date": "2027-01-01", "name": "1월 1일 (신정)", "name_en": "New Year's Day", "type": "public"},
  {"date": "2027-02-06", "name": "설날 연휴 (설 전날)", "name_en": "Seollal holiday (day before)", "type": "public"},
  {"date": "2027-02-07", "name": "설날", "name_en": "Seollal (Korean New Year)", "type": "public"},
  {"date": "2027-02-08", "name": "설날 연휴 (설 다음 날)", "name_en": "Seollal holiday (day after)", "type": "public"},
  {"date": "2027-02-09", "name": "대체공휴일 (설날)", "name_en": "Substitute holiday for Seollal (Korean New Year)", "type": "substitute"},
  {"date": "2027-03-01", "name": "3·1절", "name_en": "Independence Movement Day", "type": "public"},
  {"date": "2027-05-01", "name": "노동절", "name_en": "Labour Day", "type": "public"},
  {"date": "2027-05-03", "name": "대체공휴일 (노동절)", "name_en": "Substitute holiday for Labour Day", "type": "substitute"},
  {"date": "2027-05-05", "name": "어린이날", "name_en": "Children's Day", "type": "public"},
  {"date": "2027-05-13", "name": "부처님오신날", "name_en": "Buddha's Birthday", "type": "public"},
  {"date": "2027-06-06", "name": "현충일", "name_en": "Memorial Day", "type": "public"},
  {"date": "2027-07-17", "name": "제헌절", "name_en": "Constitution Day", "type": "public"},
  {"date": "2027-07-19", "name": "대체공휴일 (제헌절)", "name_en": "Substitute holiday for Constitution Day", "type": "substitute"},
  {"date": "2027-08-15", "name": "광복절", "name_en": "Liberation Day", "type": "public"},
  {"date": "2027-08-16", "name": "대체공휴일 (광복절)", "name_en": "Substitute holiday for Liberation Day", "type": "substitute"},
  {"date": "2027-09-14", "name": "추석 연휴 (추석 전날)", "name_en": "Chuseok holiday (day before)", "type": "public"},
  {"date": "2027-09-15", "name": "추석", "name_en": "Chuseok (Korean Thanksgiving)", "type": "public"},
  {"date": "2027-09-16", "name": "추석 연휴 (추석 다음 날)", "name_en": "Chuseok holiday (day after)", "type": "public"},
  {"date": "2027-10-03", "name": "개천절", "name_en": "National Foundation Day", "type": "public"},
  {"date": "2027-10-04", "name": "대체공휴일 (개천절)", "name_en": "Substitute holiday for National Foundation Day", "type": "substitute"},
  {"date": "2027-10-09", "name": "한글날", "name_en": "Hangeul Day", "type": "public"},
  {"date": "2027-10-11", "name": "대체공휴일 (한글날)", "name_en": "Substitute holiday for Hangeul Day", "type": "substitute"},
  {"date": "2027-12-25", "name": "기독탄신일 (성탄절)", "name_en": "Christmas Day", "type": "public"},
  {"date": "2027-12-27", "name": "대체공휴일 (기독탄신일)", "name_en": "Substitute holiday for Christmas Day", "type": "substitute"},
];

// 2026 notified industry-level industrial accident insurance rates (base rate, employer-paid).
// Commute accident 0.06% (0.0006) is added by the calculator; 2027 rates were not yet notified.
export const INDUSTRIES_2026 = [
  {"name": "금융 및 보험업", "base_rate": 0.005},
  {"name": "전문·보건·교육·여가관련 서비스업", "base_rate": 0.006},
  {"name": "전기·가스·증기·수도사업", "base_rate": 0.007},
  {"name": "의약품·화장품·연탄·석유제품 제조업", "base_rate": 0.007},
  {"name": "부동산 및 임대업", "base_rate": 0.007},
  {"name": "시설관리 및 사업지원 서비스업", "base_rate": 0.008},
  {"name": "기타의 각종사업", "base_rate": 0.008},
  {"name": "도소매·음식·숙박업", "base_rate": 0.008},
  {"name": "철도·항공·창고·운수관련서비스업", "base_rate": 0.008},
  {"name": "출판·인쇄·제본업", "base_rate": 0.009},
  {"name": "통신업", "base_rate": 0.009},
  {"name": "국가 및 지방자치단체의 사업", "base_rate": 0.009},
  {"name": "금속제련업", "base_rate": 0.01},
  {"name": "섬유 및 섬유제품 제조업", "base_rate": 0.011},
  {"name": "수제품 및 기타제품 제조업", "base_rate": 0.012},
  {"name": "화학 및 고무제품 제조업", "base_rate": 0.013},
  {"name": "기계기구·금속·비금속광물제품 제조업", "base_rate": 0.013},
  {"name": "식료품 제조업", "base_rate": 0.016},
  {"name": "육상 및 수상운수업", "base_rate": 0.018},
  {"name": "목재 및 종이제품 제조업", "base_rate": 0.02},
  {"name": "농업", "base_rate": 0.02},
  {"name": "선박건조 및 수리업", "base_rate": 0.024},
  {"name": "어업", "base_rate": 0.027},
  {"name": "건설업", "base_rate": 0.035},
  {"name": "광업(석회석·금속·비금속·기타)", "base_rate": 0.057},
  {"name": "임업", "base_rate": 0.058},
  {"name": "광업(석탄·채석)", "base_rate": 0.185},
];

export const RATES_2027 = {
  "year": 2027,
  "minimum_wage": {
    "hourly_krw": 10700,
    "monthly_hours": 209,
    "monthly_krw": 2236300,
    "previous_hourly_krw": 10320,
    "increase_krw": 380,
    "increase_rate_pct": 3.68,
    "effective_date": "2027-01-01",
    "period": "2027-01-01 ~ 2027-12-31",
    "source": "고용노동부고시 제2026-60호 「2027년 적용 최저임금 고시」(2026-08-05)",
    "status": "confirmed"
  },
  "insurance": {
    "national_pension": {
      "total_rate": 0.1,
      "employee_rate": 0.05,
      "employer_rate": 0.05,
      "previous_total_rate": 0.095,
      "monthly_income_floor_krw": 410000,
      "monthly_income_cap_krw": 6590000,
      "income_base_period": "2026-07-01 ~ 2027-06-30 (2027-07 이후 상·하한 미고시 — 같은 기준 적용)",
      "effective_date": "2027-01-01",
      "regional_rate": 0.1,
      "income_base_source": "보건복지부고시 제2026-31호 (2026-07-01 ~ 2027-06-30 적용)",
      "source": "국민연금법 제88조 및 법률 제20903호 부칙 제4조 (2026~2033년 매년 0.5%p 인상)",
      "status": "confirmed"
    },
    "health_insurance": {
      "total_rate": 0.0719,
      "employee_rate": 0.03595,
      "employer_rate": 0.03595,
      "monthly_premium_floor_krw": 20160,
      "monthly_premium_cap_krw": 9183480,
      "employee_monthly_premium_floor_krw": 10080,
      "employee_monthly_premium_cap_krw": 4591740,
      "previous_total_rate": 0.0719,
      "effective_date": "2027-01-01",
      "source": "제15차 건강보험정책심의위원회 2026-09-08 의결 (7.19% 동결)",
      "status": "confirmed",
      "note": "월 보험료 상·하한은 2026년 기준입니다. 2027년 상·하한 개편은 검토안 단계로 확인되었습니다."
    },
    "long_term_care": {
      "rate_of_health_premium": 0.139,
      "rate_of_income": 0.009994,
      "previous_rate_of_health_premium": 0.1314,
      "previous_rate_of_income": 0.009448,
      "increase_rate_pct": 5.78,
      "employee_rate_of_income": 0.004997,
      "employer_rate_of_income": 0.004997,
      "employee_rate_of_health_premium": 0.0695,
      "employer_rate_of_health_premium": 0.0695,
      "effective_date": "2027-01-01",
      "source": "보건복지부 장기요양위원회 2026-10-30 의결 (소득 대비 0.9448% → 0.9994%), 2026-12-22 국무회의 의결",
      "status": "cabinet_approved_pending_promulgation",
      "note": "2026-12-22 국무회의 의결 완료, 관보 공포 번호는 미확인입니다. 보험료 산정은 건강보험료 × (0.9994% ÷ 7.19%) = 건강보험료 × 약 13.90%로 계산하며, 근로자·사업주가 절반씩 부담합니다."
    },
    "employment_insurance": {
      "unemployment_total_rate": 0.018,
      "unemployment_employee_rate": 0.009,
      "unemployment_employer_rate": 0.009,
      "employer_stability_training_rate_min": 0.0025,
      "employer_stability_training_rate_max": 0.0085,
      "pending_proposal": {
        "total_rate": 0.02, "employee_rate": 0.01, "status": "legislative_notice",
        "note": "실업급여 2.0%(근로자 1.0%) 인상안은 2026-09-22~11-02 입법예고 단계로 미확정입니다. 계산에는 현행 법정 요율 1.8%(근로자 0.9%)를 적용합니다."
      },
      "effective_date": "2027-01-01",
      "source": "보험료징수법 제13조·제14조 및 시행령 제12조 (실업급여 1.8%), 시행령 별표(고용안정·직업능력개발 0.25~0.85%)",
      "status": "confirmed_current_law",
      "note": "사업주는 고용안정·직업능력개발사업 0.25~0.85%를 추가 부담합니다. 2.0% 인상안은 pending_proposal을 참고하세요."
    },
    "industrial_accident": {
      "employer_only": true,
      "commute_accident_rate": 0.0006,
      "industry_base_rate_min": 0.005,
      "industry_base_rate_max": 0.185,
      "effective_date": "2026-01-01",
      "source": "고용노동부고시 제2025-91호 (2026년 업종별 요율) + 출퇴근재해 0.06%",
      "status": "unverified_for_2027",
      "note": "2027년 산재보험료율은 2026-12-25 기준 미고시입니다. 계산에는 2026년 고시 업종별 요율 + 출퇴근재해 0.06%를 적용합니다(근로자 부담 없음)."
    }
  },
  "freelancer_withholding": {
    "rate": 0.022,
    "previous_rate": 0.033,
    "income_tax_rate": 0.02,
    "local_income_tax_rate": 0.002,
    "effective_date": "2027-01-01",
    "applies_to": "인적용역 사업소득(프리랜서·외주 용역) 원천징수 — 작업 완료일이 아니라 대금 지급일 기준",
    "exceptions": "의료보건·모집인 등 일부 인적용역은 기존 3.3% 유지",
    "source": "소득세법 일부개정법률(법률 제22151호, 2026-12-22 공포, 2027-01-01 시행) — 인적용역 사업소득 원천징수세율 3.3% → 2.2%",
    "status": "confirmed"
  },
  "transit_tax_deduction": {
    "effective_date": "2027-01-01",
    "applies_to": "2027-01-01 이후 카드 사용분 (2028년 초 연말정산 반영); 2026-12-31 사용분까지는 종전 40% 유지",
    "credit_card_rate": 0.15,
    "previous_credit_card_rate": 0.4,
    "check_card_rate": 0.3,
    "previous_check_card_rate": 0.4,
    "additional_deduction_cap_low_income_krw": 2000000,
    "additional_deduction_cap_high_income_krw": 1000000,
    "previous_additional_deduction_cap_low_income_krw": 3000000,
    "previous_additional_deduction_cap_high_income_krw": 2000000,
    "income_threshold_krw": 70000000,
    "base_threshold_pct": 0.25,
    "culture_sports_rate": 0.3,
    "culture_sports_income_cap_removed": true,
    "traditional_market_rate": 0.4,
    "source": "조세특례제한법 일부개정법률(법률 제22152호, 2026-12-22 공포, 2027-01-01 시행) 제126조의2 제2항·제11항·부칙 제68조",
    "status": "confirmed",
    "note": "대중교통은 추가공제 한도 대상에서 제외되고 기본 공제율(신용 15%, 체크·선불·현금영수증 30%)만 적용됩니다. 전통시장 40%는 유지, 문화체육 30%는 총급여 7,000만원 제한이 폐지됩니다. 기본 공제 문턱(총급여의 25%)은 유지됩니다."
  }
}
