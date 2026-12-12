// 핑구리 네이티브 애드온 (Windows 전용, N-API)
//
// 게임 강제 종료와 롤 클라이언트 창 크기 조정에 필요한 Win32 API 를 부른다.
// League Akari(MIT, Copyright (c) 2026 Hanxven) 의 native/win32-x64/src/tools/tools.cc 를 바탕으로 했다.
//   - terminateForegroundGame(): League of Legends.exe 가 맨 앞 창일 때만 종료 (Akari terminateGameClient + IsProcessForeground)
//   - fixLeagueClientWindow(zoom, width, height): FixWindowMethodA 와 같은 계산.
//     다만 같은 이름의 숨은 RCLIENT 창이 있을 수 있어서 LeagueClientUx.exe 의 보이는 RCLIENT 창을 먼저 찾는다.
//   - isGameForeground(): 게임 창이 맨 앞인지
//   - sendKey(vk, down) / sendString(text): 게임 채팅 보내기용 키 입력 (Akari 의 nativeInput 과 같은 SendInput)
//
// N-API 만 쓰므로 Electron 버전을 올려도 다시 빌드할 필요가 없다.

#include <windows.h>
#include <tlhelp32.h>
#include <node_api.h>

#include <string>
#include <vector>

// ocr.cc
napi_value OcrRegions(napi_env env, napi_callback_info info);
napi_value CaptureScreen(napi_env env, napi_callback_info info);
napi_value CaptureAsync(napi_env env, napi_callback_info info);
napi_value OcrImage(napi_env env, napi_callback_info info);

namespace {

std::vector<DWORD> PidsByName(const wchar_t* exe) {
  std::vector<DWORD> pids;
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  if (snap == INVALID_HANDLE_VALUE) return pids;
  PROCESSENTRY32W pe{};
  pe.dwSize = sizeof(pe);
  if (Process32FirstW(snap, &pe)) {
    do {
      if (_wcsicmp(pe.szExeFile, exe) == 0) pids.push_back(pe.th32ProcessID);
    } while (Process32NextW(snap, &pe));
  }
  CloseHandle(snap);
  return pids;
}

DWORD ForegroundPid() {
  HWND fg = GetForegroundWindow();
  if (!fg) return 0;
  DWORD pid = 0;
  GetWindowThreadProcessId(fg, &pid);
  return pid;
}

struct FindCtx {
  std::vector<DWORD> pids;
  HWND found = nullptr;
};

BOOL CALLBACK FindClientWindow(HWND hwnd, LPARAM lp) {
  auto* ctx = reinterpret_cast<FindCtx*>(lp);
  if (!IsWindowVisible(hwnd)) return TRUE;
  wchar_t cls[64] = {};
  GetClassNameW(hwnd, cls, 64);
  if (wcscmp(cls, L"RCLIENT") != 0) return TRUE;
  DWORD pid = 0;
  GetWindowThreadProcessId(hwnd, &pid);
  for (DWORD p : ctx->pids) {
    if (p == pid) {
      ctx->found = hwnd;
      return FALSE;
    }
  }
  return TRUE;
}

HWND LeagueClientWindow() {
  FindCtx ctx;
  ctx.pids = PidsByName(L"LeagueClientUx.exe");
  if (!ctx.pids.empty()) EnumWindows(FindClientWindow, reinterpret_cast<LPARAM>(&ctx));
  if (ctx.found) return ctx.found;
  return FindWindowW(L"RCLIENT", L"League of Legends");
}

napi_value MakeBool(napi_env env, bool v) {
  napi_value r;
  napi_get_boolean(env, v, &r);
  return r;
}

napi_value MakeString(napi_env env, const char* s) {
  napi_value r;
  napi_create_string_utf8(env, s, NAPI_AUTO_LENGTH, &r);
  return r;
}

// terminateForegroundGame(): boolean
napi_value TerminateForegroundGame(napi_env env, napi_callback_info) {
  DWORD fg = ForegroundPid();
  bool killed = false;
  for (DWORD pid : PidsByName(L"League of Legends.exe")) {
    if (pid != fg) continue;
    HANDLE h = OpenProcess(PROCESS_TERMINATE, FALSE, pid);
    if (!h) continue;
    if (TerminateProcess(h, 0)) killed = true;
    CloseHandle(h);
  }
  return MakeBool(env, killed);
}

// isGameForeground(): boolean
napi_value IsGameForeground(napi_env env, napi_callback_info) {
  DWORD fg = ForegroundPid();
  for (DWORD pid : PidsByName(L"League of Legends.exe")) {
    if (pid == fg) return MakeBool(env, true);
  }
  return MakeBool(env, false);
}

// sendKey(vk: number, down: boolean): boolean
// 가상 키와 스캔 코드를 함께 보낸다 (게임이 스캔 코드로 읽는 경우가 있어서).
napi_value SendKey(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc < 2) {
    napi_throw_type_error(env, nullptr, "vk, down 이 필요합니다");
    return nullptr;
  }
  uint32_t vk = 0;
  bool down = true;
  napi_get_value_uint32(env, argv[0], &vk);
  napi_get_value_bool(env, argv[1], &down);
  INPUT in{};
  in.type = INPUT_KEYBOARD;
  in.ki.wVk = static_cast<WORD>(vk);
  in.ki.wScan = static_cast<WORD>(MapVirtualKeyW(vk, MAPVK_VK_TO_VSC));
  in.ki.dwFlags = down ? 0 : KEYEVENTF_KEYUP;
  return MakeBool(env, SendInput(1, &in, sizeof(INPUT)) == 1);
}

