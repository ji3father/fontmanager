# Font Manager Client

Windows WPF 클라이언트 애플리케이션

## 요구사항

- .NET 8.0 SDK
- Windows 10 이상
- Visual Studio 2022 또는 Rider

## 설정

1. `MainWindow.xaml.cs` 파일에서 Google OAuth 설정:
   ```csharp
   string clientId = "YOUR_GOOGLE_CLIENT_ID";
   string clientSecret = "YOUR_GOOGLE_CLIENT_SECRET";
   ```

2. 서버 URL 설정 (Settings 탭)

## 빌드 및 실행

```bash
cd client/FontManagerClient
dotnet build
dotnet run
```

## 기능

- Google OAuth 인증
- 서버에서 폰트 목록 가져오기
- 사용자 폰트 디렉토리에 폰트 자동 설치
- 설치된 폰트 목록 표시
- 시스템 트레이 최소화
- 종료 시 확인 메시지

## 폰트 설치 위치

폰트는 다음 경로에 설치됩니다:
```
%LOCALAPPDATA%\Microsoft\Windows\Fonts
```