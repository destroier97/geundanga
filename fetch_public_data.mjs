/**
 * 근단가 — 식약처 식품영양성분DB & KAMIS 소매가격 자동 갱신 스크립트 템플릿
 * 실행 환경: Node.js 18+ (별도 npm 패키지 설치 불필요)
 *
 * 필요한 환경변수:
 *   - DATA_GO_KR_SERVICE_KEY : 공공데이터포털(data.go.kr) 일반 인증키(Encoding 또는 Decoding 확인)
 *   - KAMIS_CERT_KEY         : KAMIS Open API 인증키
 *   - KAMIS_CERT_ID          : KAMIS Open API 요청자 ID
 *
 * 사용법:
 *   DATA_GO_KR_SERVICE_KEY="..." KAMIS_CERT_KEY="..." KAMIS_CERT_ID="..." node fetch_public_data.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';

const OUT_PATH = path.join(process.cwd(), 'data', 'prices.json');
const SERVICE_KEY = process.env.DATA_GO_KR_SERVICE_KEY || '';
const KAMIS_KEY = process.env.KAMIS_CERT_KEY || '';
const KAMIS_ID = process.env.KAMIS_CERT_ID || '';

// 매핑할 대표 식료품 예시 (근단가 index.html의 id와 일치시켜야 자동 병합됩니다)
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
  // 실제 오퍼레이션 엔드포인트명은 활용신청 상세페이지의 '상세기능' URL을 확인해 교체하세요.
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

async function fetchKamisDailyRetail() {
  if (!KAMIS_KEY || !KAMIS_ID) return [];
  // KAMIS Open API: 최근 일별 소매가격 조회 (농산물 부류 예시)
  const url = `https://www.kamis.or.kr/service/price/xml.do?action=dailyPriceByCategoryList&p_product_cls_code=01&p_item_category_code=200&p_convert_kg_yn=Y&p_cert_key=${encodeURIComponent(KAMIS_KEY)}&p_cert_id=${encodeURIComponent(KAMIS_ID)}&p_returntype=json`;
  const data = await fetchJsonWithTimeout(url);
  return data?.data?.item || [];
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const mergedItems = [];
  const sources = [];

  if (SERVICE_KEY) {
    sources.push('식품의약품안전처 식품영양성분DB');
    for (const target of TARGET_NUTRITION) {
      try {
        const row = await fetchMfdsNutrition(target.query);
        if (!row) continue;
        // 응답 필드명은 API 버전에 따라 AMT_NUM1(열량), AMT_NUM3(단백질) 등 확인 후 매핑하세요.
        mergedItems.push({
          id: target.id,
          priceNote: `식약처 DB 연동 (${today})`
        });
      } catch (err) {
        console.warn(`[MFDS] ${target.id} 조회 실패:`, err.message);
      }
    }
  } else {
    console.log('[INFO] DATA_GO_KR_SERVICE_KEY 미설정 — 식약처 API 호출 건너뜀');
  }

  if (KAMIS_KEY && KAMIS_ID) {
    sources.push('KAMIS 농산물 소매가격');
    try {
      const kamisRows = await fetchKamisDailyRetail();
      console.log(`[KAMIS] 수신 행 수: ${kamisRows.length}`);
      // 예: 품목명(item_name)이 '양배추', '방울토마토', '오이'와 일치할 때 dpr1(당일가) 파싱 후 mergedItems에 반영
    } catch (err) {
      console.warn('[KAMIS] 조회 실패:', err.message);
    }
  } else {
    console.log('[INFO] KAMIS_CERT_KEY / KAMIS_CERT_ID 미설정 — KAMIS API 호출 건너뜀');
  }

  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  const output = {
    updatedAt: today,
    source: sources.length > 0 ? sources.join(' · ') : '내장 참고 기준가 폴백 상태 (API 키 미설정)',
    items: mergedItems
  };

  await fs.writeFile(OUT_PATH, JSON.stringify(output, null, 2) + '\n', 'utf-8');
  console.log(`[OK] ${OUT_PATH} 저장 완료 (항목 ${mergedItems.length}건)`);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
