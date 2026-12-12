"""전적 페이지 (Blitz 프로필 화면처럼): 머리글, 탭(개요·챔피언 풀·LP 기록), 랭크 카드, 날짜별 전적 카드."""
import datetime
import threading
import time

from PySide6.QtCore import Qt, QRectF, QPointF, Signal, QObject
from theme import QColor
from PySide6.QtGui import QPainter, QPen, QPixmap, QPainterPath, QLinearGradient, QFont
from PySide6.QtWidgets import (QWidget, QFrame, QLabel, QPushButton, QVBoxLayout, QHBoxLayout, QGridLayout,
                               QScrollArea)

from i18n import tr
from match_history_data import TIERS, TIER_COLORS, lp_score

STYLE = '''
  QWidget#historyPage, QWidget#historyBody, QWidget#historyTab {background:transparent;}
  QLabel {background:transparent;}
  QLabel#profileName {color:#ffffff;font-size:16px;font-weight:700;}
  QLabel#profileTag {color:rgba(255,255,255,0.55);font-size:16px;}
  QPushButton#profileTab {background:transparent;border:0;border-radius:0;color:rgba(255,255,255,0.6);font-size:14px;font-weight:500;padding:0 10px 10px 10px;text-align:center;}
  QPushButton#profileTab:hover {color:#ffffff;background:transparent;}
  QPushButton#profileTab[active="true"] {color:#ffffff;}
  QFrame#tabLine {background:#2a2b31;max-height:1px;min-height:1px;border:0;}
  QFrame#rankCard {background:#17181c;border:1px solid #25262c;border-radius:12px;}
  QFrame#rankCard QWidget {background:transparent;}
  QFrame#rankDivider {background:#25262c;max-height:1px;min-height:1px;border:0;}
  QLabel#cardTitle {color:#ffffff;font-size:15px;font-weight:700;}
  QLabel#graphTitle {color:#ffffff;font-size:13px;font-weight:700;}
  QLabel#tierText {font-size:14px;font-weight:700;}
  QLabel#lpText {color:rgba(255,255,255,0.7);font-size:12px;font-weight:700;}
  QLabel#rankSub {color:rgba(255,255,255,0.55);font-size:12px;}
  QLabel#unranked {color:rgba(255,255,255,0.45);font-size:13px;}
  QLabel#groupDay {color:#ffffff;font-size:14px;font-weight:700;}
  QLabel#groupSummary {color:rgba(255,255,255,0.6);font-size:12px;}
  QLabel#resultText {font-size:16px;font-weight:800;}
  QLabel#matchMeta {color:rgba(255,255,255,0.55);font-size:12px;}
  QLabel#statMain {color:rgba(255,255,255,0.7);font-size:14px;font-weight:500;}
  QLabel#statStrong {color:#ffffff;font-size:14px;font-weight:700;}
  QLabel#statSub {color:rgba(255,255,255,0.5);font-size:12px;}
  QPushButton#loadMore {background:#1e1f24;border:1px solid #2a2b31;border-radius:8px;color:rgba(255,255,255,0.8);font-size:13px;padding:9px;text-align:center;}
  QPushButton#loadMore:hover {background:#26272d;color:#ffffff;}
  QLabel#historyNote {color:rgba(255,255,255,0.5);font-size:13px;}
  QLabel#poolHead {color:rgba(255,255,255,0.45);font-size:12px;}
  QLabel#poolCell {color:rgba(255,255,255,0.85);font-size:13px;}
  QLabel#poolName {color:#ffffff;font-size:13px;font-weight:500;}
  QFrame#poolRow {background:#17181c;border:1px solid #222328;border-radius:8px;}
  QFrame#poolRow QWidget {background:transparent;}
'''

RESULT_COLORS = {'win': '#3b82f6', 'loss': '#ff4b3a', 'remake': '#8a8d96'}


def pixmap_file(path, size, radius=0, circle=False):
    """파일 그림을 size 크기로, 필요하면 둥글게 잘라서. 고해상도 화면에서도 선명하게 2배로 그린다."""
    ratio = 2
    canvas = QPixmap(size * ratio, size * ratio)
    canvas.fill(Qt.transparent)
    source = QPixmap(str(path)) if path else QPixmap()
    if not source.isNull():
        painter = QPainter(canvas)
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setRenderHint(QPainter.SmoothPixmapTransform)
        clip = QPainterPath()
        rect = QRectF(0, 0, size * ratio, size * ratio)
        if circle:
            clip.addEllipse(rect)
        else:
            clip.addRoundedRect(rect, radius * ratio, radius * ratio)
        painter.setClipPath(clip)
        painter.drawPixmap(0, 0, source.scaled(size * ratio, size * ratio, Qt.KeepAspectRatioByExpanding, Qt.SmoothTransformation))
        painter.end()
    canvas.setDevicePixelRatio(ratio)
    return canvas


