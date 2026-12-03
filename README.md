# Run and deploy this app

This contains everything you need to run this app locally.

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in the backend environment (`.env` locally, or a server/secret-manager variable in production). Do not expose this key through frontend env files.
3. Run the app:
   `npm run dev`

## OpenClaw Audit (Remote Reporter)

If you want to run OpenClaw audit on a separate Ubuntu laptop and push results into `/todo`, use:

- Backend env: `OPENCLAW_AUDIT_REPORT_TOKEN`
- Optional remote-only mode: `ENABLE_OPENCLAW_AUDIT=false`
- Setup guide: `docs/openclaw-audit-remote-reporter.md`
- End-to-end flow: `docs/openclaw-audit-end-to-end.md`

# 🛠️ Technical Stack

This document outlines the modern full-stack architecture used in the **DistilledChild** portfolio project. The application combines high-performance frontend rendering with real-time backend capabilities.

## 💻 Core Technologies

| Category | Technology | Description |
| :--- | :--- | :--- |
| **Language** | **TypeScript** | Provides static typing for enhanced code reliability and developer experience. (Node.js backend uses JavaScript). |
| **Frontend** | **React + Vite** | Utilizes Vite for lightning-fast builds and HMR, powering a modern React application. |
| **Styling** | **Tailwind CSS** | Utility-first CSS framework for rapid, consistent, and responsive UI development. |
| **3D Graphics** | **Three.js (R3F)** | Implements the interactive 3D DNA double-helix visualization using `@react-three/fiber`. |
| **Data Viz** | **Recharts** | React-based composable charting library used for the Research page visualizations. |
| **Hi-C Browser** | **D3.js + HTML5 Canvas** | Custom-built genome browser for visualizing chromatin loops and gene regulation using `d3-scale` and Canvas API for high performance. |
| **Backend** | **Node.js + Socket.io** | Custom server handling real-time bidirectional communication for the chat feature. |
| **Database** | **MongoDB** | NoSQL database used for storing Tech and Bio posts and user interactions (likes, views). |

## ☁️ Infrastructure & Deployment

The application employs a decoupled architecture for optimal performance and cost-efficiency.

### 1. Frontend Hosting: [Vercel](https://vercel.com)
- **Role**: Hosts the static assets and React application.
- **Domain**: `distilledchild.space`
- **Why Vercel**: Optimized for React/Vite, providing global CDN distribution and automatic deployments via GitHub integration.

### 2. Backend Hosting: [Railway](https://railway.app)
- **Role**: Hosts the persistent Node.js server for Socket.io.
- **Why Railway**: Unlike serverless functions (which sleep), Railway provides a persistent environment required for maintaining active WebSocket connections for the real-time chat queue system.

## 🎨 Design System

- **Core**: Built on **Tailwind CSS** with a custom color palette (`pastel-green`, `pastel-blue`, etc.) to match the brand identity.
- **Animations**:
  - **Native CSS Keyframes**: Used for lightweight, performant animations (e.g., blinking text, modal transitions) instead of heavy libraries like Framer Motion.
  - **Glassmorphism**: Applied semi-transparent, blurred backgrounds to UI elements like the chat interface and cards.
- **Icons**: **Lucide React** for clean, consistent, and lightweight SVG icons.

## 🏃 Strava OAuth 2.0 Integration

The application integrates with Strava's API to fetch and display workout activities. The OAuth 2.0 flow follows these steps:

### Authorization Flow

1. **Initiate Authorization**
   - User clicks "Test Strava Connection" button
   - Frontend requests authorization URL from backend (`GET /api/strava/auth`)
   - User is redirected to Strava's authorization page:
     ```
     https://www.strava.com/oauth/authorize?
       client_id={CLIENT_ID}&
       response_type=code&
       redirect_uri=http://localhost:3000/strava/callback&
       approval_prompt=force&
       scope=read,activity:read_all,profile:read_all,read_all
     ```

2. **User Grants Permission**
   - User reviews and approves the requested permissions on Strava's page
   - Strava redirects back to the application with an authorization code:
     ```
     http://localhost:3000/strava/callback?code={AUTHORIZATION_CODE}&scope=...
     ```

