# 개발 업무일지 자동화 설정 가이드

## 전체 구조

```
📦 GitHub Private Repos (push)
        ↓
⏰ Cloudflare Worker (매일 밤 9시 KST 자동 실행)
   - GitHub API로 오늘 커밋 수집
   - 프로젝트별/카테고리별 정리
        ↓
📝 Notion "개발 업무일지" DB에 저장
📱 텔레그램으로 알림 (선택사항)
```

### 추적 대상 레포지토리
- jmsolution350-MR/MomNote
- jmsolution350-MR/momnote-v2
- jmsolution350-MR/ultraSound-release-temp

---

## 1단계: GitHub Personal Access Token 발급

1. https://github.com/settings/tokens?type=beta 접속 (Fine-grained tokens)
2. "Generate new token" 클릭
3. 설정:
   - **Token name**: `devlog-worker`
   - **Expiration**: 원하는 기간 (최대 1년, 만료되면 재발급)
   - **Resource owner**: `jmsolution350-MR` (조직 선택)
   - **Repository access**: "Only select repositories" → 3개 repo 선택
   - **Permissions**: Repository permissions → **Contents**: Read-only
4. "Generate token" 클릭 → 토큰 복사해두기

> ⚠️ Classic token을 사용할 경우: `repo` 스코프만 체크하면 됩니다.

---

## 2단계: Notion 설정

### 2-1. Integration 생성 (가계부 봇과 같은 Integration 재사용 가능)
이미 가계부 봇용 Integration을 만들었다면 같은 API Key를 사용해도 됩니다.

### 2-2. 개발 업무일지 데이터베이스 생성
Notion에서 새 페이지 → 데이터베이스(표) 추가 후 아래 속성을 만들어주세요:

| 속성 이름 | 타입 | 비고 |
|-----------|------|------|
| `날짜` | Date | |
| `커밋수` | Number | 숫자 형식 |
| `프로젝트` | Multi-select | MomNote, momnote-v2, ultraSound |
| `카테고리` | Multi-select | 기능 추가, 버그 수정, 문서, 리팩터링 등 (자동 생성됨) |

> 기본 "이름(Name/제목)" 속성은 그대로 두세요.

### 2-3. Integration 연결
데이터베이스 페이지 → `···` → "연결 추가" → Integration 선택

### 2-4. 데이터베이스 ID 확인
URL에서 추출:
```
https://www.notion.so/워크스페이스/xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx?v=...
                                 ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
                                 이 부분이 Database ID
```

---

## 3단계: 배포

```bash
cd devlog-worker
npm install
npx wrangler login
```

### 시크릿 설정
```bash
npx wrangler secret put GITHUB_TOKEN
# → GitHub PAT 붙여넣기

npx wrangler secret put NOTION_API_KEY
# → Notion API 키 붙여넣기

npx wrangler secret put NOTION_DEVLOG_DB_ID
# → Notion 데이터베이스 ID 붙여넣기

# 텔레그램 알림 (선택사항 - 가계부 봇과 같은 토큰 사용 가능)
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
```

### 배포
```bash
npm run deploy
```

---

## 4단계: 확인

### 수동 실행 테스트
배포 후 나오는 Worker URL로 테스트:
```
https://devlog-worker.사용자.workers.dev/run
```

### 특정 날짜 실행
```
https://devlog-worker.사용자.workers.dev/run?date=2026-04-01
```

### 과거 데이터 한번에 채우기
```
https://devlog-worker.사용자.workers.dev/run-range?start=2026-03-01&end=2026-03-31
```

---

## 자동 실행

배포하면 **매일 밤 9시(KST)** 에 자동으로 실행됩니다.
Cron 스케줄은 `wrangler.toml`에서 변경 가능:

```toml
[triggers]
crons = ["0 12 * * *"]  # UTC 12:00 = KST 21:00
```

---

## Notion 대시보드 팁

데이터베이스에 다음 뷰를 추가하면 좋습니다:

1. **달력 뷰** - 날짜별 작업 한눈에 보기
2. **갤러리 뷰** - 일일 요약 카드 형태
3. **차트** - 주간/월간 커밋 추이
4. **필터 뷰** - 프로젝트별, 카테고리별 필터
