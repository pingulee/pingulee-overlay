; pinglee 설치 프로그램 (Inno Setup 6)
; 빌드: powershell -File installer\build_installer.ps1  (먼저 PyInstaller로 dist\pinglee 폴더를 만든다)
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif

[Setup]
AppId={{8CC72E95-B1CE-43BC-AFDE-4FB9BCDBEC17}
AppName=pinglee
AppVersion={#AppVersion}
AppVerName=pinglee {#AppVersion}
AppPublisher=pingulee
AppPublisherURL=https://github.com/pingulee/pingulee-overlay
AppSupportURL=https://github.com/pingulee/pingulee-overlay/issues
DefaultDirName={autopf}\pinglee
DefaultGroupName=pinglee
; 기본 경로는 있지만 사용자가 설치 위치를 바꿀 수 있게 항상 경로 선택 페이지를 보여준다.
DisableDirPage=no
DisableProgramGroupPage=yes
AllowNoIcons=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=pinglee-setup
SetupIconFile=..\assets\pingulee.ico
UninstallDisplayIcon={app}\pinglee.exe
UninstallDisplayName=pinglee
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=force
RestartApplications=no
; 설치 언어는 사용자 컴퓨터 언어에 맞춰 자동 선택하고, 맞는 게 없으면 기본(첫 항목)인 영어를 쓴다. 언어 선택 창은 띄우지 않는다.
ShowLanguageDialog=no
LanguageDetectionMethod=uilanguage

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; 예전 버전을 다시 설치할 때 남은 파일이 섞이지 않게 앱 폴더의 내부 파일을 비운다.
Type: filesandordirs; Name: "{app}\_internal"
; 설치 프로그램 이전 방식(exe 하나를 사용자 폴더에 복사)으로 깔린 파일을 지운다.
Type: files; Name: "{localappdata}\Programs\pinglee\pinglee.exe"
Type: dirifempty; Name: "{localappdata}\Programs\pinglee"
Type: files; Name: "{userdesktop}\pinglee.exe"

[Files]
Source: "..\dist\pinglee\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\pinglee"; Filename: "{app}\pinglee.exe"
Name: "{autodesktop}\pinglee"; Filename: "{app}\pinglee.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\pinglee.exe"; Description: "{cm:LaunchProgram,pinglee}"; Flags: nowait postinstall skipifsilent runasoriginaluser

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /IM pinglee.exe"; Flags: runhidden; RunOnceId: "StopPinglee"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
procedure StopRunning();
var
  Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM pinglee.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopRunning();
  Sleep(800);
  Result := '';
end;