3. **Exchange Code for Access Token**
   - Callback page extracts the authorization code from URL parameters
   - Sends code to backend (`POST /api/strava/exchange_token`)
   - Backend exchanges code for access token via Strava's token endpoint:
     ```
     POST https://www.strava.com/oauth/token
     {
       client_id: {CLIENT_ID},
       client_secret: {CLIENT_SECRET},
       code: {AUTHORIZATION_CODE},
       grant_type: "authorization_code"
     }
     ```
   - Response includes `access_token`, `refresh_token`, and athlete profile

4. **Fetch Activity Data**
   - Using the access token, request athlete's activities:
     ```
     GET https://www.strava.com/api/v3/athlete/activities?access_token={ACCESS_TOKEN}
     ```
   - Activities are stored in localStorage for persistence
   - User is redirected to the Interests page where activities are displayed

### Data Display Features

- **Monthly Statistics**: Bar chart showing total distance by activity type (Walk, Bike, Run)
- **Activity Counters**: Circular badges displaying monthly activity counts
- **Paginated Table**: Activity details with 5 rows per page
- **Activity Types**: Color-coded badges for different sport types

### Security Note

**Why automatic OAuth approval is not possible:**
- Strava's authorization page is hosted on a different domain
- Browser's Same-Origin Policy prevents cross-domain JavaScript execution
- OAuth 2.0 security model requires explicit user consent
- Attempting to automate this would violate security principles and is technically blocked by browsers

## 🪙 Admin Crypto Institutional Tracker (`/investments/crypto`)

`Money` (`/investments`) 페이지의 **ADMIN 전용 `Crypto` 서브메뉴**(`/investments/crypto`)는 4개 자산(**BTC, ETH, ZEC, LTC**)의 실시간 시세, 공식 월별 현물 ETF 순유출입, 그리고 기관투자자 보유량 추정치를 보여줍니다.

- **접근 제어**: `pages/Investments.tsx`에서 `MEMBER` 컬렉션의 `role === 'ADMIN'` 여부를 확인한 뒤에만 `Crypto` 탭을 노출하며, 비-ADMIN이 `/investments/crypto`로 직접 접근하면 `/investments/stock-market-kor`로 리다이렉트됩니다.
- **관련 파일**: `server/index.js` (`GET /api/investments/crypto-institutional`), `pages/Investments.tsx`, `pages/investments/Crypto.tsx`, `pages/investments/AdminCryptoInstitutionalPanel.tsx`

### 1. 데이터 수집 및 가공(Edit) 파이프라인

#### A. 완전 자동 실시간 수집 (Live Fetch, 서버 5분 캐시)
1. **Yahoo Finance (`yahoo-finance2`)** — `BTC-USD`, `ETH-USD`, `ZEC-USD`, `LTC-USD`
   - **실시간 시세**: `yf.quote()`로 현재가, 24h 변동액/변동률, 일중 고·저가 조회.
   - **14일 미니 스파크라인**: `yf.chart(..., interval: '1d')`에서 최근 14일 종가를 추출하고, 오늘 날짜는 실시간 현재가로 갱신.
   - **월별 실제 가격 (우측 Y축 `#6CABDD`)**: `yf.chart(..., period1: '2026-01-01', interval: '1mo')`로 월별 종가를 수집하고 당월은 실시간 현재가로 덮어씀.
2. **Farside Investors 실시간 HTML 파서 (`fetchFarsideMonthlyFlows`)**
   - 대상: BTC (`bitcoin-etf-flow-all-data/`), ETH (`ethereum-etf-flow-all-data/`), ZEC (`zec/`). *(LTC는 Farside 미제공으로 `null` 유지, 임의 보간 없음)*
   - **가공 규칙**:
     - `(314.4)` 형태의 회계 괄호 음수를 `-314.4`로 파싱(`parseFarsideNumber`).
     - 아직 당일 집계가 완료되지 않은 행(발행사 전부 `-`)은 제외하고 실제 공시 거래일만 집계.
     - 일별 `Total (US$m)`을 월별(`26.01 ~ 26.12`)로 합산하고, 거래일 수(`tradingDays`), 연초 누적 흐름(`ytdCumulativeFlowUsdM`), 전체 누적 순유입(`allTimeTotalUsdM`)을 계산.

