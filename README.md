# standardkit-kr-api

![Korea Fact API & MCP](assets/og-kr-fact-api-1200x630.png)

**Free, no-auth Korean fact API + MCP server** — 2026–2027 public holidays, business-day arithmetic, and 2027 minimum wage & 4대보험 (social insurance) rates. Runs on Cloudflare Workers, zero dependencies, Free tier ($0).

- **Base URL:** https://standardkit-kr-api.jaeuk-shin91.workers.dev
- **MCP endpoint:** `POST https://standardkit-kr-api.jaeuk-shin91.workers.dev/mcp` (Streamable HTTP, JSON-RPC 2.0)
- **OpenAPI 3.1:** https://standardkit-kr-api.jaeuk-shin91.workers.dev/openapi.json
- **Companion web tools:** https://standardkit-daily.pages.dev/
- **Auth:** none · **CORS:** `*` · **Tier:** `free-v1` · **Data updated:** 2026-12-25

> Reference data from official Korean notices. Not legal, tax, labor, or payroll advice — verify before production payroll or statutory deadlines. See [Data sources & status notes](#data-sources--status-notes).

## What it provides

- **46 public holidays (2026–2027)** — 2026: 22 entries (4 substitute holidays, 1 election day); 2027: 24 entries (7 substitute holidays). Includes Korean and English names, type, and weekday.
- **Business-day math** — count business days in a range, or add/subtract business days while skipping weekends, public holidays, substitute holidays, and election days.
- **2027 verified rates** — minimum wage, national pension, health insurance, long-term care, employment insurance, industrial accident insurance (2026 notified rates), freelancer withholding, and the 2027 transit tax deduction change, each with effective date, source, and status.
- **4대보험 contribution calculator** — employee and employer contributions for a monthly gross salary, with verified floors/caps, net pay, and employer labor cost.

### Coverage and limits

| Item | Limit |
| --- | --- |
| Holiday data coverage | 2026-01-01 to 2027-12-31 only (dates outside are treated as weekends-only, with a warning) |
| `GET /v1/business-days` range | up to 3,660 days (~10 years) |
| `GET /v1/business-days/add` `days` | integer from -1,000 to 1,000 (0 returns the start date) |
| `GET /v1/rates/2027/insurance` `monthlySalary` | integer 1 to 100,000,000 KRW |
| Response headers | `X-StandardKit-Tier: free-v1`, `X-StandardKit-Version: 1.0.0` |
| Caching | `Cache-Control: public, max-age=3600` on most 200 responses; `no-store` on errors, `/health` and `/mcp` |

## REST endpoints

| Method | Path | Description |
| --- | --- | --- |
| GET | `/` | Landing page (HTML). Send `Accept: application/json` for a JSON endpoint directory. |
| GET | `/health` | Liveness check: `{"ok":true,"service":"standardkit-kr-api","version":"1.0.0","updated":"2026-12-25"}` |
| GET | `/openapi.json` | OpenAPI 3.1 specification |
| GET | `/v1/holidays?year=2026\|2027` | Holidays for one year, or both when `year` is omitted |
| GET | `/v1/business-days?start=YYYY-MM-DD&end=YYYY-MM-DD` | Count calendar days, weekend days, weekday holidays and business days (inclusive) |
| GET | `/v1/business-days/add?start=YYYY-MM-DD&days=N` | Add (positive) or subtract (negative) N business days; returns the result and the skipped dates |
| GET | `/v1/rates/2027` | Verified 2027 minimum wage, insurance rates (27 industry accident rates), freelancer withholding, transit tax deduction |
| GET | `/v1/rates/2027/insurance?monthlySalary=3000000` | Employee & employer 4대보험 breakdown. Optional: `employees=under150\|priority150\|large150\|large1000`, `industry=<name or 0-based index>` |
| GET | `/mcp` | MCP server metadata, tool definitions and usage instructions |
| POST | `/mcp` | MCP Streamable HTTP endpoint (JSON-RPC 2.0): `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call` |

Errors use a consistent shape and a 4xx status:

```json
{
  "error": { "code": "INVALID_YEAR", "message": "year must be 2026 or 2027 (holiday data covers 2026–2027).", "allowed_years": [2026, 2027] },
  "meta": { "service": "standardkit-kr-api", "version": "1.0.0", "tier": "free-v1", "updated": "2026-12-25", "disclaimer": ["..."] }
}
```

### Quick start (`curl`)

```bash
BASE="https://standardkit-kr-api.jaeuk-shin91.workers.dev"

# Health check
curl "$BASE/health"

# 2027 Korean public holidays
curl "$BASE/v1/holidays?year=2027"

# Count business days, 2026-12-24 ~ 2027-01-05
curl "$BASE/v1/business-days?start=2026-12-24&end=2027-01-05"

# Add 3 business days to 2026-12-24
curl "$BASE/v1/business-days/add?start=2026-12-24&days=3"

# 2027 minimum wage & social insurance rates
curl "$BASE/v1/rates/2027"

# 2027 4대보험 for a 3,000,000 KRW monthly salary (default: under 150 employees, 기타의 각종사업)
curl "$BASE/v1/rates/2027/insurance?monthlySalary=3000000"

# Same salary, 150–999 employees, 건설업
curl --get "$BASE/v1/rates/2027/insurance" \
  --data-urlencode "monthlySalary=3000000" \
  --data-urlencode "employees=large150" \
  --data-urlencode "industry=건설업"
```

### Example response (`GET /v1/rates/2027/insurance?monthlySalary=3000000`)

```json
{
  "year": 2027,
  "monthly_salary_krw": 3000000,
  "employee": { "national_pension": 150000, "health_insurance": 107850, "long_term_care": 14990, "employment_insurance": 27000, "total": 299840 },
  "employer": { "national_pension": 150000, "health_insurance": 107850, "long_term_care": 14990, "employment_insurance": 27000, "stability_training": 7500, "industrial_accident": 25800, "total": 333140 },
  "totals": { "employee_total": 299840, "employer_total": 333140, "combined_total": 632980, "monthly_net_pay_krw": 2700160, "monthly_labor_cost_krw": 3333140 }
}
```

(Abbreviated. The full response also includes `assumptions`, `bases`, `notes` and `meta`.)

**Calculation conventions**

- National pension base = monthly salary floored to 1,000 KRW, clamped to 410,000–6,590,000 KRW; 5% employee / 5% employer.
- Health insurance = 3.595% of monthly salary, floored to 10 KRW, clamped to the 2026 employee premium floor/cap (10,080 / 4,591,740 KRW); employer pays the same.
- Long-term care = health insurance premium × (0.9994% ÷ 7.19%), floored to 10 KRW; split equally between employee and employer.
- Employment insurance = 0.9% employee / 0.9% employer (current law 1.8%).
- Employer only: stability & vocational training 0.25% / 0.45% / 0.65% / 0.85% by firm size, and industrial accident = industry base rate + 0.06% commute accident.
- All amounts are floored to 10 KRW. Non-wage income, non-taxable allowances, regional-subscriber reductions and discounts are not reflected.

## MCP server

- **Endpoint:** `POST https://standardkit-kr-api.jaeuk-shin91.workers.dev/mcp`
- **Transport:** Streamable HTTP, JSON-RPC 2.0, no authentication
- **Protocol versions accepted:** `2025-06-18`, `2025-03-26` (default), `2024-11-05`
- **Methods:** `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`
- **Metadata:** `GET https://standardkit-kr-api.jaeuk-shin91.workers.dev/mcp`

### Tools (5)

| Tool | Arguments | Description |
| --- | --- | --- |
| `kr_get_holidays` | `year` (optional integer, `2026` or `2027`; omit for both) | Korean public holidays, substitute holidays and election days for 2026 and/or 2027 (46 entries). Returns date, Korean/English name, type and weekday, plus source metadata. |
| `kr_count_business_days` | `start`, `end` (YYYY-MM-DD, required) | Count business days between start and end, inclusive (weekdays excluding Korean public holidays, substitute holidays and election days). Also returns total days, weekend days, weekday holiday count and excluded holidays. |
| `kr_add_business_days` | `start` (YYYY-MM-DD), `days` (integer, -1000 to 1000) | Add N business days to a start date (day 0), or subtract with a negative N. Skips weekends and Korean holidays; returns the resulting date and skipped dates. |
| `kr_get_2027_rates` | none | Verified 2027 Korean rates and changes with effective dates and sources: minimum wage 10,700 KRW/h (2,236,300 KRW/month), national pension 10%, health insurance 7.19%, long-term care 0.9994%, employment insurance 1.8% (2.0% is a pending proposal), 2026-notified industrial accident rates, freelancer withholding 2.2%, and the 2027 transit tax deduction change. |
| `kr_calc_2027_insurance` | `monthlySalary` (required integer KRW), `employees` (optional: `under150`, `priority150`, `large150`, `large1000`), `industry` (optional name or 0-based index) | Calculate 2027 employee and employer 4대보험 contributions from a monthly gross salary. Applies verified floors/caps and returns a full breakdown, net pay and notes. |

### Client configuration

**Claude Code** (one line):

```bash
claude mcp add --transport http standardkit-kr https://standardkit-kr-api.jaeuk-shin91.workers.dev/mcp
```

**Claude Desktop** (`claude_desktop_config.json`, via the `mcp-remote` bridge):

```json
{
  "mcpServers": {
    "standardkit-kr-api": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://standardkit-kr-api.jaeuk-shin91.workers.dev/mcp"]
    }
  }
}
```

**Cursor** (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "standardkit-kr-api": {
      "url": "https://standardkit-kr-api.jaeuk-shin91.workers.dev/mcp"
    }
  }
}
```

**Generic Streamable HTTP MCP client:**

```json
{
  "mcpServers": {
    "standardkit-kr-api": {
      "type": "http",
      "url": "https://standardkit-kr-api.jaeuk-shin91.workers.dev/mcp"
    }
  }
}
```

### Direct JSON-RPC examples (`curl`)

```bash
MCP="https://standardkit-kr-api.jaeuk-shin91.workers.dev/mcp"

