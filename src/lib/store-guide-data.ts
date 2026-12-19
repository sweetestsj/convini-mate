export interface StoreTermCard {
  id: string;
  termKo: string;
  zoneKo: string;
  meaningKo: string;
  tipKo: string;
}

export interface SafetyGuideItem {
  id: string;
  titleKo: string;
  urgencyKo: string;
  stepsKo: string[];
}

export interface DailyQuizItem {
  id: string;
  questionKo: string;
  answerKo: string;
  explanationKo: string;
}

export const STORE_TERMS_KO: StoreTermCard[] = [
  {
    id: "open_showcase",
    termKo: "오픈 냉장 진열대",
    zoneKo: "신선식품 구역",
    meaningKo: "문 없이 앞이 트여 있어 김밥·도시락·샌드위치·유제품을 시원하게 진열하는 냉장 기기입니다.",
    tipKo: "냉기 순환 구멍을 상품이 막지 않도록 안쪽 선을 지켜 진열해야 온도 유지가 잘 됩니다.",
  },
  {
    id: "walkin_cooler",
    termKo: "워크인 냉장 창고",
    zoneKo: "음료·주류 구역",
    meaningKo: "직원이 뒤쪽 창고로 들어가 음료와 주류를 채워 넣는 대형 냉장 공간입니다.",
    tipKo: "새로 들어온 음료는 반드시 뒤쪽에 채워 앞쪽 기존 상품이 먼저 팔리도록 관리하세요.",
  },
  {
    id: "warmer_cabinet",
    termKo: "온장고",
    zoneKo: "계산대 인근",
    meaningKo: "캔커피, 두유, 한방차 등 따뜻한 음료를 일정 온도로 데워 보관하는 기기입니다.",
    tipKo: "온장고 보관 음료는 너무 오래 두면 맛이 변하므로 권장 보관 기한을 꼭 확인하세요.",
  },
  {
    id: "fifo_rule",
    termKo: "선입선출",
    zoneKo: "매장 전체",
    meaningKo: "먼저 입고되어 소비기한이 짧은 상품을 앞쪽에 배치해 먼저 판매되도록 하는 기본 원칙입니다.",
    tipKo: "우유·삼각김밥·도시락은 물건 채울 때마다 앞뒤 순서를 확인하면 폐기를 크게 줄일 수 있습니다.",
  },
  {
    id: "front_facing",
    termKo: "앞줄 정리",
    zoneKo: "과자·음료 매대",
    meaningKo: "뒤로 밀린 상품을 매대 앞선으로 당기고 상품 이름표가 정면을 보게 맞추는 작업입니다.",
    tipKo: "손님 눈높이 칸의 앞줄만 깔끔히 정리해도 매장이 훨씬 풍성하고 깔끔해 보입니다.",
  },
  {
    id: "receiving_check",
    termKo: "입고 검수",
    zoneKo: "계산대·창고",
    meaningKo: "배송 차량에서 내려준 물품의 수량과 파손 여부, 소비기한을 전표와 대조해 확인하는 절차입니다.",
    tipKo: "냉장·냉동 상품은 검수 직후 바로 냉장고에 넣어야 신선도가 유지됩니다.",
  },
  {
    id: "waste_registration",
    termKo: "폐기 등록",
    zoneKo: "계산대 단말기",
    meaningKo: "소비기한이 지난 신선식품을 판매대에서 치우고 계산대 단말기에 폐기 수량을 입력하는 작업입니다.",
    tipKo: "기한이 임박한 상품은 마감 시간 전에 미리 빼두어 손님이 실수로 집지 않도록 합니다.",
  },
  {
    id: "stockout_check",
    termKo: "결품 점검",
    zoneKo: "매장 전체",
    meaningKo: "인기 상품이 다 팔려 빈 칸이 생긴 곳을 찾아 다음 발주에 반영하는 점검입니다.",
    tipKo: "점심 직후와 저녁 퇴근 직후에 빈 칸을 한 번씩 훑어보면 잘 나가는 품목을 놓치지 않습니다.",
  },
  {
    id: "pos_terminal",
    termKo: "계산대 단말기",
    zoneKo: "계산대",
    meaningKo: "상품 결제, 반품, 택배 접수, 본사 공지 확인, 발주와 재고 관리를 모두 처리하는 핵심 장비입니다.",
    tipKo: "교대 시 시재 점검과 본사 안내함 새 공지를 함께 확인하는 습관이 좋습니다.",
  },
  {
    id: "endcap_display",
    termKo: "행사 끝매대",
    zoneKo: "통로 입구",
    meaningKo: "진열대 양쪽 끝에 배치되어 계절 상품이나 묶음 행사 상품을 집중적으로 보여주는 자리입니다.",
    tipKo: "비 오는 날 우산, 추운 날 핫팩처럼 날씨에 맞는 상품을 바로 올리면 매출 효과가 큽니다.",
  },
  {
    id: "ice_freezer",
    termKo: "얼음컵·빙과 냉동고",
    zoneKo: "냉동 구역",
    meaningKo: "얼음컵과 아이스크림을 영하 온도로 보관하는 덮개형 또는 문형 냉동 기기입니다.",
    tipKo: "문이 살짝이라도 열려 있으면 성에가 끼고 상품이 녹으므로 수시로 닫힘 상태를 확인하세요.",
  },
  {
    id: "coffee_machine",
    termKo: "원두 커피 기기",
    zoneKo: "즉석 음료 구역",
    meaningKo: "손님이 직접 컵을 놓고 갓 내린 원두 커피를 추출해 마시는 무인 커피 장비입니다.",
    tipKo: "오전 출근 시간 전에 원두·물·컵·뚜껑·빨대 잔량을 확인하고 매일 찌꺼기 통을 비워 주세요.",
  },
  {
    id: "parcel_kiosk",
    termKo: "무인 택배 단말기",
    zoneKo: "매장 입구",
    meaningKo: "손님이 직접 택배 무게를 재고 운송장을 출력해 접수할 수 있는 기기입니다.",
    tipKo: "운송장 용지가 떨어지기 전에 여분 롤을 미리 준비해 두면 손님 대기를 줄일 수 있습니다.",
  },
  {
    id: "tasting_counter",
    termKo: "시식대",
    zoneKo: "창가·휴게 구역",
    meaningKo: "손님이 컵라면이나 도시락을 데워 바로 먹을 수 있도록 마련된 식사 공간과 온수기 구역입니다.",
    tipKo: "점심시간 직후 테이블 닦기, 젓가락·티슈 보충, 쓰레기통 비우기를 챙기면 매장 인상이 좋아집니다.",
  },
  {
    id: "storage_backroom",
    termKo: "후방 창고",
    zoneKo: "직원 전용 구역",
    meaningKo: "매대에 다 올리지 못한 여분 음료·라면·생활용품을 보관하는 뒷공간입니다.",
    tipKo: "무거운 생수 박스는 아래에, 자주 꺼내는 인기 라면·과자는 허리 높이에 두면 작업이 편합니다.",
  },
];

