# Font Manager Server

Node.js + Express 기반 폰트 관리 서버

## 요구사항

- Node.js 20 LTS
- PostgreSQL 15+
- Docker & Docker Compose (선택사항)

## 설정

1. `.env` 파일 생성:
   ```bash
   cp .env.example .env
   ```

2. `.env` 파일에서 다음 값 설정:
   - `GOOGLE_CLIENT_ID`: Google OAuth Client ID
   - `GOOGLE_CLIENT_SECRET`: Google OAuth Client Secret
   - `SESSION_SECRET`: 랜덤 문자열
   - `JWT_SECRET`: 랜덤 문자열
   - 데이터베이스 설정

## 로컬 실행

```bash
# 의존성 설치
npm install

# 개발 모드 실행
npm run dev

# 프로덕션 모드 실행
npm start
```

## Docker로 실행

```bash
# 환경변수 설정
export GOOGLE_CLIENT_ID=your_client_id
export GOOGLE_CLIENT_SECRET=your_client_secret
export SESSION_SECRET=your_session_secret
export JWT_SECRET=your_jwt_secret
export GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback

# Docker Compose 실행
docker-compose up -d
```

## API 엔드포인트

### 인증
- `GET /auth/google` - Google OAuth 로그인 시작
- `GET /auth/google/callback` - Google OAuth 콜백
- `GET /auth/logout` - 로그아웃
- `GET /auth/me` - 현재 사용자 정보

### 폰트 관리
- `GET /api/fonts` - 폰트 목록 조회
- `GET /api/fonts/:id` - 폰트 상세 정보
- `POST /api/fonts` - 폰트 업로드
- `GET /api/fonts/:id/download` - 폰트 다운로드
- `DELETE /api/fonts/:id` - 폰트 삭제

## 폰트 파일 관리

폰트 파일은 `./fonts` 디렉토리에 저장되며, 10분 간격으로 자동 동기화됩니다.

## 데이터베이스

PostgreSQL을 사용하며, 다음 테이블이 생성됩니다:
- `users`: 사용자 정보
- `fonts`: 폰트 메타데이터