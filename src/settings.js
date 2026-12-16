const DEFAULTS = Object.freeze({google: true, homeLayout: true, news: true, ads: true, shopping: true, feed: true, widget: true, customEnabled: true, customCss: '', customSearchCss: ''});
const OPTIONS = [
 ['google','구글 검색 결과','네이버 통합검색 화면에서 구글 웹 결과 표시'],
 ['homeLayout','검색 중심 메인 화면','로그인·알림 우측 상단 · 검색·바로가기·광고·날씨·증시 중앙 배치'],
 ['news','뉴스스탠드 숨기기','뉴스 · 엔터 · 스포츠 등'],
 ['ads','불필요한 광고만 숨기기','서비스 광고 · 롤링보드 · 프로모션 숨김 / 타임보드 유지'],
 ['shopping','쇼핑 추천 숨기기','메인 쇼핑 및 상품 추천 영역'],
 ['feed','추천 피드 숨기기','웹툰 · 관심사 · 추천 콘텐츠'],
 ['widget','위젯 보드 숨기기','캘린더 · 메모 · VIBE 등'],
 ['customEnabled','사용자 CSS 적용','메인 및 검색 페이지의 저장된 CSS']
];
