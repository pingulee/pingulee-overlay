"""pinglee 메인: 게임 오버레이, 트레이 아이콘, 전적 창을 띄우고 게임 정보 스레드와 이어 준다."""
from __future__ import annotations

import sys

from PySide6.QtCore import QObject, Qt, QTimer, Signal, Slot
from PySide6.QtGui import QIcon
from PySide6.QtWidgets import QApplication, QMenu, QSystemTrayIcon

from data_source import DataSource
from i18n import tr
from paths import resource_root
from widget import OverlayWidget


class OverlayApp(QObject):
    """오버레이 위젯·타이머 엔진·트레이를 묶는다. 게임 정보는 별도 스레드에서 받아 UI 스레드로 넘긴다."""
    snapshot_received = Signal(dict)

    def __init__(self) -> None:
        super().__init__()
        self._last_snapshot: dict = {}
        self._update_info: dict = {'has_update': False}
        self.widget = OverlayWidget()
        self.widget.request_quit.connect(self._quit)
        self.widget.request_reload_data.connect(self._reload)
        self.widget.request_mark.connect(self._on_mark)
        self.widget.request_reset.connect(self._on_reset)
        self.widget.request_toggle_cosmic.connect(self._on_toggle_cosmic)
        self.widget.request_mark_item.connect(self._on_mark_item)
        self.widget.request_adjust.connect(self._on_adjust)
        self.snapshot_received.connect(self._apply_snapshot, Qt.QueuedConnection)
        self.data_source = DataSource(self.snapshot_received.emit)

        self.tray = QSystemTrayIcon()
        self.tray.setToolTip('pinglee')
        self.tray.activated.connect(self._on_tray_clicked)
        self.tray.messageClicked.connect(self._open_update_page)
        self._refresh_tray_menu()
        self.tray.show()

    # ---------- 트레이 ----------
    def _refresh_tray_menu(self) -> None:
        menu = QMenu()
        menu.addAction(tr('Open dashboard'), self._show)
        menu.addSeparator()
        # Discord 계정: 로그인 전에는 로그인, 후에는 이름과 로그아웃
        self._account_menu = menu.addMenu(tr('Account'))
        self._account_menu.aboutToShow.connect(self._fill_account_menu)
        # 앱 설정: 설정 화면과 같은 켜기/끄기
        self._settings_menu = menu.addMenu(tr('App Settings'))
        self._settings_menu.aboutToShow.connect(self._fill_settings_menu)
        menu.addSeparator()
        menu.addAction(tr('Reload'), self._reload)
        menu.addAction(tr('Check for updates'), self._check_updates)
        menu.addAction(tr('Quit pinglee'), self._quit)
        self.tray.setContextMenu(menu)
        self._tray_menu = menu

    TRAY_SETTINGS = (('autostart', 'Launch pingulee on startup'), ('hardware_acceleration', 'Enable hardware acceleration'),
                     ('animations', 'Enable animations'), ('minimize_to_tray', 'Minimize pingulee to tray'),
                     ('performance', 'Enable performance optimizations'), ('capture_protection', 'Hide overlay from capture'))

    def _fill_settings_menu(self) -> None:
        import app_settings
        menu = self._settings_menu
        menu.clear()
        for key, label in self.TRAY_SETTINGS:
            if key == 'autostart' and app_settings.launch_command():
                value = app_settings.autostart_registered()
            else:
                value = app_settings.get(key)
            action = menu.addAction(tr(label))
            action.setCheckable(True)
            action.setChecked(bool(value))
            action.toggled.connect(lambda checked, key=key: self._set_app_setting(key, checked))
        theme = menu.addMenu(tr('Theme'))
        for code, label in (('dark', 'Dark'), ('light', 'Light')):
            action = theme.addAction(tr(label))
            action.setCheckable(True)
            action.setChecked(app_settings.get('theme') == code)
            action.triggered.connect(lambda checked=False, code=code: self._set_choice('theme', code))
        language = menu.addMenu(tr('Language'))
        for code, label in app_settings.LANGUAGES:
            action = language.addAction(label)
            action.setCheckable(True)
            action.setChecked(app_settings.get('language') == code)
            action.triggered.connect(lambda checked=False, code=code: self._set_choice('language', code))

    def _settings_panel(self):
        window = getattr(self, 'dashboard', None)
        return getattr(window, 'settings_panel', None) if window is not None else None

    def _set_app_setting(self, key: str, value: bool) -> None:
        """설정 화면의 스위치와 똑같이 처리한다 (화면이 있으면 스위치를 움직여 같은 경로로)."""
        panel = self._settings_panel()
        switch = (getattr(panel, 'controls', {}) or {}).get(key) if panel is not None else None
        if switch is not None:
            switch.setChecked(value)
            return
        import app_settings
        app_settings.set(key, value)
        if key == 'hardware_acceleration':
            app_settings.restart()
        elif key == 'capture_protection':
            import capture_exclusion
            capture_exclusion.refresh_all()

    def _set_choice(self, key: str, code: str) -> None:
        import app_settings
        if app_settings.get(key) == code:
            return
        window = getattr(self, 'dashboard', None)
        if key == 'theme' and window is not None and hasattr(window, '_chrome'):
            window._chrome.change_theme(code)
        else:
            app_settings.set(key, code)
            panel = self._settings_panel()
            if key == 'language' and panel is not None:
                panel.apply_language()
            elif key == 'language' and window is not None and hasattr(window, 'retranslate'):
                window.retranslate()
        if key == 'language':
            self._refresh_tray_menu()

    def _fill_account_menu(self) -> None:
        import discord_auth
        menu = self._account_menu
        menu.clear()
        profile = discord_auth.load_profile()
        if profile:
            name = menu.addAction(profile['name'])
            name.setEnabled(False)
            menu.addAction(tr('Account - Settings'), lambda: self._open_account(False))
            menu.addAction(tr('Sign out'), self._sign_out)
        else:
            action = menu.addAction(tr('Sign in with Discord'), lambda: self._open_account(True))
            if not discord_auth.configured():
                action.setEnabled(False)
                action.setText(tr('Sign in with Discord') + ' (' + tr('Coming soon') + ')')

    def _open_account(self, sign_in: bool) -> None:
        window = getattr(self, 'dashboard', None)
        if window is None:
            return
        self._show()
        window.open_settings('account')
        panel = self._settings_panel()
        if sign_in and panel is not None and hasattr(panel, 'sign_in'):
            panel.sign_in()

    def _sign_out(self) -> None:
        panel = self._settings_panel()
        if panel is not None:
            panel.sign_out()
            return
        import app_settings
        import discord_auth
        discord_auth.sign_out()
        app_settings.restart()  # 다시 켜면 로그인 창부터

    def _on_tray_clicked(self, reason) -> None:
        if reason in (QSystemTrayIcon.Trigger, QSystemTrayIcon.DoubleClick):
            self._show()

    def _show(self) -> None:
        window = getattr(self, 'dashboard', None)
        if window is not None:
            # 최대화한 채 닫았으면 최대화로 다시 연다.
            window.show() if window.isMaximized() else window.showNormal()
            window.raise_()
            window.activateWindow()

    def _reload(self) -> None:
        """프로그램을 다시 시작한다. 지금 프로그램이 끝난 뒤 새로 켜지도록 잠깐 기다렸다가 실행한다."""
        import subprocess
        command = [sys.executable] if getattr(sys, 'frozen', False) else [sys.executable] + sys.argv

        def quote(part: str) -> str:
            return "'" + part.replace("'", "''") + "'"

        script = 'Start-Sleep -Milliseconds 1500; Start-Process -FilePath ' + quote(command[0])
        if len(command) > 1:
            script += ' -ArgumentList ' + ','.join(quote(part) for part in command[1:])
        subprocess.Popen(['powershell', '-NoProfile', '-WindowStyle', 'Hidden', '-Command', script],
                         creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        self._quit()

    def _check_updates(self) -> None:
        """GitHub 최신 릴리스를 확인해 트레이 알림으로 알려 준다."""
        import threading

        def work():
            from version import check_update
            info = check_update()
            QTimer.singleShot(0, self, lambda: self._show_update_result(info))

        self.tray.showMessage('pinglee', tr('Checking for updates...'))
        threading.Thread(target=work, daemon=True).start()

    def _show_update_result(self, info: dict) -> None:
        self._update_info = info
        if info.get('error'):
            self.tray.showMessage('pinglee', tr('Could not check for updates.'), QSystemTrayIcon.Warning)
        elif info.get('has_update'):
            self.tray.showMessage('pinglee', tr('New version {version} is available. Click to open the download page.',
                                                version=info['latest']))
        else:
            self.tray.showMessage('pinglee', tr('You are on the latest version ({version}).', version=info.get('current')))

    def _open_update_page(self) -> None:
        if self._update_info.get('has_update'):
            from PySide6.QtCore import QUrl
            from PySide6.QtGui import QDesktopServices
            QDesktopServices.openUrl(QUrl(self._update_info.get('url')))

    def _quit(self) -> None:
        self.data_source.stop()
        self.tray.hide()
        QApplication.quit()

    # ---------- 게임 정보 ----------
    def start(self) -> None:
        self.widget.show()
        self.data_source.start()

    @Slot(dict)
    def _apply_snapshot(self, snapshot: dict) -> None:
        from cosmic_sync import publish
        from game_context import enrich_snapshot
        publish(self.data_source._engine, snapshot)
        snapshot = enrich_snapshot(snapshot, getattr(self.data_source._lca, '_feature_raw', {}))
        self._last_snapshot = snapshot
        self.widget.set_snapshot(snapshot)

    # ---------- 타이머 조작 (오버레이 클릭·채팅 알림) ----------
    def _player(self, slot):
        return self.data_source._engine.players.get(slot)

    def _on_mark(self, slot, kind) -> bool:
        """스펠(D/F)이나 궁(R) 사용을 기록한다. 기록하면 True."""
        if not self.widget.snapshot.get('spell_tracking_enabled', True):
            return False
        from ability_rules import r_available
        player = self._player(slot)
        if player is None:
            return False
        engine = self.data_source._engine
        if kind == 'R':
            if not r_available(player.champion_id, player.level):
                return False
            engine.mark_ult(slot)
        elif kind in ('D', 'F'):
            engine.mark_spell(slot, kind)
        else:
            return False
        return True

    def _on_reset(self, slot: str, kind: str) -> None:
        player = self._player(slot)
        if not player:
            return
        if kind.startswith('item:'):
            item_id = kind[5:]
            player.item_used_at.pop(item_id, None)
            player.item_cd_at_use.pop(item_id, None)
        elif kind == 'D':
            player.spell_d_used_at = None
            player.spell_d_cd_at_use = 0.0
        elif kind == 'F':
            player.spell_f_used_at = None
            player.spell_f_cd_at_use = 0.0
        elif kind == 'R':
            player.ult_used_at = None
            player.ult_cd_at_use = 0.0

    def _on_adjust(self, slot: str, kind: str, delta_seconds: float) -> None:
        """남은 시간을 ±초 조정한다. delta>0 이면 더 늦게 쓴 것으로 (남은 시간 늘어남)."""
        player = self._player(slot)
        if not player:
            return
        name = {'D': 'spell_d_used_at', 'F': 'spell_f_used_at', 'R': 'ult_used_at'}.get(kind)
        if name and getattr(player, name) is not None:
            setattr(player, name, getattr(player, name) + delta_seconds)

    def _on_toggle_cosmic(self, slot) -> None:
        from cosmic_sync import toggle_manual
        player = self._player(slot)
        if player is None:
            return
        enabled = toggle_manual(player)
        for group in ('players', 'enemies', 'allies'):
            for row in self.widget.snapshot.get(group, []) or []:
                if row.get('slot') == slot:
                    row['cosmic_insight'] = enabled
        self.widget.update()

    def _on_mark_item(self, slot: str, item_id: str) -> None:
        try:
            self.data_source._engine.mark_item(slot, item_id)
        except Exception:
            pass


def main() -> int:
    # 화면 읽기 스레드가 계산하는 동안에도 Tab 감시 스레드가 1ms 안에 차례를 얻게 한다(기본 5ms).
    sys.setswitchinterval(0.001)
    from minimal_ui import install as install_minimal_ui, configure
    from high_dpi import install as install_high_dpi
    from ability_rules import install_engine
    from cosmic_sync import install as install_cosmic
    install_minimal_ui()
    install_high_dpi()
    install_engine()
    install_cosmic()
    # 고유 앱 ID를 주면 작업표시줄이 탐색기에 남은 예전 실행파일 아이콘 대신 창 아이콘을 쓴다.
    try:
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID('pingulee.pinglee')
    except (AttributeError, OSError):
        pass
    QApplication.setHighDpiScaleFactorRoundingPolicy(Qt.HighDpiScaleFactorRoundingPolicy.PassThrough)
    # 하드웨어 가속을 끈 경우 소프트웨어 그리기를 쓴다 (QApplication 생성 전에만 가능).
    import app_settings
    app_settings.apply_before_app()
    app = QApplication(sys.argv)
    app.setQuitOnLastWindowClosed(False)
    from single_instance import SingleInstance
    instance = SingleInstance(app)
    if not instance.claim('--startup' in sys.argv):
        return 0
    app.setApplicationName('pinglee')
    app.setApplicationDisplayName('pinglee')
    icon = QIcon(str(resource_root() / 'assets/pingulee.ico'))
    app.setWindowIcon(icon)
    # Discord로 로그인해야 쓸 수 있다 (한 번 로그인하면 다음부터는 바로 넘어감).
    from login_window import require_login
    if not require_login():
        return 0

    overlay = OverlayApp()
    configure(overlay.widget)
    overlay.widget.setWindowIcon(icon)
    overlay.tray.setIcon(icon)
    from chat_ocr import ChatOcr
    overlay.chat_ocr = ChatOcr(overlay)
    from feature_overlay import FeatureController
    overlay.feature_controller = FeatureController(overlay)
    from game_focus import install as install_game_focus
    install_game_focus(overlay)
    from companion_window import CompanionWindow
    overlay.dashboard = CompanionWindow(overlay)
    instance.requested.connect(overlay._show)
    overlay.start()
    if '--startup' not in sys.argv:
        overlay._show()
    return app.exec()


if __name__ == '__main__':
    sys.exit(main())