def icon_label(path, size, radius=4, empty='#24252b', circle=False):
    label = QLabel()
    label.setFixedSize(size, size)
    if path:
        label.setPixmap(pixmap_file(path, size, radius, circle))
    else:
        label.setStyleSheet('background:%s;border-radius:%dpx;' % (empty, size // 2 if circle else radius))
    return label


def champion_file(champion_id):
    from companion_window import icon_path, numeric_champion
    champion = numeric_champion(champion_id)
    return icon_path(champion) if champion else None


def champion_name(champion_id):
    try:
        from ability_rules import champion_data
        for key, value in champion_data().items():
            if str(value.get('key')) == str(champion_id):
                return value.get('name') or key
    except Exception:
        pass
    return str(champion_id or '')


def tier_text(entry):
    tier = entry['tier']
    name = tr(tier.title())
    if TIERS.index(tier) >= TIERS.index('MASTER') or not entry.get('division'):
        return name
    return name + ' ' + str({'IV': 4, 'III': 3, 'II': 2, 'I': 1}.get(entry['division'], entry['division']))


def relative_time(timestamp, now=None):
    seconds = max(0, int((now or time.time()) - timestamp))
    if seconds < 60:
        return tr('Just now')
    if seconds < 3600:
        return tr('{n} minutes ago', n=seconds // 60)
    if seconds < 86400:
        return tr('{n} hours ago', n=seconds // 3600)
    return tr('{n} days ago', n=seconds // 86400)


def day_label(timestamp, now=None):
    today = datetime.date.fromtimestamp(now or time.time())
    day = datetime.date.fromtimestamp(timestamp)
    days = (today - day).days
    if days <= 0:
        return tr('Today')
    if days == 1:
        return tr('Yesterday')
    return tr('{n} days ago', n=days)


def kda_ratio(kills, deaths, assists):
    return (kills + assists) / max(1, deaths)


def group_summary(matches):
    counted = [m for m in matches if m['result'] != 'remake']
    wins = sum(m['result'] == 'win' for m in counted)
    losses = len(counted) - wins
    kills = sum(m['kills'] for m in counted)
    deaths = sum(m['deaths'] for m in counted)
    assists = sum(m['assists'] for m in counted)
    return wins, losses, kda_ratio(kills, deaths, assists) if counted else 0


# ---------------- 머리글 ----------------
def level_ring_avatar(icon, xp, size=52):
    """인게임 초상화처럼: 아이콘 둘레에 어두운 테 + 하늘색 경험치 링. 6시 방향에서 시계 방향으로 차오른다."""
    from PySide6.QtGui import QPen
    ratio = 2
    canvas = QPixmap(size * ratio, size * ratio)
    canvas.fill(Qt.transparent)
    canvas.setDevicePixelRatio(ratio)
    painter = QPainter(canvas)
    painter.setRenderHint(QPainter.Antialiasing)
    ring = 3.0
    inner = size - 2 * (ring + 2)
    if icon:
        painter.drawPixmap(round(ring + 2), round(ring + 2), pixmap_file(icon, round(inner), circle=True))
    else:
        painter.setPen(Qt.NoPen)
        painter.setBrush(QColor('#2a2b31'))
        painter.drawEllipse(QRectF(ring + 2, ring + 2, inner, inner))
    rect = QRectF(ring / 2, ring / 2, size - ring, size - ring)
    painter.setBrush(Qt.NoBrush)
    painter.setPen(QPen(QColor('#0b1a24'), ring + 1.5))
    painter.drawEllipse(rect)
    fill = max(0.0, min(1.0, float(xp or 0) / 100))
    if fill > 0:
        # Qt 각도: 0도=3시, 반시계가 +. 6시(270도)에서 시작해 시계 방향(-)으로.
        painter.setPen(QPen(QColor('#3fc3f0'), ring, Qt.SolidLine, Qt.FlatCap))
        painter.drawArc(rect, 270 * 16, -round(360 * fill * 16))
    painter.end()
    return canvas


class StartupPane(QWidget):
    """클라이언트에 연결되지 않았을 때: 큰 펭귄 로고, pingulee, 버전, 설치된 Riot 클라이언트 (누르면 롤 실행)."""
    def __init__(self):
        super().__init__()
        column = QVBoxLayout(self)
        column.setContentsMargins(0, 0, 0, 0)
        column.setSpacing(0)
        from aura_logo import AuraLogo
        logo = AuraLogo(120)  # 보라색 불꽃 오오라 뒤의 핑구리
        column.addWidget(logo, 0, Qt.AlignHCenter)
        column.addSpacing(14)
        name = QLabel('pingulee')
        name.setAlignment(Qt.AlignCenter)
        # 창 전체 스타일의 글자 크기를 이기려면 스타일시트로 지정해야 한다.
        name.setStyleSheet('color:#ececf0;background:transparent;font-family:"Comfortaa";font-size:32px;font-weight:700;')
        column.addWidget(name)
        try:
            from version import LOCAL_VERSION
            version_text = 'v' + LOCAL_VERSION.split('-')[0]
        except Exception:
            version_text = ''
        version = QLabel(version_text)
        version.setAlignment(Qt.AlignCenter)
        version.setStyleSheet('color:rgba(255,255,255,0.45);font-size:13px;background:transparent;')
        column.addSpacing(6)
        column.addWidget(version)
        column.addSpacing(44)
        import client_install
        clients = client_install.installed_clients()
        for index, (kind, title, path) in enumerate(clients):
            if index:
                column.addSpacing(6)
            column.addWidget(self.client_row(title, path, kind), 0, Qt.AlignHCenter)
        if not clients:
            hint = QLabel(tr('Not connected to the client'))
            hint.setAlignment(Qt.AlignCenter)
            hint.setStyleSheet('color:rgba(255,255,255,0.55);font-size:13px;background:transparent;')
            column.addWidget(hint)

    def client_row(self, title, path, kind='riot'):
        from PySide6.QtWidgets import QFileIconProvider
        from PySide6.QtCore import QFileInfo
        import client_install
        row = QPushButton()
        row.setObjectName('clientRow')
        row.setCursor(Qt.PointingHandCursor)
        row.setFixedSize(300, 52)
        row.setToolTip(path)
        row.setStyleSheet('QPushButton#clientRow {background:transparent;border:0;border-radius:8px;text-align:left;}'
                          'QPushButton#clientRow:hover {background:rgba(255,255,255,0.06);}')
        line = QHBoxLayout(row)
        line.setContentsMargins(10, 6, 10, 6)
        line.setSpacing(14)
        # Akari처럼 또렷한 실제 프로그램 아이콘: 큰 크기로 받아 24px 정사각에 비율을 지켜 맞춘다.
        from PySide6.QtCore import QSize
        from PySide6.QtWidgets import QApplication
        icon = QLabel()
        screen = QApplication.primaryScreen()
        dpr = screen.devicePixelRatio() if screen is not None else 2.0
        px = max(1, round(24 * dpr))
        source = QFileIconProvider().icon(QFileInfo(path)).pixmap(QSize(px, px))
        if not source.isNull():
            source = source.scaled(px, px, Qt.KeepAspectRatio, Qt.SmoothTransformation)
            source.setDevicePixelRatio(dpr)
        icon.setPixmap(source)
        icon.setFixedSize(24, 24)
        icon.setAlignment(Qt.AlignVCenter | Qt.AlignHCenter)
        icon.setAttribute(Qt.WA_TransparentForMouseEvents, True)
        line.addWidget(icon)
        text = QVBoxLayout()
        text.setSpacing(1)
        name = QLabel(title)
        name.setStyleSheet('color:#f0f0f3;font-size:13px;font-weight:600;background:transparent;')
        where = QLabel()
        where.setStyleSheet('color:rgba(255,255,255,0.42);font-size:11px;font-family:"Consolas","Microsoft YaHei";background:transparent;')
        where.setText(where.fontMetrics().elidedText(path, Qt.ElideRight, 220))
        for label in (name, where):
            label.setAttribute(Qt.WA_TransparentForMouseEvents, True)
            text.addWidget(label)
        line.addLayout(text, 1)
        # Akari처럼 오른쪽 끝에 > 화살표 (마우스를 올렸을 때 또렷해진다)
        from companion_chrome import tinted_icon
        chevron = QLabel()
        arrow = tinted_icon('chevron_down_16_regular', 16, '#8a8c93')
        if arrow is not None:
            from PySide6.QtGui import QTransform
            chevron.setPixmap(arrow.transformed(QTransform().rotate(-90), Qt.SmoothTransformation))
        chevron.setAttribute(Qt.WA_TransparentForMouseEvents, True)
        chevron.setObjectName('clientChevron')
        chevron.setStyleSheet('background:transparent;')
        chevron.hide()
        row.setProperty('chevron', chevron)
        line.addWidget(chevron)
        row.clicked.connect(lambda: client_install.launch_client(kind, path))
        row.enterEvent = lambda event, c=chevron: c.show()
        row.leaveEvent = lambda event, c=chevron: c.hide()
        return row


class ProfileHeader(QWidget):
    """Blitz 프로필 머리글: 44px 원형 아이콘 + 아래 레벨 알약, 굵은 이름 + 흐린 #태그. 뒤에 은은한 보라 빛."""
    def __init__(self):
        super().__init__()
        self.setFixedHeight(72)
        row = QHBoxLayout(self)
        row.setContentsMargins(24, 12, 24, 4)
        row.setSpacing(12)
        holder = QWidget()
        holder.setFixedSize(52, 58)
        holder.setStyleSheet('background:transparent;')
        self.avatar = QLabel(holder)
        self.avatar.setGeometry(0, 0, 52, 52)
        self.level = QLabel(holder)
        self.level.setAlignment(Qt.AlignCenter)
        self.level.setStyleSheet('background:#0b1a24;color:#ffffff;font-size:11px;font-weight:700;border:1px solid #2f8fb3;border-radius:8px;padding:0 6px;')
        row.addWidget(holder, 0, Qt.AlignTop)
        self.name = QLabel()
        self.name.setObjectName('profileName')
        self.tag = QLabel()
        self.tag.setObjectName('profileTag')
        names = QHBoxLayout()
        names.setSpacing(4)
        names.addWidget(self.name)
        names.addWidget(self.tag)
        names.addStretch(1)
        text = QVBoxLayout()
        text.addSpacing(8)
        text.addLayout(names)
        text.addStretch(1)
        row.addLayout(text, 1)

    def set_profile(self, data):
        self.avatar.setPixmap(level_ring_avatar(data.get('icon'), data.get('xp')))
        xp = data.get('xp')
        level_text = str(data.get('level') or '')
        self.avatar.setToolTip(f"{tr('Level')} {level_text} · {round(xp)}%" if xp is not None and level_text else '')
        self.name.setText(data.get('name') or '')
        self.tag.setText('#' + data['tag'] if data.get('tag') else '')
        level = data.get('level')
        self.level.setText(str(level or ''))
        self.level.setVisible(bool(level))
        self.level.adjustSize()
        self.level.move(26 - self.level.width() // 2, 58 - self.level.height())

    def paintEvent(self, event):
        painter = QPainter(self)
        gradient = QLinearGradient(0, 0, self.width(), 0)
        gradient.setColorAt(0, QColor(70, 40, 90, 70))
        gradient.setColorAt(.55, QColor(60, 30, 70, 30))
        gradient.setColorAt(1, QColor(20, 20, 22, 0))
        painter.fillRect(self.rect(), gradient)
        painter.end()


# ---------------- 랭크 카드 ----------------
class ProgressBar(QWidget):
    def __init__(self, value, color):
        super().__init__()
        self.value, self.color = max(0.0, min(1.0, value)), QColor(color)
        self.setFixedHeight(8)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setPen(Qt.NoPen)
        painter.setBrush(QColor('#2b2d34'))
        painter.drawRoundedRect(QRectF(0, 0, self.width(), self.height()), 4, 4)
        if self.value > 0:
            painter.setBrush(self.color)
            painter.drawRoundedRect(QRectF(0, 0, max(8, self.width() * self.value), self.height()), 4, 4)
        painter.end()


class LpGraph(QWidget):
    """LP 기록: 회색 선으로 잇고, 점은 그때 티어 색. 점이 하나면 가운데 하나만."""
    def __init__(self, points, height=120, labels=False):
        super().__init__()
        self.points = [p for p in points if lp_score(p.get('tier'), p.get('division'), p.get('lp')) is not None][-14 if not labels else -60:]
        self.labels = labels
        self.setMinimumHeight(height)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        if len(self.points) < 2:
            # 롤 클라이언트는 지난 LP 변화를 알려 주지 않는다. pinglee가 켜져 있는 동안 랭크 게임을 하면 점이 쌓인다.
            painter.setPen(QColor(255, 255, 255, 110))
            painter.drawText(self.rect().adjusted(16, 0, -16, 0), Qt.AlignCenter | Qt.TextWordWrap,
                             tr('LP history builds up as you play ranked games with pinglee running.'))
            painter.end()
            return
        scores = [lp_score(p['tier'], p['division'], p['lp']) for p in self.points]
        low, high = min(scores), max(scores)
        if high - low < 100:
            middle = (high + low) / 2
            low, high = middle - 50, middle + 50
        left, right, top, bottom = 24, self.width() - 24, 14, self.height() - (28 if self.labels else 14)
        count = len(scores)
        def position(index, score):
            x = (left + right) / 2 if count == 1 else left + (right - left) * index / (count - 1)
            y = bottom - (bottom - top) * (score - low) / (high - low)
            return QPointF(x, y)
        spots = [position(i, s) for i, s in enumerate(scores)]
        painter.setPen(QPen(QColor(255, 255, 255, 60), 1.5))
        for a, b in zip(spots, spots[1:]):
            painter.drawLine(a, b)
        font = QFont(self.font())
        font.setPixelSize(10)
        painter.setFont(font)
        for point, spot in zip(self.points, spots):
            painter.setPen(Qt.NoPen)
            painter.setBrush(QColor(TIER_COLORS.get(point['tier'], '#9aa4af')))
            painter.drawEllipse(spot, 3.5, 3.5)
            if self.labels:
                painter.setPen(QColor(255, 255, 255, 120))
                text = str(point.get('lp', ''))
                painter.drawText(QRectF(spot.x() - 20, spot.y() - 20, 40, 14), Qt.AlignCenter, text)
        if self.labels and count:
            painter.setPen(QColor(255, 255, 255, 90))
            for index in sorted({0, count - 1, count // 2}):
                stamp = datetime.datetime.fromtimestamp(self.points[index]['t']).strftime('%m-%d')
                painter.drawText(QRectF(spots[index].x() - 30, self.height() - 18, 60, 14), Qt.AlignCenter, stamp)
        painter.end()


def rank_card(title, entry, points=None, graph=True):
    from companion_window import ranked_medal
    card = QFrame()
    card.setObjectName('rankCard')
    layout = QVBoxLayout(card)
    layout.setContentsMargins(0, 0, 0, 0)
    layout.setSpacing(0)
    top = QWidget()
    body = QVBoxLayout(top)
    body.setContentsMargins(20, 18, 20, 18)
    body.setSpacing(10)
    heading = QLabel(title)
    heading.setObjectName('cardTitle')
    body.addWidget(heading)
    if entry:
        color = TIER_COLORS.get(entry['tier'], '#9aa4af')
        row = QHBoxLayout()
        row.setSpacing(14)
        medal = QLabel()
        medal.setFixedSize(60, 52)
        medal.setAlignment(Qt.AlignCenter)
        image = ranked_medal(entry['tier'], 104)
        if not image.isNull():
            image.setDevicePixelRatio(2)
            medal.setPixmap(image)
        row.addWidget(medal)
        info = QVBoxLayout()
        info.setSpacing(6)
        line = QHBoxLayout()
        tier = QLabel(tier_text(entry))
        tier.setObjectName('tierText')
        tier.setStyleSheet('color:%s;' % color)
        line.addWidget(tier)
        line.addStretch(1)
        lp = QLabel('%d LP' % entry['lp'])
        lp.setObjectName('lpText')
        line.addWidget(lp)
        info.addLayout(line)
        progress = 1.0 if TIERS.index(entry['tier']) >= TIERS.index('MASTER') else entry['lp'] / 100
        info.addWidget(ProgressBar(progress, color))
        under = QHBoxLayout()
        games = entry['wins'] + entry['losses']
        rate = QLabel(tr('Win Rate {rate}%', rate='%.1f' % (entry['wins'] / games * 100 if games else 0)))
        rate.setObjectName('rankSub')
        record = QLabel(tr('{wins}W {losses}L', wins=entry['wins'], losses=entry['losses']))
        record.setObjectName('rankSub')
        under.addWidget(rate)
        under.addStretch(1)
        under.addWidget(record)
        info.addLayout(under)
        row.addLayout(info, 1)
        body.addLayout(row)
    else:
        none = QLabel(tr('Unranked'))
        none.setObjectName('unranked')
        body.addWidget(none)
    layout.addWidget(top)
    if graph:
        divider = QFrame()
        divider.setObjectName('rankDivider')
        layout.addWidget(divider)
        bottom = QWidget()
        lower = QVBoxLayout(bottom)
        lower.setContentsMargins(20, 14, 20, 12)
        caption = QLabel(tr('LP History'))
        caption.setObjectName('graphTitle')
        lower.addWidget(caption)
        lower.addWidget(LpGraph(points or [], 96))
        layout.addWidget(bottom)
    return card


# ---------------- 전적 카드 ----------------
class MatchCard(QFrame):
    """Blitz 전적 카드: 결과 색으로 왼쪽이 물든 어두운 카드, 테두리 색 챔피언 아이콘, 결과·모드·시간, 통계 3칸, 스펠·아이템, 오른쪽 증강/룬."""
    def __init__(self, match, now=None):
        super().__init__()
        from companion_model import queue_name
        self.match = match
        self.color = QColor(RESULT_COLORS[match['result']])
        self.setMinimumHeight(118)
        self.setAttribute(Qt.WA_StyledBackground, False)
        row = QHBoxLayout(self)
        row.setContentsMargins(16, 14, 16, 14)
        row.setSpacing(16)
        champion = QLabel()
        champion.setFixedSize(52, 52)
        champion.setPixmap(self.champion_pixmap(match))
        row.addWidget(champion, 0, Qt.AlignTop)

        middle = QVBoxLayout()
        middle.setSpacing(10)
        head = QHBoxLayout()
        head.setSpacing(8)
        result = QLabel(tr({'win': 'Victory', 'loss': 'Defeat', 'remake': 'Remake'}[match['result']]))
        result.setObjectName('resultText')
        result.setStyleSheet('color:%s;' % self.color.name())
        head.addWidget(result)
        duration = '%d:%02d' % (match['duration'] // 60, match['duration'] % 60)
        meta = QLabel('  •  '.join(x for x in (queue_name(dict(queue_id=match['queue_id'], mode=match['mode'])), duration,
                                              relative_time(match['created'], now)) if x))
        meta.setObjectName('matchMeta')
        head.addWidget(meta)
        head.addStretch(1)
        middle.addLayout(head)

        lower = QHBoxLayout()
        lower.setSpacing(28)
        minutes = max(1.0, match['duration'] / 60)
        blocks = (
            (('%.1f KDA' % kda_ratio(match['kills'], match['deaths'], match['assists']), 'statMain'),
             ('%d / %d / %d' % (match['kills'], match['deaths'], match['assists']), 'statSub')),
            ((tr('Damage/min {value}', value='{:,}'.format(round(match['damage'] / minutes))), 'statStrong'),
             ('{:,}'.format(match['damage']), 'statSub')),
            ((tr('{value} Gold/min', value='{:,}'.format(round(match['gold'] / minutes))), 'statStrong'),
             (tr('{value} CS', value=match['cs']), 'statSub')),
        )
        for (main, main_style), (sub, sub_style) in blocks:
            block = QVBoxLayout()
            block.setSpacing(3)
            first = QLabel(main)
            first.setObjectName(main_style)
            second = QLabel(sub)
            second.setObjectName(sub_style)
            block.addWidget(first)
            block.addWidget(second)
            lower.addLayout(block)
        # 스펠 2개(세로) + 아이템 4칸×2줄
        spells = QVBoxLayout()
        spells.setSpacing(3)
        for path in (match.get('spell_icons') or [None, None])[:2]:
            spells.addWidget(icon_label(path, 22, 4))
        lower.addLayout(spells)
        items = QGridLayout()
        items.setSpacing(3)
        icons = list(match.get('item_icons') or [None] * 7) + [None]
        order = [0, 1, 2, 6, 3, 4, 5, 7]  # 윗줄 끝에 장신구
        for slot, index in enumerate(order):
            items.addWidget(icon_label(icons[index] if index < len(icons) else None, 22, 4), slot // 4, slot % 4)
        lower.addLayout(items)
        lower.addStretch(1)
        middle.addLayout(lower)
        row.addLayout(middle, 1)

        right = QGridLayout()
        right.setSpacing(6)
        augments = [p for p in (match.get('augment_icons') or []) if p]
        if augments:
            for index, path in enumerate(augments[:6]):
                right.addWidget(icon_label(path, 40, 8, empty='transparent'), index // 3, index % 3)
        else:
            right.addWidget(icon_label(match.get('keystone_icon'), 40, 20, empty='transparent', circle=True), 0, 0)
            right.addWidget(icon_label(match.get('sub_style_icon'), 26, 13, empty='transparent', circle=True), 0, 1, Qt.AlignCenter)
        row.addLayout(right)

    def champion_pixmap(self, match):
        ratio = 2
        size = 52
        canvas = QPixmap(size * ratio, size * ratio)
        canvas.fill(Qt.transparent)
        painter = QPainter(canvas)
        painter.setRenderHint(QPainter.Antialiasing)
        painter.scale(ratio, ratio)
        inner = pixmap_file(champion_file(match['champion_id']), size - 6, 4)
        painter.drawPixmap(3, 3, inner)
        painter.setPen(QPen(self.color, 2))
        painter.setBrush(Qt.NoBrush)
        painter.drawRoundedRect(QRectF(1, 1, size - 2, size - 2), 6, 6)
        painter.end()
        canvas.setDevicePixelRatio(ratio)
        return canvas

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        rect = QRectF(self.rect()).adjusted(.5, .5, -.5, -.5)
        gradient = QLinearGradient(0, 0, self.width(), 0)
        tint = QColor(self.color)
        tint.setAlpha(46)
        gradient.setColorAt(0, tint)
        gradient.setColorAt(.6, QColor(26, 26, 30, 235))
        gradient.setColorAt(1, QColor(24, 24, 28, 235))
        border = QColor(self.color)
        border.setAlpha(55)
        painter.setPen(QPen(border, 1))
        painter.setBrush(gradient)
        painter.drawRoundedRect(rect, 10, 10)
        painter.end()


class DayGroup(QWidget):
    """날짜 머리글(굵은 날짜, 승패와 KDA)과 그날 카드들. 왼쪽에 세로 선."""
    def __init__(self, label, matches, now=None):
        super().__init__()
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)
        head = QHBoxLayout()
        head.setContentsMargins(20, 0, 0, 0)
        head.setSpacing(10)
        day = QLabel(label)
        day.setObjectName('groupDay')
        head.addWidget(day)
        wins, losses, kda = group_summary(matches)
        games = wins + losses
        rate = round(wins / games * 100) if games else 0
        color = '#ff6b5e' if rate < 50 else '#5b9bff'
        summary = QLabel(tr('{wins}W {losses}L', wins=wins, losses=losses) + ' <span style="color:%s">(%d%%)</span>' % (color, rate)
                         + '  •  %.1f KDA' % kda)
        summary.setObjectName('groupSummary')
        summary.setTextFormat(Qt.RichText)
        head.addWidget(summary)
        head.addStretch(1)
        layout.addLayout(head)
        cards = QVBoxLayout()
        cards.setContentsMargins(20, 0, 0, 0)
        cards.setSpacing(8)
        for match in matches:
            cards.addWidget(MatchCard(match, now))
        layout.addLayout(cards)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setPen(QPen(QColor(255, 255, 255, 28), 1))
        painter.drawLine(QPointF(7.5, 10), QPointF(7.5, self.height()))
        painter.end()


# ---------------- 페이지 ----------------
class HistoryLoader(QObject):
    loaded = Signal(object)

    def __init__(self):
        super().__init__()
        self.busy = False
        self.client = None
        self.game_data = None

    def start(self, begin=0):
        if self.busy:
            return False
        self.busy = True
        def work():
            try:
                from league_client import LeagueClient
                from match_history_data import GameData, load_history
                if self.client is None:
                    self.client = LeagueClient()
                if self.game_data is None:
                    self.game_data = GameData()
                result = load_history(self.client, self.game_data, begin=begin)
            except Exception as error:
                result = dict(connected=False, error=type(error).__name__)
            self.busy = False
            self.loaded.emit(result)
        threading.Thread(target=work, daemon=True).start()
        return True


class MatchHistoryPage(QWidget):
    TABS = (('overview', 'Overview'), ('pool', 'Champion Pool'), ('lp', 'LP History'))

    def __init__(self, window):
        super().__init__()
        self.window = window
        self.setObjectName('historyPage')
        self.setStyleSheet(STYLE)
        self.data = None
        self.matches = []
        self.tab = 'overview'
        self.loaded_at = 0
        self.loader = HistoryLoader()
        self.loader.loaded.connect(self.receive)
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)
        self.header = ProfileHeader()
        layout.addWidget(self.header)
        self.tabs_host = QWidget()
        tabs_column = QVBoxLayout(self.tabs_host)
        tabs_column.setContentsMargins(0, 0, 0, 0)
        tabs_column.setSpacing(0)
        tabs = QHBoxLayout()
        tabs.setContentsMargins(24, 14, 24, 0)
        tabs.setSpacing(0)
        self.tab_buttons = {}
        for key, label in self.TABS:
            from companion_chrome import GlowTab
            button = GlowTab(tr(label), 'profileTab')
            button.clicked.connect(lambda checked=False, key=key: self.show_tab(key))
            tabs.addWidget(button)
            self.tab_buttons[key] = button
        tabs.addStretch(1)
        tabs_column.addLayout(tabs)
        line_holder = QHBoxLayout()
        line_holder.setContentsMargins(24, 0, 24, 0)
        line = QFrame()
        line.setObjectName('tabLine')
        line_holder.addWidget(line)
        tabs_column.addLayout(line_holder)
        layout.addWidget(self.tabs_host)
        self.scroll = QScrollArea()
        self.scroll.setWidgetResizable(True)
        self.scroll.setFrameShape(QFrame.NoFrame)
        self.scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        self.body = QWidget()
        self.body.setObjectName('historyBody')
        self.body_layout = QVBoxLayout(self.body)
        self.body_layout.setContentsMargins(24, 20, 24, 24)
        self.body_layout.setSpacing(16)
        self.scroll.setWidget(self.body)
        layout.addWidget(self.scroll, 1)
        self.show_tab('overview', render=False)
        self.render()

    # ----- 데이터 -----
    def refresh(self, force=False):
        if not force and self.data is not None and time.time() - self.loaded_at < 60:
            return
        if self.data is None:
            self.render(loading=True)
        self.loader.start(0)

    def load_more(self):
        if self.data and self.data.get('more'):
            self.more_button.setText(tr('Loading'))
            self.more_button.setEnabled(False)
            self.loader.start(len(self.matches))

    def receive(self, data):
        if data.get('connected') and data.get('begin', 0) > 0 and self.data:
            seen = {m['game_id'] for m in self.matches}
            self.matches += [m for m in data['matches'] if m['game_id'] not in seen]
            self.data['more'] = data.get('more')
        else:
            self.data = data
            self.matches = list(data.get('matches') or [])
            self.loaded_at = time.time()
        self.render()

    def show_data(self, data, now=None):
        """시험·미리보기용: 받은 데이터로 바로 그린다."""
        self.data = data
        self.matches = list(data.get('matches') or [])
        self.render(now=now)

    def retranslate(self):
        for key, label in self.TABS:
            self.tab_buttons[key].setText(tr(label))
        self.render()

    # ----- 그리기 -----
    def show_tab(self, key, render=True):
        self.tab = key
        for name, button in self.tab_buttons.items():
            button.set_active(name == key)
        if render:
            self.render()

    def clear(self):
        while self.body_layout.count():
            item = self.body_layout.takeAt(0)
            if item.widget():
                item.widget().hide()
                item.widget().deleteLater()
            elif item.layout():
                self.drop_layout(item.layout())

    def drop_layout(self, layout):
        while layout.count():
            item = layout.takeAt(0)
            if item.widget():
                item.widget().hide()
                item.widget().deleteLater()
            elif item.layout():
                self.drop_layout(item.layout())

    def note(self, text):
        label = QLabel(text)
        label.setObjectName('historyNote')
        label.setAlignment(Qt.AlignCenter)
        label.setWordWrap(True)
        label.setMinimumHeight(120)
        self.body_layout.addWidget(label)

    def render(self, loading=False, now=None):
        self.clear()
        data = self.data
        if loading:
            self.header.set_profile({})
            self.note(tr('Loading'))
            self.body_layout.addStretch(1)
            return
        if not data or not data.get('connected'):
            # League Akari 시작 화면: 프로필·탭을 숨기고 로고, 이름, 버전, 설치된 클라이언트(누르면 실행)
            self.header.hide()
            self.tabs_host.hide()
            self.body_layout.addStretch(1)
            self.body_layout.addWidget(StartupPane(), 0, Qt.AlignHCenter)
            self.body_layout.addStretch(2)
            return
        self.header.show()
        self.tabs_host.show()
        self.header.set_profile(data)
        if self.tab == 'overview':
            self.render_overview(now)
        elif self.tab == 'pool':
            self.render_pool()
        else:
            self.render_lp()
        self.body_layout.addStretch(1)

    def render_overview(self, now=None):
        data = self.data
        cards = QHBoxLayout()
        cards.setSpacing(16)
        cards.addWidget(rank_card(tr('Ranked Solo'), data.get('solo'), data.get('solo_points')), 3)
        cards.addWidget(rank_card(tr('Ranked Flex'), data.get('flex'), graph=False), 2, Qt.AlignTop)
        self.body_layout.addLayout(cards)
        if not self.matches:
            self.note(tr('No match history'))
            return
        groups = []
        for match in self.matches:
            label = day_label(match['created'], now)
            if not groups or groups[-1][0] != label:
                groups.append((label, []))
            groups[-1][1].append(match)
        for label, matches in groups:
            self.body_layout.addWidget(DayGroup(label, matches, now))
        if self.data.get('more'):
            self.more_button = QPushButton(tr('Load more'))
            self.more_button.setObjectName('loadMore')
            self.more_button.setCursor(Qt.PointingHandCursor)
            self.more_button.clicked.connect(self.load_more)
            self.body_layout.addWidget(self.more_button)

    def render_pool(self):
        if not self.matches:
            self.note(tr('No match history'))
            return
        pool = {}
        for match in self.matches:
            if match['result'] == 'remake':
                continue
            entry = pool.setdefault(match['champion_id'], dict(games=0, wins=0, kills=0, deaths=0, assists=0, cs=0))
            entry['games'] += 1
            entry['wins'] += match['result'] == 'win'
            for key in ('kills', 'deaths', 'assists', 'cs'):
                entry[key] += match[key]
        head = QHBoxLayout()
        head.setContentsMargins(16, 0, 16, 0)
        for text, stretch in ((tr('Champion'), 3), (tr('Games'), 1), (tr('Win rate'), 1), ('KDA', 1), (tr('Avg. CS'), 1)):
            label = QLabel(text)
            label.setObjectName('poolHead')
            head.addWidget(label, stretch)
        self.body_layout.addLayout(head)
        for champion_id, entry in sorted(pool.items(), key=lambda item: (-item[1]['games'], -item[1]['wins'])):
            row = QFrame()
            row.setObjectName('poolRow')
            line = QHBoxLayout(row)
            line.setContentsMargins(16, 8, 16, 8)
            name_box = QHBoxLayout()
            name_box.setSpacing(10)
            name_box.addWidget(icon_label(champion_file(champion_id), 32, 6))
            name = QLabel(champion_name(champion_id))
            name.setObjectName('poolName')
            name_box.addWidget(name)
            name_box.addStretch(1)
            line.addLayout(name_box, 3)
            games = entry['games']
            rate = entry['wins'] / games * 100
            values = (str(games), '%d%%' % round(rate), '%.2f' % kda_ratio(entry['kills'], entry['deaths'], entry['assists']),
                      '%.1f' % (entry['cs'] / games))
            for index, value in enumerate(values):
                label = QLabel(value)
                label.setObjectName('poolCell')
                if index == 1:
                    label.setStyleSheet('color:%s;' % ('#5b9bff' if rate >= 50 else '#ff6b5e'))
                line.addWidget(label, 1)
            self.body_layout.addWidget(row)

    def render_lp(self):
        card = QFrame()
        card.setObjectName('rankCard')
        layout = QVBoxLayout(card)
        layout.setContentsMargins(20, 18, 20, 16)
        title = QLabel(tr('LP History') + ' · ' + tr('Ranked Solo'))
        title.setObjectName('cardTitle')
        layout.addWidget(title)
        points = self.data.get('solo_points') or []
        if points:
            layout.addWidget(LpGraph(points, 260, labels=True))
        note = QLabel(tr('LP is recorded each time pingulee reads your rank. More points appear as you play.'))
        note.setObjectName('rankSub')
        note.setWordWrap(True)
        layout.addWidget(note)
        self.body_layout.addWidget(card)
