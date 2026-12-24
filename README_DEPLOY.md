# 근단가 — 5분 배포 · 공공데이터 API 연동 가이드

이 패키지는 **근단가** 정적 웹 앱을 무료로 즉시 배포하고, 추후 **공공데이터포털(식약처 · KAMIS)** 공식 API를 자동 연동하기 위한 파일 모음입니다.

> 현재 상태 안내: **실제 API 키 발급과 외부 호스팅 배포는 아직 진행되지 않았습니다.** 본인 명의 계정으로 아래 단계를 따라 하시면 바로 라이브 사이트를 열 수 있습니다.

## 폴더 구성
- `index.html` — 배포용 메인 파일 (SEO·OpenGraph 메타태그 + `./data/prices.json` 자동 병합 및 내장 폴백 로더 포함)
- `data/prices.json` — 자동 갱신 데이터 파일 (초기 빈 배열 상태 → 앱 내장 참고 기준가로 안전 동작)
- `fetch_public_data.mjs` — 식약처·KAMIS 공식 API 호출 템플릿 (Node.js 18+)
- `.github/workflows/update-data.yml` — 하루 2회(KST 09:00 / 21:00) 자동 갱신 GitHub Actions 워크플로우
- `robots.txt` / `sitemap.xml` — 검색엔진 등록 초안 (`YOUR-DOMAIN.example.com`을 실제 도메인으로 교체)

## 1단계: 무료 호스팅 배포 (가장 빠른 방법 선택)

### 방법 A. Netlify Drop (1분 · 회원가입 후 드래그앤드롭)
1. `https://app.netlify.com/drop` 접속 및 로그인
2. 이 `deploy` 폴더 전체를 브라우저 업로드 영역에 드래그앤드롭
3. 즉시 발급되는 `https://xxxx.netlify.app` 주소로 접속 확인!

### 방법 B. Cloudflare Pages (무제한 대역폭 · 추천)
1. Cloudflare 대시보드 → **Workers & Pages** → **Pages** → **Upload assets** (또는 GitHub 저장소 연결)
2. 프로젝트명(예: `geundanga`) 입력 후 `deploy` 폴더 업로드
3. `https://geundanga.pages.dev` 주소로 공개 완료

### 방법 C. GitHub Pages (자동 데이터 갱신 워크플로우와 연동 시 추천)
1. GitHub에서 새 저장소 생성 후 `deploy` 폴더 안의 모든 파일 업로드(push)
2. 저장소 **Settings → Pages → Build and deployment → Source: Deploy from a branch (`main` / `/root`)** 선택
3. 1~2분 뒤 `https://<아이디>.github.io/<저장소명>/` 공개 완료

## 2단계: 공공데이터포털 API 키 발급 (본인 명의)

1. **식품의약품안전처_식품영양성분DB정보** (개발단계 자동승인 · 일 10,000건)
   - 활용신청 URL: `https://www.data.go.kr/data/15127578/openapi.do`
   - 로그인 → **활용신청** → 마이페이지 → 일반 인증키(Decoding/Encoding) 확인
2. **한국농수산식품유통공사_기간별 소매가격 정보 조회 (KAMIS)**
   - 공공데이터포털 URL: `https://www.data.go.kr/data/15156065/openapi.do`
   - 또는 KAMIS 공식 사이트 Open API 신청 페이지에서 `CERT_KEY` / `CERT_ID` 발급

## 3단계: GitHub Secrets 등록 및 자동 갱신 켜기
1. GitHub 저장소 **Settings → Secrets and variables → Actions → New repository secret**에서 아래 3개 등록:
   - `DATA_GO_KR_SERVICE_KEY`
   - `KAMIS_CERT_KEY`
   - `KAMIS_CERT_ID`
2. **Actions** 탭 → `Update Public Grocery Prices` → **Run workflow**로 첫 테스트 실행
3. 이후 매일 오전 9시 / 오후 9시(KST)마다 `data/prices.json`이 자동 갱신되며 사이트에 반영됩니다.

## 유의사항
- API 버전 변경에 따라 `fetch_public_data.mjs`의 엔드포인트 URL 및 응답 필드명(`AMT_NUM1` 등)을 활용신청 상세 명세서에 맞게 확인해 주세요.
- 본 앱의 기본 내장 가격은 실가격 API 연동 전 **2026년 12월 기준 참고 예시**입니다.
