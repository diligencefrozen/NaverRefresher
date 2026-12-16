# NaverRefresher — 아키텍처

## 구조
- `manifest.json`: MV3 진입점 및 호스트 권한.
- `icons/`: 확장프로그램 아이콘 (16/32/48/128px PNG).
- `src/background.js`: 서비스 워커, 검색 작업과 CSS 주입 관리.
- `src/google-reader.js`: Google DOM에서 일반 웹 검색 결과 추출.
- `src/content.js`, `src/content.css`: 네이버 화면 정리와 결과 렌더링.
- `src/settings.js`: 공통 설정 기본값.
- `src/popup.html`, `src/popup.js`, `src/popup.css`: 설정 UI.

## 검색 흐름
네이버 검색 → content script → runtime 메시지 → 서비스 워커 → 비활성 Google 탭 → DOM 결과 추출 → 네이버 `#main_pack` 내 결과 표시. 실패 시 직접 검색 링크 또는 네이버 결과 복원. Google 탭을 사용자가 활성화한 경우 자동으로 닫지 않음.

## 설정 흐름
팝업에서 `chrome.storage.local`에 저장 → content script의 변경 이벤트 → 숨김 상태와 CSS 갱신. 사용자 CSS는 서비스 워커에서 `chrome.scripting`을 통해 적용/제거.

## 경계
네이버와 Google의 실제 요청은 각각 전송된다. 별도 중계 서버 없음. 일반 웹 결과만 추출하며, CAPTCHA는 우회하지 않는다. iframe 부모 선택자는 실제 사이트 변경에 따라 수정이 필요할 수 있다.

## 광고 정책
`src/ad-policy.js`와 `src/ad-policy.css`는 명시된 불필요한 광고만 숨긴다. 타임보드가 식별되면 프레임 분류에서 우선한다. 하위 프레임이 부모에게 유형을 알리고, 부모는 해당 iframe만 표시/숨김한다. 미확인 프레임은 유지하며 네트워크 요청은 차단하지 않는다.

## 메인 화면 정리
- `homeLayout` 기본 ON: 데스크톱 메인 검색 영역을 중앙보다 위에 배치하고 로그인 영역을 우측 상단으로 이동합니다. 타임보드 컨테이너를 중앙 정렬하며 원본 DOM과 iframe은 이동하지 않습니다.
- 지정된 우측/하단 광고 슬롯과 웨일 설치 안내, melona 광고 이미지를 숨깁니다. 확인된 타임보드는 예외입니다. 지정 슬롯 이외의 미확인 프레임은 유지합니다.
- 설정에서 레이아웃과 광고 숨김을 각각 해제할 수 있습니다. 실제 사이트의 상위 컨테이너 구조에 따라 추가 조정이 필요할 수 있습니다.