// sendString(text: string): boolean
// 글자마다 유니코드 키 입력(KEYEVENTF_UNICODE)으로 보낸다. 한글·이모지(서로게이트 쌍)도 그대로 들어간다.
napi_value SendString(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc < 1) {
    napi_throw_type_error(env, nullptr, "text 가 필요합니다");
    return nullptr;
  }
  size_t len = 0;
  napi_get_value_string_utf16(env, argv[0], nullptr, 0, &len);
  std::u16string text(len + 1, u'\0'); // 끝의 널 문자 자리까지
  napi_get_value_string_utf16(env, argv[0], text.data(), len + 1, &len);
  text.resize(len);
  std::vector<INPUT> inputs;
  inputs.reserve(len * 2);
  for (char16_t ch : text) {
    INPUT d{};
    d.type = INPUT_KEYBOARD;
    d.ki.wScan = static_cast<WORD>(ch);
    d.ki.dwFlags = KEYEVENTF_UNICODE;
    INPUT u = d;
    u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
    inputs.push_back(d);
    inputs.push_back(u);
  }
  if (inputs.empty()) return MakeBool(env, true);
  UINT sent = SendInput(static_cast<UINT>(inputs.size()), inputs.data(), sizeof(INPUT));
  return MakeBool(env, sent == inputs.size());
}

// fixLeagueClientWindow(zoom: number, width: number, height: number): 'ok' | 'no-window' | 'error'
napi_value FixLeagueClientWindow(napi_env env, napi_callback_info info) {
  size_t argc = 3;
  napi_value argv[3];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  if (argc < 3) {
    napi_throw_type_error(env, nullptr, "zoom, width, height 가 필요합니다");
    return nullptr;
  }
  double zoom = 1, baseW = 1280, baseH = 720;
  napi_get_value_double(env, argv[0], &zoom);
  napi_get_value_double(env, argv[1], &baseW);
  napi_get_value_double(env, argv[2], &baseH);
  if (zoom <= 0) return MakeString(env, "error");

  HWND main = LeagueClientWindow();
  HWND cef = main ? FindWindowExW(main, nullptr, L"CefBrowserWindow", nullptr) : nullptr;
  if (!main || !cef) return MakeString(env, "no-window");

  int sw = GetSystemMetrics(SM_CXSCREEN);
  int sh = GetSystemMetrics(SM_CYSCREEN);
  int w = static_cast<int>(baseW * zoom);
  int h = static_cast<int>(baseH * zoom);

  BOOL a = SetWindowPos(main, HWND_TOP, (sw - w) / 2, (sh - h) / 2, w, h, SWP_NOZORDER);
  BOOL b = SetWindowPos(cef, HWND_TOP, 0, 0, w, h, SWP_NOZORDER);
  return MakeString(env, a && b ? "ok" : "error");
}

napi_value Init(napi_env env, napi_value exports) {
  napi_property_descriptor props[] = {
      {"terminateForegroundGame", nullptr, TerminateForegroundGame, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"fixLeagueClientWindow", nullptr, FixLeagueClientWindow, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"isGameForeground", nullptr, IsGameForeground, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"sendKey", nullptr, SendKey, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"sendString", nullptr, SendString, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"ocrRegions", nullptr, OcrRegions, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"capture", nullptr, CaptureScreen, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"captureAsync", nullptr, CaptureAsync, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"ocrImage", nullptr, OcrImage, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

}  // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
