/**
 * 클라이언트 도구: 게임 강제 종료 단축키, 게임 설정 잠금, 롤 클라이언트 창 크기 조정.
 * League Akari(MIT, Hanxven)의 game-client / league-client 기능을 옮겼다.
 * Akari 는 C++ 애드온으로 Win32 API 를 부르지만, 핑구리는 PowerShell 의 Add-Type 으로 같은 API 를 부른다.
 */
import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import { resolve, join } from 'path'
import { globalShortcut } from 'electron'
import * as lcu from './lcu'

function ps(script: string, timeout = 15000): Promise<string> {
  return new Promise((done, fail) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { windowsHide: true, timeout, encoding: 'utf8' },
      (err, stdout, stderr) => (err ? fail(new Error(stderr.trim() || err.message)) : done(stdout.trim()))
    )
  })
}

const WIN32 = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class PgWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowW(string c, string n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowExW(IntPtr p, IntPtr a, string c, string n);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
}
"@
`

// ---- 게임 강제 종료 ----
// 게임(League of Legends.exe)이 앞에 떠 있을 때만 끝낸다. (Akari 와 같음)
export async function terminateGame(): Promise<boolean> {
  const out = await ps(
    WIN32 +
      `$fg = [PgWin]::GetForegroundWindow(); $pid0 = 0; [void][PgWin]::GetWindowThreadProcessId($fg, [ref]$pid0)
$p = Get-Process -Name 'League of Legends' -ErrorAction SilentlyContinue | Where-Object { $_.Id -eq $pid0 }
if ($p) { Stop-Process -Id $p.Id -Force; 'killed' } else { 'skip' }`
  ).catch(() => 'error')
  return out === 'killed'
}

export interface TerminateSettings {
  enabled: boolean
  shortcut: string | null // Electron accelerator (예: Ctrl+Shift+F12)
}

let registered: string | null = null

/** 단축키를 다시 등록한다. 등록하지 못하면(다른 프로그램이 쓰는 중 등) false. */
export function configureTerminate(s: TerminateSettings): boolean {
  if (registered) {
    globalShortcut.unregister(registered)
    registered = null
  }
  if (!s.enabled || !s.shortcut) return true
  try {
    const ok = globalShortcut.register(s.shortcut, () => void terminateGame())
    if (ok) registered = s.shortcut
    return ok
  } catch {
    return false
  }
}

// ---- 게임 설정 잠금 ----
// PersistedSettings.json 을 읽기 전용으로 만들어 게임 안에서 바꾼 설정이 덮어쓰지 못하게 한다.
async function settingsFile(): Promise<string> {
  const root = await lcu.get<string>('/data-store/v1/install-dir')
  if (!root) throw new Error('not-connected')
  const region = await lcu.get<Record<string, unknown>>('/riotclient/region-locale')
  const dir = region?.region === 'TENCENT' ? resolve(root, '..', 'Game', 'Config') : resolve(root, 'Config')
  return join(dir, 'PersistedSettings.json')
}

export async function getSettingsLock(): Promise<boolean | null> {
  try {
    const st = await fs.stat(await settingsFile())
    return !(st.mode & 0o222)
  } catch {
    return null // 클라이언트가 꺼져 있거나 파일이 없음
  }
}

export async function setSettingsLock(locked: boolean): Promise<boolean | null> {
  try {
    await fs.chmod(await settingsFile(), locked ? 0o444 : 0o644)
  } catch {
    /* 아래에서 실제 상태를 돌려준다 */
  }
  return getSettingsLock()
}

// ---- 클라이언트 창 크기 조정 (FixLCUWindow) ----
// 같은 이름의 RCLIENT 창이 여럿일 수 있어서(숨은 창), LeagueClientUx 프로세스의 주 창을 먼저 쓴다.
// 클라이언트 확대 비율(zoom-scale)을 곱한 크기로 RCLIENT 창과 그 안의 CefBrowserWindow 를 맞추고 화면 가운데에 둔다.
export async function fixWindow(width: number, height: number): Promise<'ok' | 'not-connected' | 'no-window' | 'error'> {
  const zoom = await lcu.get<number>('/riotclient/zoom-scale')
  if (typeof zoom !== 'number' || zoom <= 0) return 'not-connected'
  const w = Math.round(width * zoom)
  const h = Math.round(height * zoom)
  const out = await ps(
    WIN32 +
      `$main = [IntPtr]::Zero
$ux = Get-Process -Name 'LeagueClientUx' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
if ($ux) { $main = $ux.MainWindowHandle }
if ($main -eq [IntPtr]::Zero) { $main = [PgWin]::FindWindowW('RCLIENT', 'League of Legends') }
$cef = [PgWin]::FindWindowExW($main, [IntPtr]::Zero, 'CefBrowserWindow', [NullString]::Value)
if ($main -eq [IntPtr]::Zero -or $cef -eq [IntPtr]::Zero) { 'no-window'; exit }
$sw = [PgWin]::GetSystemMetrics(0); $sh = [PgWin]::GetSystemMetrics(1)
[void][PgWin]::SetWindowPos($main, [IntPtr]::Zero, [int](($sw - ${w}) / 2), [int](($sh - ${h}) / 2), ${w}, ${h}, 4)
[void][PgWin]::SetWindowPos($cef, [IntPtr]::Zero, 0, 0, ${w}, ${h}, 4)
'ok'`
  ).catch(() => 'error')
  return out === 'ok' || out === 'no-window' ? out : 'error'
}