#### B. 1차 공시 기준 테이블 + 실시간 동적 계산 (`CRYPTO_INSTITUTIONAL_BASELINE`)
- **출처 우선순위**: `① ETF 운용사 공식 보유량·발행주식수 → ② SEC EDGAR (13F·10-Q·8-K) → ③ 기업 공식 IR → ④ Farside 집계표(교차 확인)`
- **온체인 제외 원칙**: 거래소/커스터디 고객 자산과 회사 자기자산의 혼재, 그리고 ZEC Shielded Pool(보호 주소)의 비공개 특성 때문에 온체인 잔고는 기관 총량 추정에 사용하지 않음.

### 2. 이중 집계 방지를 위한 지표 A / 지표 B 분리 원칙

| 구분 | 정의 및 산출 공식 | 비고 |
| :--- | :--- | :--- |
| **지표 A (`etfFundTotal`)** | ETF·트러스트 등 기관 상품이 수탁 중인 **전체 코인 잔고** (기관 + 개인 합산) | **별도 지표로 분리 표시** (지표 B에 절대 중복 합산하지 않음) |
| **지표 B 기준 (`reportedHoldings`)** | `상장 기업 자기자산 트레저리(8-K·10-Q)` + `(지표 A ETF 잔고 × SEC 13F 기관 보유 비율 %)` | 거래소 고객 수탁 자산 제외, 중복 집계 0% |
| **지표 B 최저 (`minHoldings`)** | 기준치에서 `13F 내 헤지·베이시스 트레이드 할인` 및 `분기 이후 ETF 순유출의 보수적 기관 귀속` 차감 | 하방 보수 시나리오 (Min Floor) |
| **지표 B 최대 (`maxHoldings`)** | 기준치에 `분기 이후 유출의 개인 귀속 가정` 및 `$100M 미만·해외 미신고 기관` 여지 반영 | 상방 시나리오 (Max Upper) |
| **실시간 평가액 / 유통량 비중** | `코인 수량 × 실시간 Yahoo 현재가` (`valuationUsd`), `코인 수량 ÷ 유통량` (`supplySharePct`) | 매 요청 시 실시간 시세 기준으로 자동 재계산 |

### 3. UI 차트 구성 및 유지보수 포인트
- **좌측 메인 차트 (월별 실데이터)**: 보간 없이 Farside 실시간 월별 현물 ETF 순유출입 막대(`+` 초록 / `-` 빨강, 호버 없을 때 기본 금액 배지 표시)와 우측 맨체스터 시티 하늘색(`#6CABDD`) 월별 실제 가격 라인을 단일 플롯에 표시.
- **우측 분석 패널 (`분기 13F` / `4코인 비교` 탭)**:
  - `분기 13F (지표 B)`: 실제 분기 공시 시점(`26 Q1 → Q2 → Q3 확정`, 전분기 대비 QoQ 증감 배지)만 단일 실선으로 표시하고, 미공시 Q4 구간만 부채꼴 시나리오(낮은~높은)로 분리.
  - `4코인 비교`: 지표 A(ETF·펀드 전체) vs 지표 B(기관 추정)를 유통량 `%` / 평가액 `$B`로 비교.
- **자동 vs 수동 업데이트**:
  - **자동 갱신**: 4개 코인 실시간 시세, 14일 스파크라인, 월별 가격, Farside 월별/누적 ETF 순유출입, 실시간 USD 평가액.
  - **수동 갱신 (새 공시 발생 시)**: `server/index.js`의 `CRYPTO_INSTITUTIONAL_BASELINE` 내 분기별 SEC 13F 확정치(차기 Q4 2026 법정 마감일: **2027-02-16(화)** — 2/14 일요일 + 2/15 Presidents' Day 순연), 상장사 8-K 대형 변동, 운용사 공식 잔고만 업데이트하면 전체 UI가 자동 동기화됩니다.

---
*This project demonstrates a blend of domain expertise in 3D Genomics (Data Visualization) with modern Web Engineering (3D Graphics, Real-time Systems, OAuth Integration).*