export const SAFETY_GUIDES_KO: SafetyGuideItem[] = [
  {
    id: "fire",
    titleKo: "화재·연기·타는 냄새 발생 시",
    urgencyKo: "즉시 119 신고",
    stepsKo: [
      "작은 불씨라도 즉시 119에 신고하고 매장 내 손님에게 대피를 안내합니다.",
      "초기 화재일 때만 계산대 인근 소화기로 바람을 등지고 분사합니다.",
      "연기가 번지거나 전기 화재가 의심되면 무리하게 끄지 말고 즉시 밖으로 대피합니다.",
    ],
  },
  {
    id: "power_outage",
    titleKo: "정전·냉장·냉동고 이상 시",
    urgencyKo: "냉기 유지 우선",
    stepsKo: [
      "냉장·냉동고 문을 열지 말고 닫아 두어 내부 냉기가 빠져나가지 않게 합니다.",
      "분전함 차단기 상태를 확인하고 건물 관리실과 본사 장애 접수처에 바로 연락합니다.",
      "정전이 길어지면 신선식품·아이스크림 상태를 점검해 변질 우려 상품은 판매를 중단합니다.",
    ],
  },
  {
    id: "intoxicated_customer",
    titleKo: "취객·고성·위협 상황 발생 시",
    urgencyKo: "안전거리 확보 · 112",
    stepsKo: [
      "절대 맞서 싸우거나 자극하지 말고 계산대 안쪽 등 안전한 거리를 유지합니다.",
      "위협이나 영업 방해가 계속되면 즉시 112에 신고하고 매장 보안 카메라 녹화 구역 안에서 대응합니다.",
      "상황이 정리된 뒤 발생 시각과 내용을 간단히 기록해 두세요.",
    ],
  },
  {
    id: "theft",
    titleKo: "도난·절도 의심 상황 시",
    urgencyKo: "신체 접촉 금지",
    stepsKo: [
      "손님을 물리적으로 붙잡거나 몸싸움을 하지 마세요 (안전이 최우선입니다).",
      "발생 시각, 인상착의, 사라진 품목을 메모하고 매장 보안 카메라 영상을 보관합니다.",
      "필요 시 112에 신고해 확보한 영상과 기록을 경찰에 전달합니다.",
    ],
  },
  {
    id: "age_restricted",
    titleKo: "미성년자 주류·담배 구매 시도 시",
    urgencyKo: "신분증 실물 확인",
    stepsKo: [
      "조금이라도 어려 보이면 반드시 실물 신분증(주민등록증·운전면허증·여권·모바일 신분증)을 확인합니다.",
      "사진 촬영본이나 신분증 미소지 시에는 예외 없이 정중하게 판매를 거절합니다.",
      "위조·도용이 의심되면 무리한 언쟁 대신 판매 불가 안내 후 정중히 돌려보냅니다.",
    ],
  },
  {
    id: "glass_or_claim",
    titleKo: "유리 파손·유통기한·이물 민원 시",
    urgencyKo: "안전 확보 · 즉시 사과",
    stepsKo: [
      "유리나 음료가 깨졌을 때는 손님이 밟지 않도록 먼저 안내하고 장갑·빗자루로 안전하게 치웁니다.",
      "소비기한 경과나 상품 불량 민원 시 즉시 정중히 사과하고 환불 또는 교환해 드립니다.",
      "이물·식중독 관련 민원은 영수증과 해당 상품을 보관하고 본사 고객센터 절차에 따라 접수합니다.",
    ],
  },
];

