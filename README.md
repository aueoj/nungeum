# 눈금

개발 서버 화면을 피그마 값으로 읽는 디자인 QA 스킬이에요.

화면을 눈으로 훑는 대신, 사이트를 피그마 프레임과 같은 폭으로 띄워 글자와 섹션의 계산된 값을 읽고 피그마 레이어 값과 맞대요. 결과는 개발자와 디자이너가 바로 나눠 볼 수 있는 보고서로 나와요.

- 글꼴, 크기, 굵기, 행간, 자간, 색, 섹션 순서와 높이 비교
- 섹션별로 피그마와 사이트를 나란히 붙인 이미지
- 개발 이슈와 "시안에서 확인할 것"을 따로 정리
- 선택: UX 라이팅 가이드 기준 카피 점검, QA 시트 항목별 결과

[Claude Code](https://claude.com/claude-code)에서 쓰는 스킬이에요.

## 준비

| 필요한 것 | 설명 |
|---|---|
| Claude Code | 스킬을 실행해요 |
| Figma MCP | Claude Code에 피그마 공식 MCP를 연결해 주세요. 피그마 파일을 읽을 권한이 있어야 해요 |
| Node 18 이상 + Playwright | 사이트를 띄워 값을 재요 |
| Python 3 + Pillow | 나란히 보기 이미지를 만들어요 |

```bash
npm i playwright && npx playwright install chromium
```

```bash
pip install pillow
```

## 설치

```bash
git clone https://github.com/aueoj/nungeum.git
```

macOS, Linux

```bash
mkdir -p ~/.claude/skills && cp -r nungeum/skills/nungeum ~/.claude/skills/
```

Windows PowerShell (한 줄씩 실행)

```powershell
New-Item -ItemType Directory -Force "$HOME\.claude\skills" | Out-Null
```

```powershell
Copy-Item -Recurse -Force .\nungeum\skills\nungeum "$HOME\.claude\skills\"
```

Windows에서는 `python3` 대신 `python`으로 실행돼요. Claude Code가 알아서 맞춰 쓰지만, 직접 실행할 때는 바꿔 주세요.

## 사용

Claude Code에서 사이트 주소와 피그마 링크를 함께 주세요.

```
/nungeum https://dev.example.com https://www.figma.com/design/<fileKey>/<이름>?node-id=1-2
```

"이 사이트 피그마랑 비교해줘"처럼 말해도 돼요. 시작할 때 비교할 폭, 보고서 형태, 카피 점검 여부를 한 번에 묻고 그 뒤로는 끝까지 진행해요.

## 들어 있는 것

```
skills/nungeum/
  SKILL.md                     절차와 자주 틀리는 것
  scripts/scrape.js            폭별로 글자 스타일, 섹션 상자, 링크를 뽑고 전체 캡처
  scripts/sections.js          섹션마다 휠로 내려가 캡처 (스크롤 모션까지 실행)
  scripts/summarize.py         뽑은 값을 섹션별 표로 출력, 자간 % 변환
  scripts/compose.py           피그마와 사이트를 섹션 단위로 나란히 붙이기
  references/figma-extract.js  피그마 프레임의 글자 스타일과 배치를 읽는 use_figma 스크립트
  references/report.md         보고서 구성, 심각도 기준, 표기
```

스크립트는 따로 실행할 수도 있어요.

```bash
node skills/nungeum/scripts/scrape.js https://dev.example.com out 1440 768 320
```

## 크롬 확장 프로그램

Claude Code 없이 브라우저에서 바로 써 볼 수 있어요. 지금 보고 있는 탭을 피그마 프레임과 비교해 사이드 패널에 차이를 보여줘요.

- 글꼴, 크기, 굵기, 행간, 자간, 색이 다른 글자 목록
- 항목을 누르면 페이지에서 그 글자를 핑크 상자로 표시
- 피그마 시안을 페이지 위에 반투명으로 겹쳐 보기
- 결과를 마크다운으로 복사해 슬랙이나 노션에 붙여 넣기

### 설치

1. 이 저장소를 내려받거나 clone해요
2. 크롬 주소창에 `chrome://extensions`를 입력해요
3. 오른쪽 위 **개발자 모드**를 켜요
4. **압축해제된 확장 프로그램을 로드합니다**를 누르고 `extension` 폴더를 골라요
5. 툴바의 퍼즐 아이콘에서 눈금을 고정해 두면 편해요

### 사용

1. 눈금 아이콘을 누르면 사이드 패널이 열려요
2. 처음 한 번은 피그마 개인 토큰을 넣어요. 피그마 **Settings > Security > Personal access tokens**에서 만들고, 권한은 File content 읽기만 있으면 돼요. 토큰은 이 브라우저에만 저장되고 api.figma.com에만 보내요
3. 피그마에서 비교할 프레임을 선택하고 오른쪽 클릭 > **Copy link to selection**으로 링크를 복사해 붙여 넣어요
4. **이 화면과 비교하기**를 눌러요. 페이지를 끝까지 한 번 훑으며 재고, 원래 위치로 돌아와요

창 너비가 프레임과 다르면 알려줘요. 500px 이상 프레임은 버튼 하나로 창 너비를 맞추고, 모바일 프레임은 개발자 도구의 기기 툴바로 너비를 맞춘 뒤 다시 재면 돼요.

### 확장 프로그램의 한계

- 지금은 글자 스타일만 비교해요. 여백, 간격, 섹션 높이는 스킬 쪽 보고서에서 봐요
- 글자는 문구가 같은 것끼리 짝지어요. 문구가 다르게 들어간 데이터 영역은 "사이트에 없음"으로 나와요
- 한 글자 레이어 안에서 스타일이 섞여 있으면 첫 글자의 스타일로 비교해요
- 보안 설정(CSP)이 엄격한 사이트에서는 시안 겹쳐 보기가 막힐 수 있어요
- 비교 로직 테스트: `node --test extension/test/*.test.js`

## 한계

- canvas로 그린 글자는 값을 잴 수 없어요
- 로그인이 필요한 화면은 아직 지원하지 않아요
- 모집 기간처럼 서버 데이터를 바꿔야 보이는 상태는 직접 만들어야 확인할 수 있어요

## 라이선스

MIT
