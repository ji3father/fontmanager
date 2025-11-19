# Font Manager

폰트를 관리하는 클라이언트-서버 시스템

## 개요

Font Manager는 조직 내 폰트 파일을 중앙 집중식으로 관리하고, Windows 클라이언트에 자동으로 배포하는 시스템입니다. 서버에서 사용자 계정을 관리하며, 클라이언트는 서버 계정으로 로그인하여 폰트를 자동으로 동기화합니다.

## 시스템 구성

### 서버 (Node.js + React)
- **역할**: 폰트 파일 저장, REST API 제공, 웹 관리 인터페이스
- **기술 스택**:
  - Backend: Node.js + Express.js 5
  - Frontend: React
  - Database: PostgreSQL (Sequelize ORM)
  - 인증: JWT 토큰 기반 사용자 인증
- **주요 기능**:
  - 사용자 관리 (목록, 등록, 수정, 삭제)
  - 폰트 파일 업로드 및 다운로드 (TTF, OTF, WOFF, WOFF2)
  - 10분 간격 자동 파일 감지 (chokidar + node-cron)
  - 웹 기반 폰트 관리 화면
  - 폰트 미리보기 기능 (ModalDialog: 알파벳, 숫자, 한글 샘플)
- **기본 관리자 계정**:
  - ID: `fontadmin`
  - Password: `vhsxmaoslwj`

### 클라이언트 (C# WPF)
- **역할**: 폰트 자동 동기화 및 사용자 컴퓨터에 설치
- **기술 스택**:
  - .NET 8 (WPF)
  - Win32 API (AddFontResourceEx)
- **주요 기능**:
  - 서버 계정 로그인 (자동 로그인 옵션)
  - 서버와 자동 동기화
  - 사용자 폰트 폴더에 설치 (%LOCALAPPDATA%)
  - 설치된 폰트 목록과 설치일 표시
  - 시스템 트레이 최소화
  - 종료 시 확인 메시지

## 프로젝트 구조

```
fontmanager/
├── server/                    # Node.js 서버
│   ├── src/
│   │   ├── app.js            # 애플리케이션 진입점
│   │   ├── config/
│   │   │   ├── database.js   # Sequelize 설정
│   │   │   └── passport.js   # Google OAuth 설정
│   │   ├── models/
│   │   │   ├── User.js       # 사용자 모델
│   │   │   └── Font.js       # 폰트 모델
│   │   ├── routes/
│   │   │   ├── auth.js       # 인증 라우트
│   │   │   └── fonts.js      # 폰트 API 라우트
│   │   ├── services/
│   │   │   └── fontWatcher.js # 파일 감시 서비스
│   │   └── middleware/
│   │       └── auth.js       # JWT 인증 미들웨어
│   ├── public/               # 웹 UI 정적 파일
│   │   ├── index.html
│   │   ├── css/
│   │   └── js/
│   ├── fonts/                # 폰트 파일 저장 디렉토리
│   ├── package.json
│   └── .env.example
│
└── client/                   # C# WPF 클라이언트
    └── FontManagerClient/
        ├── Services/
        │   ├── AuthService.cs      # OAuth 인증 서비스
        │   ├── FontService.cs      # 폰트 API 클라이언트
        │   └── FontInstaller.cs    # 폰트 설치 로직
        ├── MainWindow.xaml         # 메인 UI
        ├── LoginWindow.xaml        # 로그인 UI
        └── FontManagerClient.csproj
```

## 주요 기능

### 서버 기능

#### 1. 사용자 관리
- **사용자 목록**: 등록된 사용자 조회
- **사용자 등록**: 새로운 사용자 계정 생성
- **사용자 수정**: 사용자 정보 변경
- **사용자 삭제**: 사용자 계정 삭제
- **로그인/로그아웃**: JWT 기반 인증

#### 2. 폰트 관리
- **폰트 목록**: 등록된 폰트 정보 표시
  - 순번, 폰트명, 지원 포맷, 등록일, 등록자
  - 미리보기 버튼 (Modal Dialog)
  - 삭제 기능
- **폰트 등록**: 폰트 파일 업로드 (TTF, OTF, WOFF, WOFF2)
- **폰트 미리보기**: 알파벳, 숫자, 한글 샘플 표시
- **폰트 다운로드**: 클라이언트에서 파일 다운로드

#### 3. 파일 감시 시스템
- 실시간 파일 변경 감지 (chokidar)
- 10분 간격 스케줄 동기화 (node-cron)
- 파일 시스템과 DB 자동 동기화

#### 4. API 엔드포인트

**인증**
- `POST /auth/login` - 로그인
- `POST /auth/logout` - 로그아웃
- `GET /auth/me` - 현재 사용자 정보