export const DAILY_QUIZZES_KO: DailyQuizItem[] = [
  {
    id: "q1",
    questionKo: "편의점에서 소비기한이 짧은 상품을 앞쪽에 놓아 먼저 팔리게 하는 원칙을 무엇이라 할까요?",
    answerKo: "선입선출",
    explanationKo: "먼저 들어온 물건이 먼저 나가도록 정리하면 신선식품 폐기를 크게 줄일 수 있습니다.",
  },
  {
    id: "q2",
    questionKo: "매장 인근 하남시 위례도서관의 매주 정기 휴관일은 무슨 요일일까요?",
    answerKo: "목요일",
    explanationKo: "하남시 위례도서관은 매주 목요일과 법정공휴일에 휴관합니다.",
  },
  {
    id: "q3",
    questionKo: "인근 이마트 트레이더스 위례점의 정기 휴무일은 매월 언제일까요?",
    answerKo: "둘째·넷째 주 수요일",
    explanationKo: "대형마트 휴무일에는 인근 편의점의 생수·음료·간식 대체 구매가 늘어나는 경향이 있습니다.",
  },
  {
    id: "q4",
    questionKo: "식품 포장에 적힌 '유통기한'을 대신해 2023년부터 도입된, 실제 섭취 가능한 기한 표시는 무엇일까요?",
    answerKo: "소비기한",
    explanationKo: "보관 방법을 지켰을 때 안전하게 먹을 수 있는 기한을 뜻합니다.",
  },
  {
    id: "q5",
    questionKo: "여름철 무더위가 시작되는 초복·중복·말복을 통틀어 부르는 말은 무엇일까요?",
    answerKo: "삼복 (복날)",
    explanationKo: "복날 전후에는 시원한 음료, 얼음컵, 보양 간편식 수요가 크게 올라갑니다.",
  },
  {
    id: "q6",
    questionKo: "우리나라에서 미세먼지 입자 지름이 2.5마이크로미터 이하인 더 작은 먼지를 무엇이라 부를까요?",
    answerKo: "초미세먼지",
    explanationKo: "초미세먼지가 나쁜 날에는 마스크와 생수 판매가 눈에 띄게 늘어납니다.",
  },
  {
    id: "q7",
    questionKo: "비가 올 때 대기 중 습도가 높아지면 편의점에서 매출이 가장 먼저 튀는 대표 품목 두 가지는 무엇일까요?",
    answerKo: "우산과 따뜻한 음료",
    explanationKo: "비 예보가 50% 이상이면 입구 우산대와 온장고 재고를 미리 채워 두는 것이 좋습니다.",
  },
];

export const NEIGHBORHOOD_REF_KO = {
  storeNameKo: "위례지웰 편의점",
  storeAddressKo: "경기도 하남시 위례대로 220-1 (학암동 654, 위례 지웰푸르지오)",
  naverMapUrl: "https://map.naver.com/p/search/경기도%20하남시%20위례대로%20220-1",
  kakaoMapUrl: "https://map.kakao.com/?q=경기도%20하남시%20위례대로%20220-1",
  welfareCenter: {
    nameKo: "하남시 위례동 행정복지센터",
    addressKo: "경기도 하남시 위례순환로 310",
    hoursKo: "평일 오전 9시 ~ 오후 6시 (주말·공휴일 휴무)",
    servicesKo: [
      "주민등록 등·초본, 가족관계증명서, 인감·본인서명사실확인서 발급",
      "전입신고, 확정일자, 출생·사망 신고 등 민원 업무",
      "기초연금·아동수당·긴급복지·어르신 돌봄 등 맞춤형 복지 상담",
      "종량제 쓰레기봉투·대형폐기물 배출 안내 및 주민자치 프로그램 접수",
    ],
  },
};

function dateHash(dateStr: string): number {
  let h = 0;
  for (let i = 0; i < dateStr.length; i++) {
    h = (h * 31 + dateStr.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function getDailyStoreTerms(dateStr: string, count = 3): StoreTermCard[] {
  const start = dateHash(dateStr) % STORE_TERMS_KO.length;
  const out: StoreTermCard[] = [];
  for (let i = 0; i < Math.min(count, STORE_TERMS_KO.length); i++) {
    out.push(STORE_TERMS_KO[(start + i) % STORE_TERMS_KO.length]);
  }
  return out;
}

export function getDailyQuiz(dateStr: string): DailyQuizItem {
  const idx = dateHash(dateStr) % DAILY_QUIZZES_KO.length;
  return DAILY_QUIZZES_KO[idx];
}