# List the 5 tools
curl -X POST "$MCP" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# Call a tool
curl -X POST "$MCP" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"kr_calc_2027_insurance","arguments":{"monthlySalary":3000000}}}'

# Count business days over the 2026 year-end holidays
curl -X POST "$MCP" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"kr_count_business_days","arguments":{"start":"2026-12-24","end":"2027-01-05"}}}'
```

Tool results are returned as JSON text in `result.content[0].text`. Invalid parameters return JSON-RPC error `-32602` with a `data` object describing the problem; unknown methods return `-32601`.

## Data sources & status notes

Data is static and verified as of **2026-12-25**. Every response carries a `meta` object with `source`, `updated` and `disclaimer`. Values are not edited without re-verifying the official source.

### Public holidays (2026–2027, 46 entries)

- **2026:** 22 entries — 4 substitute holidays and 1 election day (`2026-06-03`, 전국동시지방선거일).
- **2027:** 24 entries — 7 substitute holidays (includes 노동절 and 제헌절; no substitute for 현충일).
- **Sources:** 관공서의 공휴일에 관한 규정 (대통령령 제36290호), 우주항공청 공고 제2026-0078호, and StandardKit `age-dday` built-in verified data (2026-12-24).
- **Not included:** temporary holidays (임시공휴일) and by-elections (재·보궐선거일).

### 2027 minimum wage — `confirmed`

- **10,700 KRW/hour · 2,236,300 KRW/month** (209 hours), effective 2027-01-01 to 2027-12-31.
- Previous: 10,320 KRW/hour → +380 KRW (+3.68%).
- Source: 고용노동부고시 제2026-60호 「2027년 적용 최저임금 고시」 (2026-08-05).

### 2027 social insurance rates

| Item | Rate applied | Status | Basis |
| --- | --- | --- | --- |
| National pension (국민연금) | 10% total — 5% employee + 5% employer (previous 9.5%) | `confirmed` | 국민연금법 제88조, 법률 제20903호 부칙 제4조 (0.5%p per year, 2026–2033). Income base floor 410,000 / cap 6,590,000 KRW for 2026-07-01 ~ 2027-06-30 (보건복지부고시 제2026-31호); after 2027-07 not yet notified — same bounds applied. |
| Health insurance (건강보험) | 7.19% total — 3.595% + 3.595% (frozen) | `confirmed` | 제15차 건강보험정책심의위원회 (2026-09-08). Monthly premium floor/cap are 2026 figures (employee 10,080 / 4,591,740 KRW); the 2027 reform is still a review item. |
| Long-term care (장기요양) | 0.9994% of income — 0.4997% + 0.4997%; 13.90% of the health insurance premium (previous 0.9448%) | `cabinet_approved_pending_promulgation` | 장기요양위원회 (2026-10-30), 국무회의 의결 (2026-12-22). **Gazette promulgation number not yet verified.** |
| Employment insurance (고용보험) | **1.8% current law — 0.9% + 0.9%** used in calculations | `confirmed_current_law` | 보험료징수법 제13조·제14조, 시행령 제12조. **The 2.0% increase (1.0% + 1.0%) is only at the legislative-notice stage (입법예고, 2026-09-22 ~ 2026-11-02) and is NOT applied** — it is exposed separately as `pending_proposal`. Employer adds stability & vocational training 0.25% / 0.45% / 0.65% / 0.85% by firm size. |
| Industrial accident (산재) | **2026 notified industry rates** (27 industries, 0.5%–18.5%) + 0.06% commute accident; employer only | `unverified_for_2027` | 고용노동부고시 제2025-91호 (2026 rates). 2027 rates were not yet notified as of 2026-12-25. |

### Other 2027 changes

- **Freelancer withholding — `confirmed`:** 3.3% → **2.2%** (2.0% income tax + 0.2% local income tax) for 인적용역 business income from 2027-01-01, based on the payment date, not the completion date. Some categories (medical/health, recruiters, etc.) stay at 3.3%. Source: 소득세법 일부개정법률 (법률 제22151호, promulgated 2026-12-22, effective 2027-01-01).
- **Transit tax deduction — `confirmed`:** for card use on or after 2027-01-01 (reflected in the early-2028 year-end settlement): credit card 40% → **15%**, check/prepaid/cash receipt 40% → **30%**; transit is excluded from the additional-deduction cap. Additional-deduction caps are lowered (low income 3,000,000 → 2,000,000 KRW; high income 2,000,000 → 1,000,000 KRW; income threshold 70,000,000 KRW). Traditional market 40% stays; culture & sports 30% loses its income cap; the 25% base threshold stays. Source: 조세특례제한법 일부개정법률 (법률 제22152호, promulgated 2026-12-22, effective 2027-01-01) 제126조의2 제2항·제11항·부칙 제68조.

### Disclaimers

- Temporary holidays and by-elections are not included.
- Items published before promulgation are marked in a `status` field (e.g. `pending_*`, `cabinet_approved_pending_promulgation`). Check before calculating.
- Individual conditions such as income floors/caps, non-taxable allowances, and reductions or exemptions are not reflected.
- This is reference information and does not constitute legal, tax, labor, or payroll advice.

## Usage measurement (free)

Every request writes one anonymized structured JSON log line. No IP address, query values, or user agent are stored.

```json
{"event":"api_hit","kind":"rest|mcp|mcp_tool","name":"GET /v1/holidays|kr_calc_2027_insurance","status":200,"ms":1,"country":"US","colo":"PDX","ts":"..."}
```

Read it in Cloudflare dashboard → Workers & Pages → `standardkit-kr-api` → Observability → Events (search `api_hit`), or with `wrangler tail standardkit-kr-api`. The Workers Free plan includes 0.5 GB/day of observability data.

## Self-hosting / deployment

The Worker is a single ES module with zero dependencies: `src/index.js` and `src/data.js`, configured by `wrangler.toml` (`name = "standardkit-kr-api"`, `main = "src/index.js"`, `compatibility_date = "2026-12-24"`). No secrets, KV, Durable Objects, or paid bindings are required.

```bash
npm install -g wrangler
wrangler login
wrangler deploy
```

The free tier has no authentication. If you deploy your own copy under your account, your `*.workers.dev` URL will differ — the code builds URLs from the request origin, so no configuration change is needed.

## Repository metadata

- `server.json` — server entry for the Official MCP Registry (namespace `io.github.jaemsshin`, Streamable HTTP remote).
- `glama.json` — maintainer claim for the Glama MCP directory.
- `LICENSE` — MIT.

## 국문 요약

![한국 팩트 API · MCP 소개 카드](assets/card-kr-fact-api-kr-1080x1080.png)

`standardkit-kr-api`는 Cloudflare Workers 무료 플랜에서 운영하는 **무료·무인증(No-Auth) 한국형 팩트 API + MCP 서버**입니다.

- **제공 기능:** 2026~2027년 공휴일·대체공휴일·선거일 46건 조회, 영업일 수 계산 및 영업일 가감, 2027년 최저임금·4대보험 요율 조회, 월 보수 기준 4대보험(근로자·사업주) 계산, 프리랜서 원천징수율·대중교통 소득공제 개정 내용
- **연동 방식:** REST API(`GET /health`, `/openapi.json`, `/v1/holidays`, `/v1/business-days`, `/v1/business-days/add`, `/v1/rates/2027`, `/v1/rates/2027/insurance`)와 MCP(`POST /mcp`, Streamable HTTP·JSON-RPC 2.0, 툴 5종: `kr_get_holidays`, `kr_count_business_days`, `kr_add_business_days`, `kr_get_2027_rates`, `kr_calc_2027_insurance`)
- **네트워크 주소:** API·MCP `https://standardkit-kr-api.jaeuk-shin91.workers.dev` · 생활 도구 모음 `https://standardkit-daily.pages.dev/`
- **확정 상태 구분:** 2027년 고용보험은 현행 법정 요율 1.8%(각 0.9%)로 계산하며 2.0% 인상안은 입법예고 단계로 미확정입니다. 장기요양 0.9994%는 2026-12-22 국무회의 의결·관보 공포 전이며, 산재보험료율은 2027년 미고시로 2026년 고시 요율을 적용합니다.
- **유의 사항:** 공식 고시·보도자료 기준으로 정리한 참고용 데이터입니다. 임시공휴일·재보궐선거일, 개인별 소득 상·하한·비과세·감면은 반영하지 않았으므로 실제 급여·법정 기한 반영 전 최신 정부 고시를 함께 확인해 주세요.

## License

MIT © 2026 StandardKit. See [LICENSE](LICENSE).
