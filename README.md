# NaverRefresher v1.1216.2026 (MV3)

네이버의 불필요한 영역을 정리하고, 검색 환경을 개선합니다.

## 설치
1. ZIP을 압축 해제합니다.
2. Chrome 주소창에 `chrome://extensions/`를 입력합니다.
3. 개발자 모드를 켜고 **압축해제된 확장 프로그램을 로드합니다**를 선택합니다.
4. `manifest.json`이 들어 있는 `NaverRefresher` 폴더를 선택합니다.
5. 기존 네이버 탭을 새로고침하고 검색합니다. 툴바의 퍼즐 아이콘에서 확장을 고정할 수 있습니다.

## 동작
- 네이버의 기존 검색창과 검색 페이지 주소를 그대로 사용합니다. 통합검색(`where=nexearch`) 및 웹 검색(`where=web`)에서 `#main_pack`의 기존 결과를 숨기고 Google 웹 문서 결과를 표시합니다.
- 실제 Google 검색을 비활성 브라우저 탭에서 열고, DOM에서 제목/URL/사이트명/설명만 읽습니다. 결과 순서는 추출된 Google DOM 순서를 따릅니다. 작업 후 비활성 탭을 닫습니다. 사용자가 직접 활성화한 탭은 닫지 않습니다. Google 탭이 잠시 보일 수 있고 Google 검색 기록에 남을 수 있습니다.
- 구글의 동의 화면, CAPTCHA, 접근 제한은 자동 처리하지 않습니다. 실패하면 원본 Google 검색 링크와 재시도, 네이버 결과 보기 버튼을 제공합니다.
- 검색 결과에 Google 출처를 표시합니다. 이미지/지도/AI 요약/쇼핑/뉴스 등의 특수 결과는 이 버전에서 재현하지 않습니다. Google의 일반적인 10개 단위 `start` 값을 사용해 페이지를 요청하므로 구글의 실제 페이지 구성에 따라 달라질 수 있습니다.
- 기존 네이버 요청 자체는 정상 실행되므로 네이버에도 검색어가 전달됩니다. Google에도 검색어가 전달됩니다. 별도 API 키나 외부 중계 서버는 사용하지 않습니다.

## 설정
툴바 아이콘을 클릭해 각 숨김 기능을 개별 ON/OFF 할 수 있습니다. 기본값은 Google 검색, 뉴스스탠드, 불필요한 광고만 숨기기, 쇼핑 추천, 추천 피드, 위젯 보드 숨김 ON입니다. 숨김은 DOM 삭제가 아니라 CSS로 구현하여 원복할 수 있습니다.

사용자 CSS는 메인/검색 결과 페이지별로 저장되며, 저장 및 적용/삭제/적용 끄기 기능이 있습니다. 예:

```css
#widgetboard { display: none !important; }
#ng-results .ng-title { color: #03a94d !important; }
```

사용자 CSS는 최상위 네이버 문서에 적용됩니다. 광고 전용 CSS/스크립트는 네이버 메인·검색 페이지 아래의 Naver/Pstatic 프레임에서도 작동합니다. 쇼핑은 부모 페이지에서 iframe 또는 알려진 컨테이너를 숨깁니다. 제공된 쇼핑 iframe 내부 HTML만으로 정확한 모든 부모 ID를 알 수 없어 일부 추정 선택자를 사용합니다. 광고 숨김은 네트워크 차단이 아닙니다. 사이트가 변경되면 선택자 수정이 필요할 수 있습니다.

## 선택적 광고 숨김 정책
- 기본 ON: 광고 서비스 바로가기(`.link_service` 내부 `.service_ad`/`.ico_ad`), 롤링보드(`.gfa_rollingboard`), 지정된 이미지 배너(`.banner_ad_wrapper` 안의 `tivan.naver.com/gc/` 이미지 링크), 상단 프로모션(`gfdTopimgWrapper`)을 숨깁니다. 하단 광고 영역은 보호 또는 미확인 프레임이 없을 때 접습니다.
- 유지: `#ad-element.timeboard_basic`, `a.link_timeboard` 및 타임보드를 포함한 프레임. 기존의 `#ad-element`, `#gfp_sf_align`, `iframe[title="AD"]` 전체 차단 규칙을 제거했습니다.
- 미확인 광고 프레임은 기본 표시합니다. 프레임이 확인되면 광고 유형에 따라 표시 상태를 갱신합니다. 광고 토글 OFF는 이 정책으로 숨긴 영역을 복원합니다.
- 광고 네트워크 요청, 클릭, 노출 집계 코드를 변경하거나 인위적 클릭/노출을 만들지 않습니다. CSS 숨김이 실제 광고 수익에 미치는 영향은 검증하지 않았습니다.
- 프레임 유형 확인을 위해 `*.naver.com`, `*.pstatic.net` 콘텐츠 스크립트 접근 범위를 추가했습니다. 스크립트는 네이버 메인/검색 최상위 페이지 및 그 하위 프레임에서만 활성화됩니다. 다른 출처/미확인 구조는 표시될 수 있으며 사용자 CSS가 타임보드를 숨기면 별도로 수정해야 합니다.

## 파일
- `icons/`: 제공받은 16/32/48/128px 아이콘 (PNG)
- `ARCHITECTURE.md`, `CODEX.md`, `THIRD_PARTY_NOTES.md`: 개발 및 유지보수 문서
- `manifest.json`: MV3 권한, 스크립트 등록
- `src/background.js`: 검색 탭 생성/정리, 결과 추출 및 사용자 CSS 주입
- `src/google-reader.js`: Google 일반 웹 결과 파서
- `src/content.js`, `src/content.css`: 네이버 화면에서 결과 표시, 숨김/복원
- `src/ad-policy.js`, `src/ad-policy.css`: 광고 유형 식별과 선택적 숨김
- `src/settings.js`: 기본 설정
- `src/popup.html`, `src/popup.css`, `src/popup.js`: 설정 화면

## 권한 및 개인정보
`storage`로 사용자 설정을 로컬에 저장합니다. `scripting`과 제한된 Naver/Google 호스트 권한으로 페이지 및 CSS를 처리합니다. 확장 자체는 별도 서버에 검색 기록을 전송하거나 보관하지 않습니다. 사용자가 추가한 CSS에 외부 URL이 포함될 경우 브라우저가 해당 URL을 요청할 수 있습니다.

## 검증과 제한
JavaScript 구문 및 manifest JSON 검사를 수행했습니다. 실제 로그인된 Chrome 환경에서 네이버와 Google 간 전체 동작은 검증하지 못했습니다. 개인 사용용 초판이며 사이트 HTML 및 구글 정책 변화에 영향을 받습니다. Google 서비스 이용 조건을 준수하는 범위에서 사용하세요.