**사용자 관리**
- `GET /api/users` - 사용자 목록 조회
- `POST /api/users` - 사용자 등록
- `PUT /api/users/:id` - 사용자 수정
- `DELETE /api/users/:id` - 사용자 삭제

**폰트 관리**
- `GET /api/fonts` - 폰트 목록 조회
- `POST /api/fonts` - 폰트 업로드 (multipart/form-data)
- `GET /api/fonts/:id` - 폰트 상세 정보
- `GET /api/fonts/:id/download` - 폰트 파일 다운로드
- `DELETE /api/fonts/:id` - 폰트 삭제

### 클라이언트 기능

- **서버 계정 로그인**: ID/Password 입력
- **자동 로그인**: 인증 정보 저장하여 자동 로그인
- **폰트 동기화**: 서버 폰트 목록과 로컬 폰트 비교
- **자동 설치**: 미설치 폰트 자동 다운로드 및 설치
- **사용자 폴더 설치**: 관리자 권한 불필요 (%LOCALAPPDATA%)
- **폰트 목록 표시**: 설치된 폰트와 설치일 표시
- **시스템 트레이**: 최소화 시 트레이에 표시
- **종료 확인**: 프로그램 종료 시 경고 메시지

## 설치 및 실행

### 서버

#### 1. 환경 설정

```bash
cd server
npm install
cp .env.example .env
```

#### 2. .env 파일 설정

```env
PORT=3000
NODE_ENV=development

# PostgreSQL 설정
DB_HOST=localhost
DB_PORT=5432
DB_NAME=fontmanager
DB_USER=postgres
DB_PASSWORD=postgres

# 세션 및 JWT 비밀키
SESSION_SECRET=your_session_secret_here
JWT_SECRET=your_jwt_secret_here
JWT_EXPIRE=7d

# 폰트 저장 경로
FONTS_DIR=./fonts
```

#### 3. 데이터베이스 준비

```bash
# PostgreSQL 설치 후
createdb fontmanager
```

**기본 관리자 계정**이 자동으로 생성됩니다:
- ID: `fontadmin`
- Password: `vhsxmaoslwj`

#### 4. 서버 실행

```bash
# 개발 모드
npm run dev

# 프로덕션 모드
npm start
```

서버는 `http://localhost:3000`에서 실행됩니다.

### 클라이언트

#### 1. 빌드 환경
- Visual Studio 2022 또는 Rider
- .NET 8 SDK

#### 2. 빌드 및 실행

```bash
cd client/FontManagerClient
dotnet restore
dotnet build
dotnet run
```

또는 Visual Studio에서 `FontManagerClient.sln` 열기 후 F5

## 사용 방법

### 웹 관리 화면

1. 브라우저에서 `http://localhost:3000` 접속
2. 기본 관리자 계정으로 로그인:
   - ID: `fontadmin`
   - Password: `vhsxmaoslwj`
3. **사용자 관리**:
   - 사용자 목록 조회
   - 새 사용자 등록
   - 사용자 정보 수정/삭제
4. **폰트 관리**:
   - 폰트 목록 조회 (순번, 폰트명, 포맷, 등록일, 등록자)
   - 폰트 파일 업로드
   - 폰트 미리보기 (알파벳, 숫자, 한글 샘플)
   - 폰트 삭제

### Windows 클라이언트

1. 클라이언트 프로그램 실행
2. 서버 URL 입력 (기본값: `http://localhost:3000`)
3. 서버에서 생성한 계정으로 로그인 (ID/Password)
4. (선택) 자동 로그인 체크박스 활성화
5. Sync 버튼 클릭하여 폰트 자동 다운로드 및 설치
6. 설치된 폰트 목록과 설치일 확인
7. 최소화 시 시스템 트레이에 표시
8. 종료 시 확인 메시지 표시

## 배포

### 서버 배포

```bash
# Nginx 리버스 프록시 설정 예시
server {
    listen 80;
    server_name fonts.barunn.net;

    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### 클라이언트 배포

- ClickOnce 배포 또는 MSIX 패키징 권장
- 자동 업데이트 기능 구현 가능

## 보안 고려사항

- 사용자 인증: 서버에서 관리하는 계정 시스템 (ID/Password)
- JWT 토큰 기반 API 인증
- 비밀번호 암호화: bcrypt 사용
- 파일 업로드 시 확장자 검증 (TTF, OTF, WOFF, WOFF2만 허용)
- 파일 크기 제한 (50MB)
- HTTPS 사용 권장
- 기본 관리자 비밀번호 변경 권장

## 요구사항

### 서버
- Node.js 20 LTS 이상
- PostgreSQL 15 이상
- 최소 2GB RAM
- 50GB 이상 스토리지

### 클라이언트
- Windows 10/11
- .NET 8 Runtime
- 인터넷 연결

## 라이선스

폰트 파일의 라이선스를 준수하여 배포할 것