# NaverRefresher — 개발 작업 지침

- 확장프로그램 이름 `NaverRefresher`, 현재 버전 `1.1216.2026`, Manifest V3 유지. 버전 변경은 요청 시 수행.
- 실행 파일은 `src/`, 아이콘은 `icons/`, manifest와 문서는 루트에 유지.
- 파일 이동 시 manifest, HTML의 상대 경로, `importScripts` 경로를 함께 검토.
- 기존 네이버 UI를 보존하고, 검색 결과 제공자를 명확히 표시한다.
- 기본 숨김 기능은 개별적으로 되돌릴 수 있어야 한다. 사용자 CSS의 저장, 삭제, 비활성화를 유지한다.
- 필요한 호스트 권한만 사용하며 검색어를 별도 서버로 보내지 않는다. CAPTCHA를 자동 우회하지 않는다.
- 검증: `node --check src/*.js` 대신 각 JS 파일에 대해 개별 `node --check` 실행, manifest 경로/아이콘 크기 확인, Chrome에서 수동 설치 및 검색·토글·CSS 복원 확인.
- 검증하지 않은 실제 사이트 동작을 완료했다고 표시하지 않는다.

- 광고 정책: 타임보드(`.timeboard_basic`, `.link_timeboard`)와 미확인 광고 프레임은 기본 유지한다. 전체 광고 ID/iframe/이미지 호스트에 대한 포괄적 숨김을 다시 추가하지 않는다.
