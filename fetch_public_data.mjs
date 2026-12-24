/**
 * 근단가 — 공공데이터포털(data.go.kr) 단일 키 기반 자동 갱신 스크립트
 * 실행 환경: Node.js 18+ (별도 npm 패키지 설치 불필요)
 *
 * 필수(권장) 환경변수:
 *   - DATA_GO_KR_SERVICE_KEY : 공공데이터포털 일반 인증키 (Decoding 키 권장)
 *     1) 식품의약품안전처_식품영양성분DB정보 (15127578)
 *     2) 한국농수산식품유통공사_기간별 소매가격 정보 조회 (15156065)
 *
 * 선택 환경변수 (없어도 오류 없이 안전하게 건너뜀):
 *   - KAMIS_CERT_KEY / KAMIS_CERT_ID : KAMIS 공식 사이트 직접 발급 키
 *
 * 사용법:
 *   DATA_GO_KR_SERVICE_KEY="Decoding키" node fetch_public_data.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_PATH = path.join(process.cwd(), 'data', 'prices.json');
const SERVICE_KEY = (process.env.DATA_GO_KR_SERVICE_KEY || '').trim();
const KAMIS_KEY = (process.env.KAMIS_CERT_KEY || '').trim();
const KAMIS_ID = (process.env.KAMIS_CERT_ID || '').trim();

const TARGET_NUTRITION = [
  { id: 'ck-harim-raw', query: '닭가슴살' },
  { id: 'vg-broccoli', query: '브로콜리' },
  { id: 'vg-cabbage', query: '양배추' },
  { id: 'eg-xl30', query: '달걀' }
];

async function fetchJsonWithTimeout(url, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMfdsNutrition(keyword) {
  if (!SERVICE_KEY) return null;
  // 공공데이터포털: 식품의약품안전처_식품영양성분DB정보 (15127578)
  const endpoint = 'https://apis.data.go.kr/1471000/FoodNtrCpntDbInfo01/getFoodNtrCpntDbInq01';
  const params = new URLSearchParams({
    serviceKey: SERVICE_KEY,
    type: 'json',
    pageNo: '1',
    numOfRows: '3',
    FOOD_NM_KR: keyword
  });
  const data = await fetchJsonWithTimeout(`${endpoint}?${params.toString()}`);
  const items = data?.body?.items || [];
  return Array.isArray(items) ? items[0] : null;
}

async function fetchDataGoKrRetailPrices() {
  if (!SERVICE_KEY) return [];
  // 공공데이터포털: 한국농수산식품유통공사_기간별 소매가격 정보 조회 (15156065)
  // 활용신청 상세페이지의 실제 오퍼레이션 URL 및 필수 파라미터에 맞춰 필요시 조정하세요.
  const endpoint = 'https://apis.data.go.kr/B552845/katRealTime/trades';
  const params = new URLSearchParams({
    serviceKey: SERVICE_KEY,
    returnType: 'json',
    pageNo: '1',
    numOfRows: '10'
  });
  const data = await fetchJsonWithTimeout(`${endpoint}?${params.toString()}`);
  const items = data?.response?.body?.items?.item || data?.body?.items || [];
  return Array.isArray(items) ? items : [];
}

async function fetchKamisDirectOptional() {
  if (!KAMIS_KEY || !KAMIS_ID) {
    console.log('[SKIP] KAMIS_CERT_KEY / KAMIS_CERT_ID 미설정 — KAMIS 직접 호출 생략 (정상)');
    return [];
  }
  const url = `https://www.kamis.or.kr/service/price/xml.do?action=dailyPriceByCategoryList&p_product_cls_code=01&p_item_category_code=200&p_convert_kg_yn=Y&p_cert_key=${encodeURIComponent(KAMIS_KEY)}&p_cert_id=${encodeURIComponent(KAMIS_ID)}&p_returntype=json`;
  const data = await fetchJsonWithTimeout(url);
  return data?.data?.item || [];
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const mergedItems = [];
  const sources = [];

  if (!SERVICE_KEY) {
    console.log('[SKIP] DATA_GO_KR_SERVICE_KEY 미설정 — 공공데이터포털 호출을 건너뛰고 기존 폴백 구조를 유지합니다.');
  } else {
    // 1) 식약처 식품영양성분DB (단일 DATA_GO_KR_SERVICE_KEY)
    sources.push('식품의약품안전처 식품영양성분DB (data.go.kr)');
    for (const target of TARGET_NUTRITION) {
      try {
        const row = await fetchMfdsNutrition(target.query);
        if (!row) continue;
        mergedItems.push({
          id: target.id,
          priceNote: `식약처 DB 연동 (${today})`
        });
      } catch (err) {
        console.warn(`[WARN][MFDS] ${target.id} 조회 실패 (건너뜀):`, err.message);
      }
    }

    // 2) aT 기간별 소매가격 정보 조회 (단일 DATA_GO_KR_SERVICE_KEY)
    try {
      const retailRows = await fetchDataGoKrRetailPrices();
      console.log(`[INFO][data.go.kr Retail] 수신 행 수: ${retailRows.length}`);
      if (retailRows.length > 0) sources.push('aT 기간별 소매가격 (data.go.kr)');
    } catch (err) {
      console.warn('[WARN][data.go.kr Retail] 조회 실패 (건너뜀):', err.message);
    }
  }

  // 3) 선택적 KAMIS 직접 API 호출 (키 미설정 시 안전하게 스킵)
  try {
    const kamisRows = await fetchKamisDirectOptional();
    if (kamisRows.length > 0) {
      sources.push('KAMIS 직접 소매가격');
      console.log(`[INFO][KAMIS Direct] 수신 행 수: ${kamisRows.length}`);
    }
  } catch (err) {
    console.warn('[WARN][KAMIS Direct] 조회 실패 (건너뜀):', err.message);
  }

  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  const output = {
    updatedAt: today,
    source: sources.length > 0 ? sources.join(' · ') : '내장 참고 기준가 폴백 상태',
    items: mergedItems
  };

  await fs.writeFile(OUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf-8');
  console.log(`[OK] ${OUT_PATH} 저장 완료 (항목 ${mergedItems.length}건)`);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
