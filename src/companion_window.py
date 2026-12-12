"""진행 중인 게임과 픽창의 플레이어 대시보드."""
from i18n import tr
import pathlib
import threading
import time
from PySide6.QtCore import QObject,QTimer,Signal,Qt,QSize,QRectF
from PySide6.QtGui import QPixmap, QIcon, QPainter, QPainterPath, QPen
from theme import QColor
from PySide6.QtWidgets import (QMainWindow,QWidget,QFrame,QLabel,QPushButton,
    QVBoxLayout,QHBoxLayout,QGridLayout,QScrollArea,QApplication,QSizePolicy)
from companion_model import roster, rank_label, rank_info, fetch_recent_matches, fetch_queue_matches, queue_name, same_queue


def icon_path(champion):
    root=__import__('paths').resource_root()
    return root/'assets/icons/champions'/(str(champion)+'.png')


def numeric_champion(identifier):
    from ability_rules import champion_data
    return next((cid for cid,data in champion_data().items() if str(data.get('key'))==str(identifier)),'')


def copy_icon():
    image=QPixmap(18,18);image.fill(Qt.transparent)
    painter=QPainter(image);painter.setRenderHint(QPainter.Antialiasing)
    painter.setPen(QPen(QColor('#a2a2aa'),1.35));painter.setBrush(Qt.NoBrush)
    painter.drawRoundedRect(QRectF(3,2,9,11),1.5,1.5)
    painter.setBrush(QColor('#1c1c20'));painter.drawRoundedRect(QRectF(6,5,9,11),1.5,1.5)
    painter.end();return QIcon(image)


def portrait_pixmap(path,size):
    original=QPixmap(str(path))
    if original.isNull():return original
    image=QPixmap(size,size);image.fill(Qt.transparent)
    painter=QPainter(image);painter.setRenderHint(QPainter.Antialiasing)
    clip=QPainterPath();clip.addEllipse(QRectF(1,1,size-2,size-2));painter.setClipPath(clip)
    painter.drawPixmap(0,0,original.scaled(size,size,Qt.KeepAspectRatioByExpanding,Qt.SmoothTransformation))
    painter.setClipping(False);painter.setPen(QPen(QColor('#62626b'),1));painter.drawEllipse(QRectF(1,1,size-2,size-2));painter.end()
    return image


EMPTY_ICON=None


def empty_portrait(size):
    if EMPTY_ICON:
        image=ringed_icon(EMPTY_ICON,size)
        if not image.isNull():return image
    """챔피언을 아직 고르지 않은 칸: League Akari처럼 어두운 원 안에 투구 실루엣."""
    image=QPixmap(size,size);image.fill(Qt.transparent)
    painter=QPainter(image);painter.setRenderHint(QPainter.Antialiasing)
    painter.setPen(QPen(QColor('#62626b'),1));painter.setBrush(QColor('#1b1d22'));painter.drawEllipse(QRectF(1,1,size-2,size-2))
    s=size/38;helmet=QPainterPath()
    helmet.moveTo(19*s,8*s);helmet.cubicTo(27*s,8*s,30*s,14*s,30*s,20*s);helmet.lineTo(30*s,28*s);helmet.lineTo(24*s,31*s)
    helmet.lineTo(24*s,22*s);helmet.lineTo(14*s,22*s);helmet.lineTo(14*s,31*s);helmet.lineTo(8*s,28*s);helmet.lineTo(8*s,20*s)
    helmet.cubicTo(8*s,14*s,11*s,8*s,19*s,8*s);helmet.closeSubpath()
    painter.setPen(Qt.NoPen);painter.setBrush(QColor('#4a4d55'));painter.drawPath(helmet)
    painter.setBrush(QColor('#1b1d22'));painter.drawRect(QRectF(17.6*s,11*s,2.8*s,11*s))
    painter.end();return image


AKARI_FG='rgba(255,255,255,0.8)'


def ranked_medal(tier,size=14):
    root=__import__('paths').resource_root()
    image=QPixmap(str(root/'assets/ranked-icons'/(str(tier).lower()+'.png')))
    return image.scaled(size,size,Qt.KeepAspectRatio,Qt.SmoothTransformation) if not image.isNull() else image


def ringed_icon(path,size):
    original=QPixmap(str(path))
    if original.isNull():return original
    image=QPixmap(size,size);image.fill(Qt.transparent)
    painter=QPainter(image);painter.setRenderHint(QPainter.Antialiasing);painter.setRenderHint(QPainter.SmoothPixmapTransform)
    clip=QPainterPath();clip.addEllipse(QRectF(1,1,size-2,size-2));painter.setClipPath(clip)
    painter.drawPixmap(0,0,original.scaled(size,size,Qt.KeepAspectRatioByExpanding,Qt.SmoothTransformation))
    painter.setClipping(False);painter.setPen(QPen(QColor(255,255,255,79),1.5));painter.setBrush(Qt.NoBrush)
    painter.drawEllipse(QRectF(1,1,size-2,size-2));painter.end()
    return image


def ringed_portrait(path,size):
    """Akari ChampionIcon(round, ring): 둥근 초상화에 흰색 31% 테두리."""
    original=QPixmap(str(path)) if path else QPixmap()
    if original.isNull():return empty_portrait(size)
    image=QPixmap(size,size);image.fill(Qt.transparent)
    painter=QPainter(image);painter.setRenderHint(QPainter.Antialiasing);painter.setRenderHint(QPainter.SmoothPixmapTransform)
    clip=QPainterPath();clip.addEllipse(QRectF(1,1,size-2,size-2));painter.setClipPath(clip)
    painter.drawPixmap(0,0,original.scaled(size,size,Qt.KeepAspectRatioByExpanding,Qt.SmoothTransformation))
    painter.setClipping(False);painter.setPen(QPen(QColor(255,255,255,79),1.5));painter.setBrush(Qt.NoBrush)
    painter.drawEllipse(QRectF(1,1,size-2,size-2));painter.end()
    return image


def analysis(matches):
    """Akari 분석과 같게 연습 모드·다시하기 판은 빼고 승률과 평균 KDA를 계산한다."""
    games=[m for m in matches if m.get('mode')!='PRACTICETOOL' and type(m.get('win')) is bool]
    if not games:return dict(count=0,win_rate=0,kda=0)
    kda=sum(((m.get('kills') or 0)+(m.get('assists') or 0))/max(1,m.get('deaths') or 0) for m in games)/len(games)
    return dict(count=len(games),win_rate=sum(m['win'] for m in games)/len(games),kda=kda)


class MatchRow(QFrame):
    """Akari 전적 한 줄: 34px 높이, 결과별 배경(승 파랑 25%, 패 빨강 25%, 연습 흰색 15%)."""
    def __init__(self,match):
        super().__init__()
        neutral=match.get('mode')=='PRACTICETOOL' or type(match.get('win')) is not bool
        self.setObjectName('historyNeutral' if neutral else 'historyWin' if match.get('win') else 'historyLoss')
        self.setFixedHeight(34)
        line=QHBoxLayout(self);line.setContentsMargins(8,2,8,2);line.setSpacing(4)
        icon=QLabel();icon.setFixedSize(24,24)
        pixmap=QPixmap(str(icon_path(numeric_champion(match.get('champion_id')))))
        if not pixmap.isNull():
            rounded=QPixmap(24,24);rounded.fill(Qt.transparent);painter=QPainter(rounded);painter.setRenderHint(QPainter.Antialiasing)
            clip=QPainterPath();clip.addRoundedRect(QRectF(0,0,24,24),4,4);painter.setClipPath(clip)
            painter.drawPixmap(0,0,pixmap.scaled(24,24,Qt.KeepAspectRatioByExpanding,Qt.SmoothTransformation));painter.end()
            icon.setPixmap(rounded)
        line.addWidget(icon)
        text=QWidget();text.setFixedWidth(100);detail=QVBoxLayout(text);detail.setContentsMargins(0,0,0,0);detail.setSpacing(0)
        name=queue_name(match)
        title=QLabel();title.setObjectName('historyQueue');title.setToolTip(name)
        # Akari처럼 100px 안에서 말줄임 (text-xs 12px)
        from PySide6.QtGui import QFontMetrics,QFont
        measure=QFont('Segoe UI');measure.setPixelSize(12)
        title.setText(QFontMetrics(measure).elidedText(name,Qt.ElideRight,98))
        title.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred);detail.addWidget(title)
        from datetime import datetime
        try:when=datetime.fromtimestamp(float(match.get('created'))/1000).strftime('%m-%d %H:%M')
        except (TypeError,ValueError,OSError):when=''
        result='-' if neutral else 'W' if match.get('win') else 'L'
        color='#e6e6e6' if neutral else '#93c5fd' if match.get('win') else '#fca5a5'
        sub=QLabel(f'{when} <span style="color:{color}">&nbsp;&nbsp;{result}</span>');sub.setObjectName('historyDate');sub.setTextFormat(Qt.RichText)
        detail.addWidget(sub);line.addWidget(text)
        kda=QLabel(' / '.join(str(match.get(key,'-')) for key in ('kills','deaths','assists')));kda.setObjectName('historyKda')
        line.addWidget(kda,1)


POSITION_FILES={'TOP':'top','JUNGLE':'jungle','JUG':'jungle','MID':'middle','MIDDLE':'middle','BOTTOM':'bottom','BOT':'bottom','ADC':'bottom',
                'UTILITY':'support','SUPPORT':'support','FILL':'all','ALL':'all'}


def position_icon(position,size=16):
    """Akari 라인 아이콘 (MIT, Hanxven). 라인이 없으면 None."""
    name=POSITION_FILES.get(str(position or '').upper())
    if not name:return None
    from PySide6.QtGui import QImageReader
    from overlay_settings_ui import resource_root
    reader=QImageReader(str(resource_root()/'assets/icons/positions'/(name+'.svg')));reader.setScaledSize(QSize(size*2,size*2))
    image=reader.read()
    if image.isNull():return None
    pixmap=QPixmap.fromImage(image);pixmap.setDevicePixelRatio(2);return pixmap


class NameSkeleton(QWidget):
    """Akari: 이름을 모를 때 회색 둥근 자리 표시(112x22)."""
    def __init__(self):
        super().__init__();self.setFixedSize(112,22)
    def paintEvent(self,event):
        painter=QPainter(self);painter.setRenderHint(QPainter.Antialiasing)
        painter.setPen(Qt.NoPen);painter.setBrush(QColor(255,255,255,30));painter.drawRoundedRect(QRectF(0,2,112,18),3,3);painter.end()


class PlayerCard(QFrame):
    """League Akari PlayerInfoCard와 같은 구성: 머리글, 랭크, 승률·KDA, 태그, 전적 목록 (MIT, Hanxven)."""
    WIDTH=240

    def __init__(self,window,player):
        super().__init__()
        self.window=window;self.player=player
        self.setObjectName('playerCard');self.setMinimumWidth(150);self.setMaximumWidth(self.WIDTH)
        self.setSizePolicy(QSizePolicy.Expanding,QSizePolicy.Expanding)
        layout=QVBoxLayout(self);layout.setContentsMargins(8,8,8,8);layout.setSpacing(4)
        header=QHBoxLayout();header.setSpacing(8);header.setContentsMargins(0,0,0,0)
        holder=QWidget();holder.setFixedSize(48,42)
        self.portrait=QLabel(holder);self.portrait.setGeometry(0,0,42,42)
        self.level=QLabel(holder);self.level.setObjectName('levelBadge');self.level.setAlignment(Qt.AlignCenter)
        header.addWidget(holder)
        info=QVBoxLayout();info.setSpacing(4);info.setContentsMargins(0,0,0,0)
        name_line=QHBoxLayout();name_line.setSpacing(4)
        self.name=QLabel();self.name.setObjectName('akariName');self.name.setTextFormat(Qt.RichText)
        self.name.setSizePolicy(QSizePolicy.Ignored,QSizePolicy.Preferred);name_line.addWidget(self.name,1)
        self.name_skeleton=NameSkeleton();self.name_skeleton.hide();name_line.addWidget(self.name_skeleton);self.name_stretch=QWidget();self.name_stretch.hide();name_line.addWidget(self.name_stretch,1)
        self.menu_button=QPushButton('\u22ee');self.menu_button.setObjectName('kebab');self.menu_button.setFixedSize(22,20)
        self.menu_button.setCursor(Qt.PointingHandCursor);self.menu_button.setToolTip(tr('Copy Riot ID'))
        self.menu_button.clicked.connect(self.copy_name);name_line.addWidget(self.menu_button)
        self.copy_button=self.menu_button
        info.addLayout(name_line)
        ranks=QHBoxLayout();ranks.setSpacing(4)
        self.rank_labels=[]
        for _ in range(2):
            cell=QHBoxLayout();cell.setSpacing(4);medal=QLabel();medal.setFixedSize(14,14);text=QLabel();text.setObjectName('akariRank')
            cell.addWidget(medal);cell.addWidget(text,1);ranks.addLayout(cell,1);self.rank_labels.append((medal,text))
        info.addLayout(ranks);header.addLayout(info,1);layout.addLayout(header)
        stats=QHBoxLayout();stats.setSpacing(0)
        self.win_rate=QLabel();self.win_rate.setObjectName('akariStat');self.win_rate.setAlignment(Qt.AlignCenter);self.win_rate.setTextFormat(Qt.RichText)
        self.kda=QLabel();self.kda.setObjectName('akariStat');self.kda.setAlignment(Qt.AlignCenter)
        # Akari: 승률 · KDA · 라인 아이콘 세 칸
        self.position=QLabel();self.position.setAlignment(Qt.AlignCenter);self.position.hide()
        stats.addWidget(self.win_rate,1);stats.addWidget(self.kda,1);stats.addWidget(self.position,1);layout.addLayout(stats)
        tags=QHBoxLayout();tags.setSpacing(4)
        self.self_tag=QLabel(tr('Self'));self.self_tag.setObjectName('selfTag');tags.addWidget(self.self_tag);tags.addStretch(1)
        layout.addLayout(tags)
        self.rank=QLabel();self.rank.hide();self.live=QLabel();self.live.hide();self.summary=self.win_rate;self.champion=QLabel();self.champion.hide()
        self.history_scroll=QScrollArea();self.history_scroll.setObjectName('historyScroll');self.history_scroll.setWidgetResizable(True)
        self.history_scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff);self.history_scroll.setMinimumHeight(50)
        history_host=QWidget();history_host.setObjectName('historyHost')
        self.history=QVBoxLayout(history_host);self.history.setContentsMargins(0,0,0,0);self.history.setSpacing(2);self.history.setAlignment(Qt.AlignTop)
        self.history_scroll.setWidget(history_host)
        self.empty=QLabel(tr('No matches found for this queue'));self.empty.setObjectName('historyEmpty');self.empty.setAlignment(Qt.AlignCenter)
        layout.addSpacing(2);layout.addWidget(self.history_scroll,1);layout.addWidget(self.empty,1)
        self.history_signature=None;self.update_player(player)

    def set_premade(self,color):
        """Akari처럼 프리메이드면 테두리와 오른쪽 위 작은 삼각형을 그 묶음 색으로."""
        if color==getattr(self,'premade_color',None):return
        self.premade_color=color
        self.setStyleSheet(f'QFrame#playerCard {{border:1px solid {color};}}' if color else '')
        self.update()

    def paintEvent(self,event):
        super().paintEvent(event)
        color=getattr(self,'premade_color',None)
        if not color:return
        from PySide6.QtGui import QPolygonF
        from PySide6.QtCore import QPointF
        painter=QPainter(self);painter.setRenderHint(QPainter.Antialiasing);painter.setPen(Qt.NoPen);painter.setBrush(QColor(color))
        w=self.width();size=10
        painter.drawPolygon(QPolygonF([QPointF(w-size-1,1),QPointF(w-1,1),QPointF(w-1,size+1)]));painter.end()

    def copy_name(self):
        text=self.player.get('copy_name')
        if text:
            QApplication.clipboard().setText(text)
            self.menu_button.setToolTip(tr('Copied'))

    def update_player(self,player):
        from html import escape
        self.player=player
        full=player.get('name') or ''
        name,_,tag=full.partition('#')
        tag=player.get('tag') or tag
        self.name.setText('<span style="font-size:13px;font-weight:700;color:rgba(255,255,255,0.8)">'+escape(name)+'</span>'
                          +('<span style="font-size:12px;color:rgba(255,255,255,0.6)">&nbsp;#'+escape(tag)+'</span>' if tag else ''))
        self.name.setToolTip(full)
        hidden=bool(player.get('hidden'))
        self.name.setVisible(not hidden);self.name_skeleton.setVisible(hidden);self.name_stretch.setVisible(hidden)
        icon=position_icon(player.get('position'))
        if icon is not None:self.position.setPixmap(icon)
        self.position.setVisible(icon is not None)
        self.menu_button.setEnabled(bool(player.get('copy_name')))
        champion=player.get('champion_id') or numeric_champion(player.get('champion_numeric_id'))
        portrait_path=player.get('profile_path') if player.get('lobby') else (icon_path(champion) if champion else None)
        self.portrait.setPixmap(ringed_portrait(portrait_path,42))
        level=player.get('summoner_level') or (player.get('level') if player.get('lobby') else None)
        self.level.setVisible(bool(level));self.level.setText(str(level or ''));self.level.adjustSize()
        self.level.move(48-self.level.width(),42-self.level.height())
        ranks=player.get('ranks') or {}
        for (medal,text),key in zip(self.rank_labels,('solo','flex')):
            entry=ranks.get(key)
            if entry:
                medal.setPixmap(ranked_medal(entry['tier']));medal.show();text.setText(entry['text']);text.setStyleSheet('color:rgba(255,255,255,0.8)')
                text.setAlignment(Qt.AlignLeft|Qt.AlignVCenter)
            else:
                medal.hide();text.setText('N/A');text.setStyleSheet('color:rgba(255,255,255,0.6)');text.setAlignment(Qt.AlignCenter)
        current=getattr(self.window,'current_queue',None)
        matches=[m for m in (player.get('matches') or []) if same_queue(m,current)]
        loading=player.get('matches') is None and not player.get('bot')
        if loading or player.get('hidden'):
            self.win_rate.setText('<span style="color:rgba(255,255,255,0.4)">- %</span>');self.kda.setText('N/A');self.kda.setStyleSheet('color:rgba(255,255,255,0.4);font-weight:400')
        else:
            stats=analysis(matches);rate=stats['win_rate']
            color='#86efac' if rate>=.53 else '#f87171' if rate<=.47 else 'rgba(255,255,255,0.8)'
            self.win_rate.setText(f'<span style="color:{color};font-size:13px;font-weight:700">{round(rate*100)}%</span>'
                                  f'<span style="color:rgba(255,255,255,0.9);font-size:9px"> ({stats["count"]})</span>')
            self.kda.setText(f"{stats['kda']:.2f}");self.kda.setStyleSheet('color:rgba(255,255,255,0.8)')
        self.self_tag.setVisible(bool(player.get('self')))
        signature=repr((matches,loading))
        if signature==self.history_signature:return
        self.history_signature=signature
        while self.history.count():
            item=self.history.takeAt(0)
            if item.widget():item.widget().deleteLater()
        for match in matches[:30]:self.history.addWidget(MatchRow(match))
        self.empty.setText(tr('Loading match history') if loading else tr('No matches found for this queue'))
        self.history_scroll.setVisible(bool(matches));self.empty.setVisible(not matches)


class DashboardFeed(QObject):
    updated=Signal(object)
    completed=Signal()

    def __init__(self,overlay):
        super().__init__(overlay.widget)
        from league_client import LeagueClient
        self.client=LeagueClient();self.overlay=overlay;self.busy=False;self.cache={};self.current_queue=None;self.profiles={}
        self.pending=set();self.latest=None;self.lock=threading.Lock()
        self.completed.connect(self.finish)
        # 픽 변화가 바로 보이도록 자주 확인하고, 느린 랭크·전적 조회는 따로 돌린다.
        self.timer=QTimer(self);self.timer.timeout.connect(self.poll);self.timer.start(400)

    def finish(self):self.busy=False

    def poll(self):
        if self.busy:return
        import app_settings
        window=getattr(self.overlay,'dashboard',None)
        # 성능 최적화: 전적 창이 숨겨졌거나 최소화돼 있으면 새로고침을 쉬고, 다시 열면 바로 이어서 한다.
        if window is not None and app_settings.get('performance') and (not window.isVisible() or window.isMinimized()):return
        self.busy=True
        raw=getattr(self.overlay.data_source._lca,'_feature_raw',{}) if self.overlay.widget.snapshot.get('connected') else {}
        threading.Thread(target=self.load,args=(raw,),daemon=True).start()

    def connection(self,me,account,phase):
        """Akari처럼 로그인해서 내 정보가 보여야 연결됨으로 본다."""
        if me and me.get('puuid') and not self.client.disconnected:
            if not getattr(self,'region',None):
                self.region=(self.client.get('/riotclient/region-locale') or {}).get('region')
            return dict(state='connected',me=account,region=self.region,phase=phase)
        self.region=None
        return dict(state='disconnected' if self.client.disconnected else 'not_connected',pid=self.client.client_pid())

    def load_details(self,puuid):
        """한 사람의 랭크·레벨·전적을 따로 받아 최신 화면에 합친다."""
        try:
            ranked=self.client.get('/lol-ranked/v1/ranked-stats/'+puuid)
            summoner=self.client.get('/lol-summoner/v2/summoners/puuid/'+puuid) or {}
            queue_id=(self.current_queue or {}).get('id')
            matches=None
            if (self.current_queue or {}).get('mode')!='PRACTICETOOL':
                try:matches=fetch_queue_matches(self.client,puuid,queue_id)
                except Exception:matches=None
            if matches is None:matches=fetch_recent_matches(self.client,puuid)
            details=dict(rank=rank_label(ranked),ranks=rank_info(ranked),matches=matches,queue_for=queue_id,
                         summoner_level=summoner.get('summonerLevel'),tag=summoner.get('tagLine'))
            self.cache[puuid]=(time.monotonic(),details)
            with self.lock:latest=self.latest
            if latest:
                players=[{**p,**self.cache[p['puuid']][1]} if p.get('puuid') in self.cache else dict(p) for p in latest['players']]
                self.updated.emit({**latest,'players':players})
        except Exception:pass
        finally:
            with self.lock:self.pending.discard(puuid)

    def empty_icon(self):
        """Akari와 같은 미선택 아이콘: 클라이언트의 champion-icons/-1.png (리그 오브 레전드 아이콘)."""
        import os
        path=pathlib.Path(os.environ.get('LOCALAPPDATA',pathlib.Path.home()))/'pinglee'/'champion-icons'/'-1.png'
        if not path.is_file():
            content=self.client.get_champion_icon(-1)
            if content:
                try:
                    from PIL import Image
                    from io import BytesIO
                    Image.open(BytesIO(content)).verify()
                    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(content)
                except (OSError,ValueError):pass
        return str(path) if path.is_file() else None

    def map_icon_file(self,uri):
        """Akari 제목 줄처럼 현재 모드의 지도 아이콘(game-select-icon-hover)을 로컬에 저장한다."""
        import os,hashlib
        if not isinstance(uri,str) or not uri:return None
        suffix=pathlib.PurePosixPath(uri).suffix or '.png'
        path=pathlib.Path(os.environ.get('LOCALAPPDATA',pathlib.Path.home()))/'pinglee'/'map-icons'/(hashlib.sha1(uri.encode()).hexdigest()[:16]+suffix)
        if not path.is_file():
            content=self.client.get_asset(uri)
            if content:
                try:
                    if suffix!='.svg':
                        from PIL import Image
                        from io import BytesIO
                        Image.open(BytesIO(content)).verify()
                    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(content)
                except (OSError,ValueError):pass
        return str(path) if path.is_file() else None

    def icon_file(self,identifier):
        """클라이언트 프로필 아이콘을 로컬에 저장하고 경로를 돌려준다."""
        import os
        if type(identifier) is not int:return None
        path=pathlib.Path(os.environ.get('LOCALAPPDATA',pathlib.Path.home()))/'pinglee'/'profile-icons'/(str(identifier)+'.jpg')
        if not path.is_file():
            content=self.client.get_profile_icon(identifier)
            if content:
                from PIL import Image
                from io import BytesIO
                try:
                    Image.open(BytesIO(content)).verify()
                    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(content)
                except (OSError,ValueError):pass
        return str(path) if path.is_file() else None

    def load(self,raw):
        try:
            flow=self.client.get('/lol-gameflow/v1/session') or {}
            phase=flow.get('phase')
            selection=self.client.get('/lol-champ-select/v1/session') if phase=='ChampSelect' else None
            if selection:
                selection=dict(selection,myTeam=[dict(p) for p in selection.get('myTeam',[])])
                for player in selection['myTeam']:
                    identifier=player.get('summonerId')
                    if player.get('isAnonymous') or player.get('anonymous') or not identifier or identifier<=0:
                        continue
                    if identifier not in self.profiles:
                        self.profiles[identifier]=self.client.get('/lol-summoner/v1/summoners/'+str(identifier)) or {}
                    profile=self.profiles[identifier]
                    for key in ('gameName','tagLine','displayName','puuid'):
                        if profile.get(key):player[key]=profile[key]
            me=self.client.get('/lol-summoner/v1/current-summoner') or {}
            lobby=None
            if phase in ('Lobby','Matchmaking','ReadyCheck'):
                raw={}
                value=self.client.get('/lol-lobby/v2/lobby')
                if value:
                    lobby=dict(value,members=[dict(p) for p in value.get('members',[])])
                    for member in lobby['members']:
                        identifier=member.get('summonerId')
                        if member.get('isBot') or member.get('isSpectator'):continue
                        if me.get('puuid') and member.get('puuid')==me.get('puuid'):
                            profile=me
                        elif identifier and identifier>0:
                            if identifier not in self.profiles:
                                self.profiles[identifier]=self.client.get('/lol-summoner/v1/summoners/'+str(identifier)) or {}
                            profile=self.profiles[identifier]
                        else:profile={}
                        for key in ('gameName','tagLine','displayName','puuid','summonerLevel','profileIconId'):
                            if profile.get(key) is not None:member[key]=profile[key]
            players=roster(raw,flow,selection,lobby)
            from companion_model import display_name
            me_name=display_name(me)
            for player in players:
                if player.get('client_only') and not player.get('bot') and not player.get('copy_name'):
                    identifier=player.get('summoner_id')
                    if identifier and identifier>0:
                        if identifier not in self.profiles:self.profiles[identifier]=self.client.get('/lol-summoner/v1/summoners/'+str(identifier)) or {}
                        profile=self.profiles[identifier]
                        full_name=display_name(profile)
                        if full_name:player['name']=full_name;player['copy_name']=full_name
                if player.get('lobby'):
                    path=self.icon_file(player.get('profile_icon'))
                    if path:player['profile_path']=path
                if me_name and player.get('copy_name')==me_name:
                    player['puuid']=player.get('puuid') or me.get('puuid')
                player['self']=bool(me.get('puuid') and player.get('puuid')==me.get('puuid'))
                cached=self.cache.get(player.get('puuid'))
                if cached:player.update(cached[1])
                if not player.get('bot') and not player.get('puuid'):
                    player.update(rank='Unranked',matches=[])
            account=dict(name=me.get('gameName') or me.get('displayName') or '',tag=me.get('tagLine') or '',icon=self.icon_file(me.get('profileIconId')),
                level=me.get('summonerLevel'),xp=(me.get('xpSinceLastLevel') or 0)/me['xpUntilNextLevel'] if me.get('xpUntilNextLevel') else 0) if me else None
            queue=(flow.get('gameData') or {}).get('queue') or {}
            if not getattr(self,'queues_loaded',False):
                from companion_model import set_client_queues
                queues=self.client.get('/lol-game-queues/v1/queues')
                if queues:set_client_queues(queues);self.queues_loaded=True
            current=dict(id=queue.get('id'),mode=queue.get('gameMode') or (raw.get('gameData') or {}).get('gameMode'),
                         name=queue.get('name') or (flow.get('map') or {}).get('gameModeShortName'),map=(flow.get('map') or {}).get('name'),
                         icon=self.map_icon_file(((flow.get('map') or {}).get('assets') or {}).get('game-select-icon-hover')))
            self.current_queue=current
            global EMPTY_ICON
            if EMPTY_ICON is None and phase=='ChampSelect':EMPTY_ICON=self.empty_icon() or ''
            payload=dict(players=players,phase=phase,game_data=raw.get('gameData',{}),me=account,queue=current,connection=self.connection(me,account,phase))
            with self.lock:self.latest=payload
            self.updated.emit(payload)
            for player in players:
                puuid=player.get('puuid')
                if player.get('bot') or not puuid:continue
                cached=self.cache.get(puuid)
                if cached and time.monotonic()-cached[0]<120 and cached[1].get('queue_for')==current.get('id'):continue
                with self.lock:
                    if puuid in self.pending:continue
                    self.pending.add(puuid)
                threading.Thread(target=self.load_details,args=(puuid,),daemon=True).start()
        except Exception:
            self.updated.emit(dict(players=roster(raw),phase=None,game_data=raw.get('gameData',{}),connection=self.connection({},None,None)))
        finally:
            self.completed.emit()


def is_bot(player):
    name=str(player.get('copy_name') or player.get('name') or '')
    return bool(player.get('bot')) or name.upper().endswith('#BOT')


class CompanionWindow(QMainWindow):
    def __init__(self,overlay):
        super().__init__()
        import theme
        theme.install()
        from companion_chrome import load_fonts
        load_fonts()
        self.overlay=overlay;self.cards={};self.signature=None
        self.setWindowTitle('pingulee');self.resize(1360,850);self.setMinimumSize(840,600)
        root=__import__('paths').resource_root()
        self.setWindowIcon(QIcon(str(root/'assets/pingulee.ico')))
        self.setStyleSheet('''
          QMainWindow,QWidget {background:#141416;color:#dddddf;font-family:"Pretendard Variable","Inter","Malgun Gothic";font-size:11px;}
          QFrame#sidebar {background:#101012;border-right:1px solid #232327;}
          QLabel {background:transparent;}
          QLabel#brand {font-size:18px;font-weight:700;color:#eeeeef;}
          QLabel#heading {font-size:17px;font-weight:700;color:#f0f0f2;}
          QLabel#muted {color:#85858e;font-size:10px;}
          QLabel#emptyState {color:rgba(255,255,255,0.85);font-size:16px;}
          QLabel#nickname {color:#dedee5;font-size:12px;font-weight:700;}
          QLabel#rank {color:#a7a6ba;font-size:10px;}
          QLabel#summary {color:#54c6bb;font-size:11px;font-weight:600;padding:2px 0;}
          QLabel#team {font-size:13px;font-weight:700;padding:2px 0;}
          QLabel#akariTeam {font-size:16px;font-weight:700;color:#ffffff;}
          QLabel#akariTeamRate {font-size:14px;font-weight:700;}
          QLabel#akariTeamKda {font-size:14px;color:rgba(255,255,255,0.85);}
          QFrame#playerCard {background:#171717;border:1px solid #2f2f2f;border-radius:4px;}
          QFrame#playerCard QWidget {background:transparent;}
          QFrame#playerCard QLabel#levelBadge {background:rgba(0,0,0,0.5);color:#ffffff;font-size:10px;border-radius:4px;padding:0 4px;}
          QLabel#akariRank {font-size:11px;}
          QLabel#akariStat {font-size:13px;font-weight:700;}
          QFrame#playerCard QLabel#selfTag {background:#37246c;color:#ffffff;font-size:11px;border-radius:3px;padding:1px 4px;}
          QPushButton#kebab {border:0;background:transparent;color:rgba(255,255,255,0.6);font-size:16px;font-weight:700;padding:0;}
          QFrame#playerCard QPushButton#kebab:hover {background:rgba(255,255,255,0.09);border-radius:3px;}
          QFrame#playerCard QFrame#historyWin {background:#20324f;border-radius:4px;}
          QFrame#playerCard QFrame#historyLoss {background:#4e2423;border-radius:4px;}
          QFrame#playerCard QFrame#historyNeutral {background:#3a3a3a;border-radius:4px;}
          QLabel#historyQueue {font-size:12px;color:rgba(255,255,255,0.85);}
          QLabel#historyDate {font-size:10px;color:rgba(255,255,255,0.8);}
          QLabel#historyKda {font-size:12px;color:rgba(255,255,255,0.85);}
          QFrame#playerCard QLabel#historyEmpty {background:#232323;border-radius:4px;color:rgba(255,255,255,0.6);font-size:12px;}
          QFrame#winRow {background:#263334;border-left:2px solid #54b4a4;border-radius:3px;}
          QFrame#lossRow {background:#342a2e;border-left:2px solid #bb6b7c;border-radius:3px;}
          QLabel#matchMode {font-size:9px;color:#cbcad1;}
          QLabel#matchDate {font-size:8px;color:#898891;}
          QLabel#matchKda {font-size:10px;color:#eeeeef;}
          QPushButton {background:transparent;border:0;border-radius:5px;padding:10px;color:#a9a9b1;text-align:left;}
          QPushButton:hover {background:#242427;color:#ededf0;}
          QPushButton#activeNav {background:#202023;color:#f3f3f5;border-left:3px solid #8dd15c;border-top-left-radius:0;border-bottom-left-radius:0;}
          QPushButton#copyButton {padding:1px;border:0;background:transparent;}
          QPushButton#copyButton:hover {background:#3b3b42;border-radius:3px;}
          QPushButton#copyButton:disabled {background:transparent;}
          QScrollArea,QWidget#historyHost {border:0;background:transparent;}
          QScrollBar:vertical {background:transparent;width:5px;margin:1px 0;}
          QScrollBar::handle:vertical {background:#4b4b54;border-radius:2px;min-height:24px;}
          QScrollBar::handle:vertical:hover {background:#71717d;}
          QScrollBar::add-line:vertical,QScrollBar::sub-line:vertical {height:0;}
          QScrollBar::add-page:vertical,QScrollBar::sub-page:vertical {background:transparent;}
          QStatusBar {color:#85858e;background:#141416;}
        ''')
        central=QWidget();self.setCentralWidget(central);layout=QHBoxLayout(central);layout.setContentsMargins(0,0,0,0);layout.setSpacing(0)
        sidebar=QFrame();sidebar.setObjectName('sidebar');sidebar.setFixedWidth(164)
        side=QVBoxLayout(sidebar);side.setContentsMargins(8,19,8,14);side.setSpacing(7)
        brand_row=QHBoxLayout();brand_row.setContentsMargins(8,0,0,0);brand_row.setSpacing(8)
        logo=QLabel();image=QPixmap(str(root/'assets/pingulee.png'))
        if not image.isNull():logo.setPixmap(image.scaled(28,28,Qt.KeepAspectRatio,Qt.SmoothTransformation))
        brand_row.addWidget(logo);brand=QLabel('pingulee');brand.setObjectName('brand');brand_row.addWidget(brand,1);side.addLayout(brand_row)
        side.addSpacing(20)
        ongoing=QPushButton(tr('Ongoing Game'));ongoing.setObjectName('activeNav');side.addWidget(ongoing)
        side.addStretch(1)
        preferences=QPushButton('Settings');preferences.clicked.connect(self.open_settings);side.addWidget(preferences)
        layout.addWidget(sidebar)
        content=QWidget();body=QVBoxLayout(content);body.setContentsMargins(0,0,0,0);body.setSpacing(0)
        top=QHBoxLayout();self.heading=QLabel(tr('Ongoing Game'));self.heading.setObjectName('heading');top.addWidget(self.heading)
        top.addStretch(1);self.caption=QLabel('');self.caption.setObjectName('muted');top.addWidget(self.caption);body.addLayout(top)
        # Akari 빈 화면: 회색 게임패드 아이콘 아래 16px 글씨
        self.empty_box=QWidget();empty_layout=QVBoxLayout(self.empty_box);empty_layout.setSpacing(10);empty_layout.addStretch(1)
        self.empty_icon_label=QLabel();self.empty_icon_label.setAlignment(Qt.AlignCenter)
        from companion_chrome import tinted_icon
        icon=tinted_icon('games_24_filled',60,'#5c5c63')
        if icon is not None:self.empty_icon_label.setPixmap(icon)
        empty_layout.addWidget(self.empty_icon_label)
        self.empty=QLabel(tr('Match history appears when a game starts'));self.empty.setObjectName('emptyState');self.empty.setAlignment(Qt.AlignCenter)
        empty_layout.addWidget(self.empty);empty_layout.addStretch(1)
        # 진행 중인 게임 페이지(빈 화면 + 카드)와 전적 페이지를 바꿔 가며 보여 준다.
        self.page='ongoing'
        self.ongoing_page=QWidget();ongoing_layout=QVBoxLayout(self.ongoing_page);ongoing_layout.setContentsMargins(0,0,0,0);ongoing_layout.setSpacing(0)
        ongoing_layout.addWidget(self.empty_box,1);body.addWidget(self.ongoing_page,1)
        self.scroll=QScrollArea();self.scroll.setObjectName('panelScroll');self.scroll.setWidgetResizable(True);self.scroll.setFrameShape(QFrame.NoFrame)
        outer=QWidget();outer.setObjectName('panelOuter');self.outer_layout=QHBoxLayout(outer);self.outer_layout.setContentsMargins(0,0,0,0)
        self.host=QWidget();self.host.setObjectName('panelHost');self.host_layout=QVBoxLayout(self.host);self.host_layout.setContentsMargins(16,16,16,16);self.host_layout.setSpacing(16)
        self.outer_layout.addWidget(self.host,1);self.scroll.setWidget(outer)
        self.teams={};self.players={};self.is_lobby=False;self.layout_key=None
        ongoing_layout.addWidget(self.scroll,1);self.scroll.hide()
        from match_history_page import MatchHistoryPage
        self.history_page=MatchHistoryPage(self);self.history_page.hide();body.addWidget(self.history_page,1)
        layout.addWidget(content,1)
        self.heading.hide();self.caption.hide()
        from companion_chrome import WindowChrome
        self._chrome=WindowChrome(self)
        self.feed=DashboardFeed(overlay);self.feed.updated.connect(self.update_players);self.feed.poll()
        # 닫을 때 위치·크기를 기억하고 다음에 그대로 연다.
        from window_memory import remember
        remember(self,'companion')

    def show_page(self,page):
        """사이드바 메뉴: 'history'(전적) 또는 'ongoing'(진행 중인 게임)."""
        self.page=page
        self.history_page.setVisible(page=='history');self.ongoing_page.setVisible(page!='history')
        if hasattr(self,'_chrome'):
            self._chrome.set_active(page)
            # 전적 페이지는 자기 머리글이 있으므로 진행 중인 게임 제목 줄을 숨긴다.
            self._chrome.titlebar.setVisible(page!='history')
        if page=='history':self.history_page.refresh()
        elif getattr(self,'last_payload',None) is not None:self.update_players(self.last_payload)

    def open_settings(self,page=None):
        """Blitz처럼 창 안에 고정된 설정 패널을 띄운다 (닫기 버튼으로만 닫힘)."""
        panel=getattr(self,'settings_panel',None)
        if panel is None:
            from settings_panel import SettingsPanel
            panel=self.settings_panel=SettingsPanel(self,self.centralWidget())
        panel.open(page)

    def apply_theme(self):
        """테마를 바꾸면 그림으로 그린 카드들을 다시 만든다."""
        self.signature=None;self.layout_key=None
        payload=getattr(self,'last_payload',None)
        if payload is not None:self.update_players(payload)
        if hasattr(self,'history_page'):self.history_page.render()
        self.update()

    def retranslate(self):
        """언어를 바꾸면 사이드바·제목·카드·트레이 메뉴를 바로 새 언어로 다시 그린다."""
        if hasattr(self,'_chrome'):self._chrome.apply_labels()
        if hasattr(self,'history_page'):
            self.history_page.retranslate()
        self.signature=None;self.layout_key=None
        payload=getattr(self,'last_payload',None)
        if payload is not None:self.update_players(payload)
        overlay=self.overlay
        try:
            if hasattr(overlay,'_refresh_tray_menu'):overlay._refresh_tray_menu()
        except Exception:pass
        editor=getattr(getattr(overlay,'widget',None),'_layout_editor',None)
        from i18n import tr
        button=getattr(editor,'button',None)
        if button is not None:button.setText(tr('Save'))
        handle=getattr(editor,'handle',None)
        if handle is not None:handle.setToolTip(tr('Edit position and size'))

    def change_setting(self,key,value,checkbox):
        from feature_settings import settings
        try:
            if key=='spell_overlay':settings().set_many({'spell_overlay':value,'enemy_ultimate':value})
            else:settings().set(key,value)
        except OSError:
            checkbox.blockSignals(True);checkbox.setChecked(settings().enabled(key));checkbox.blockSignals(False)
            self.statusBar().showMessage(tr('Could not save settings. Check folder permissions.'),5000)
            return
        widget=self.overlay.widget
        if hasattr(widget,'set_snapshot'):widget.set_snapshot(widget.snapshot)
        if hasattr(widget,'update'):widget.update()
        self.statusBar().showMessage(tr('Settings saved'),2000)

    def update_players(self,payload):
        self.last_payload=payload
        connection=payload.get('connection')
        if hasattr(self,'_chrome'):
            if connection is not None:self._chrome.set_connection(connection)
            elif payload.get('me'):self._chrome.set_profile(payload['me'])
        connected=(connection or {}).get('state','connected')=='connected'
        self.empty.setText(tr('No ongoing game') if connected else tr('Not connected to the client'))
        # League Akari처럼 봇은 카드로 보여주지 않는다(전적이 없는 계정).
        players=[p for p in payload.get('players',[]) if not is_bot(p)]
        phase=payload.get('phase')
        # 게임이 끝나면 전적을 다시 읽어 LP를 기록한다 (전적 창을 안 열어도 LP 기록이 쌓이게).
        previous=getattr(self,'_last_phase',None);self._last_phase=phase
        if previous in ('InProgress','WaitingForStats','PreEndOfGame') and phase not in ('InProgress','WaitingForStats','PreEndOfGame'):
            from PySide6.QtCore import QTimer
            QTimer.singleShot(15000,lambda:self.history_page.refresh(force=True))
        queue=payload.get('queue')
        if queue and queue!=getattr(self,'current_queue',None):
            self.current_queue=queue
            for card in self.cards.values():card.history_signature=None
        # 진행 중인 게임(로비·챔피언 선택·인게임)이 있으면 탭을 켜고, 새로 잡히면 그 탭으로 자동 이동한다.
        in_game=bool(players) or phase in ('Lobby','Matchmaking','ReadyCheck','ChampSelect','GameStart','InProgress','Reconnect','WaitingForStats','PreEndOfGame')
        had_game=getattr(self,'_had_game',False);self._had_game=in_game
        if hasattr(self,'_chrome'):
            self._chrome.set_ongoing_available(in_game)
            if in_game and not had_game and self.page!='ongoing':
                self.show_page('ongoing')  # 게임이 잡히면 자동 이동
            elif not in_game and had_game and self.page=='ongoing':
                self.show_page('history')  # 게임이 끝나면 전적으로 돌아간다
        is_lobby=phase in ('Lobby','Matchmaking','ReadyCheck')
        self.heading.setText(tr('Lobby') if is_lobby else tr('Champ Select') if phase=='ChampSelect' else tr('Ongoing Game'))
        mode=(payload.get('game_data') or {}).get('gameMode') or (queue or {}).get('mode')
        from companion_model import QUEUE_NAMES
        mode_label=tr('Practice Tool') if mode=='PRACTICETOOL' else QUEUE_NAMES.get((queue or {}).get('id')) or {'CLASSIC':"Summoner's Rift",'ARAM':'Howling Abyss','CHERRY':'Arena'}.get(mode,'')
        # Akari 제목: 클라이언트 언어의 모드 이름 · 맵 이름 (같으면 하나만)
        client_mode,client_map=(queue or {}).get('name'),(queue or {}).get('map')
        if client_mode or client_map:
            mode_label=' · '.join(x for x in ((client_mode,) if client_mode==client_map else (client_mode,client_map)) if x)
        self.caption.setText(mode_label)
        self.empty_box.setVisible(not bool(players));self.scroll.setVisible(bool(players))
        signature=(phase,tuple((p['key'],p.get('team')) for p in players))
        if signature!=self.signature:
            self.signature=signature
            for card in self.cards.values():card.setParent(None);card.deleteLater()
            self.cards={};self.teams={}
            for player in players:
                self.cards[player['key']]=PlayerCard(self,player)
                self.teams.setdefault(player['team'],[]).append(player['key'])
            self.is_lobby=is_lobby;self.layout_key=None
        self.players={p['key']:p for p in players}
        for player in players:
            if player['key'] in self.cards:self.cards[player['key']].update_player(player)
        own=next((p.get('team') for p in players if p.get('self')),None)
        team_name={'ORDER':tr('Blue Team'),'CHAOS':tr('Red Team'),'LOBBY':tr('Lobby')}
        if self.page=='ongoing':
            self._chrome.titlebar.set_map_icon((queue or {}).get('icon') if players else None)
            self._chrome.titlebar.title.setText(' · '.join(x for x in (mode_label or self.heading.text(),team_name.get(own,'') if own!='LOBBY' else '') if x))
        self.relayout()
        self.update_team_stats()

    def connection_changed(self):
        """Disconnect/다시 연결 직후 바로 화면을 바꾼다."""
        self.signature=None
        self.update_players(dict(players=[],phase=None,connection=self.feed.connection({},None,None) if self.feed.client.disconnected else None))
        self.feed.poll()

    def columns(self):
        """Akari OngoingGamePanel.columnsNeed: 창 폭에 들어가는 열 수와 팀 인원 중 작은 값."""
        width=self.scroll.viewport().width()
        if not self.isVisible() and hasattr(self,'_chrome'):width=self.width()-self._chrome.sidebar.width()
        allowed=next((col for col in (8,7,6,5,4,3) if width>PlayerCard.WIDTH*(col+.25)),2)
        return min(allowed,max([len(v) for v in self.teams.values()] or [1]))

    def relayout(self):
        if not self.cards:return
        cols=self.columns()
        lines=-(-max(len(v) for v in self.teams.values())//cols)
        two_teams=not self.is_lobby and set(self.teams)<= {'ORDER','CHAOS'}
        fill=two_teams and lines==1
        viewport=self.scroll.viewport().height() if self.isVisible() else self.height()-36
        height=min(1200,max(500,viewport))
        key=(self.signature,cols,fill,height if fill else None)
        if key==self.layout_key:return
        self.layout_key=key
        for card in self.cards.values():card.setParent(None)
        while self.host_layout.count():
            item=self.host_layout.takeAt(0)
            if item.widget():item.widget().deleteLater()
        self.team_headers={};self.premade_holders={};self.premade_badges={}
        team_name={'ORDER':tr('Blue Team'),'CHAOS':tr('Red Team'),'LOBBY':tr('Lobby')}
        dot_color={'ORDER':'#40c1ff','CHAOS':'#ff3333'}
        for team,keys in self.teams.items():
            section=QWidget();section.setObjectName('teamSection')
            box=QVBoxLayout(section);box.setContentsMargins(0,0,0,0);box.setSpacing(8)
            header=QHBoxLayout();header.setSpacing(0);header.setContentsMargins(0,0,0,0)
            dot=QLabel();dot.setFixedSize(10,10)
            dot.setStyleSheet(f"background:{dot_color.get(team,'#d4d4d4')};border:1px solid rgba(255,255,255,0.2);border-radius:5px;")
            header.addWidget(dot,0,Qt.AlignVCenter);header.addSpacing(8)
            title=QLabel(team_name.get(team,team));title.setObjectName('akariTeam');header.addWidget(title);header.addSpacing(12)
            rate=QLabel();rate.setObjectName('akariTeamRate');header.addWidget(rate)
            bar=QFrame();bar.setFixedSize(1,12);bar.setStyleSheet('background:rgba(255,255,255,0.15);');header.addSpacing(8);header.addWidget(bar,0,Qt.AlignVCenter);header.addSpacing(8)
            kda=QLabel();kda.setObjectName('akariTeamKda');header.addWidget(kda)
            badges=QHBoxLayout();badges.setSpacing(4);header.addSpacing(10);header.addLayout(badges);header.addStretch(1)
            self.team_headers[team]=(rate,kda)
            self.premade_holders=getattr(self,'premade_holders',{});self.premade_holders[team]=badges
            box.addLayout(header)
            grid_host=QWidget();grid=QGridLayout(grid_host);grid.setContentsMargins(0,0,0,0);grid.setHorizontalSpacing(4);grid.setVerticalSpacing(8)
            for index,player_key in enumerate(keys):
                card=self.cards[player_key];card.setFixedWidth(PlayerCard.WIDTH)
                if fill:
                    card.setMinimumHeight(0);card.setMaximumHeight(16777215);card.setSizePolicy(QSizePolicy.Fixed,QSizePolicy.Expanding)
                else:card.setFixedHeight(375)
                grid.addWidget(card,index//cols,index%cols,Qt.AlignLeft|Qt.AlignTop if not fill else Qt.AlignLeft)
            grid.setColumnStretch(cols,1)
            box.addWidget(grid_host,1 if fill else 0)
            if fill:section.setSizePolicy(QSizePolicy.Preferred,QSizePolicy.Ignored)
            self.host_layout.addWidget(section,1 if fill else 0)
        if fill and len(self.teams)==1:
            spacer=QWidget();spacer.setSizePolicy(QSizePolicy.Preferred,QSizePolicy.Ignored);self.host_layout.addWidget(spacer,1)
        if not fill:self.host_layout.addStretch(1)
        # 한 줄 4장 이상이면 Akari처럼 내용 폭에 맞춰 가운데, 아니면 왼쪽부터
        width=cols*PlayerCard.WIDTH+(cols-1)*4+32
        if cols>=4:self.host.setFixedWidth(width)
        else:self.host.setMinimumWidth(width);self.host.setMaximumWidth(16777215)
        self.outer_layout.setAlignment(self.host,Qt.AlignHCenter if cols>=4 else Qt.Alignment())
        if fill:self.host.setFixedHeight(height)
        else:self.host.setMinimumHeight(0);self.host.setMaximumHeight(16777215)

    def update_team_stats(self):
        """Akari TeamTagsArea: 팀 합산 승률과 KDA (연습·다시하기 제외)."""
        current=getattr(self,'current_queue',None)
        for team,(rate,kda) in getattr(self,'team_headers',{}).items():
            wins=games=kills=deaths=assists=0
            for key in self.teams.get(team,[]):
                matches=[m for m in (self.players.get(key,{}).get('matches') or []) if same_queue(m,current)]
                for m in matches:
                    if m.get('mode')=='PRACTICETOOL' or type(m.get('win')) is not bool:continue
                    games+=1;wins+=m['win'];kills+=m.get('kills') or 0;deaths+=m.get('deaths') or 0;assists+=m.get('assists') or 0
            ratio=wins/games if games else 0
            rate.setText(f'{round(ratio*100)}%');rate.setStyleSheet('color:#4cc69d' if ratio>=.5 else 'color:#ff6161')
            kda.setText(f'{(kills+assists)/max(1,deaths):.2f}')
        self.update_premades()

    PREMADE_COLORS=('#e3e300','#ff9c3a','#5fd1ff','#ff6bd6')

    def update_premades(self):
        """듀오·프리메이드: 카드 테두리와 오른쪽 위 삼각형을 같은 색으로, 팀 머리글에 'Premade N'."""
        from companion_model import premade_groups
        groups=premade_groups(getattr(self,'teams',{}) or {},getattr(self,'players',{}) or {})
        colors={}
        counts={}
        for index,(team,keys) in enumerate(groups):
            color=self.PREMADE_COLORS[len([g for g in groups[:index]])%len(self.PREMADE_COLORS)]
            for key in keys:colors[key]=color
            counts.setdefault(team,[]).append((len(keys),color))
        for key,card in getattr(self,'cards',{}).items():
            card.set_premade(colors.get(key))
        for team,badges in getattr(self,'premade_badges',{}).items():
            for label in badges:label.deleteLater()
        self.premade_badges={}
        for team,holder in getattr(self,'premade_holders',{}).items():
            labels=[]
            for size,color in counts.get(team,[]):
                label=QLabel(tr('Premade')+' '+str(size));label.setObjectName('premadeBadge')
                label.setStyleSheet(f'background:{color};color:#000000;border-radius:3px;padding:0 5px;font-size:11px;')
                holder.addWidget(label);labels.append(label)
            self.premade_badges[team]=labels

    def resizeEvent(self,event):
        super().resizeEvent(event)
        if getattr(self,'cards',None):self.relayout()

    def nativeEvent(self,event_type,message):
        chrome=getattr(self,'_chrome',None)
        if chrome is not None and event_type==b'windows_generic_MSG':
            code=chrome.hit_test(message)
            if code is not None:return True,code
        return super().nativeEvent(event_type,message)

    def showEvent(self,event):
        super().showEvent(event)
        root=__import__('paths').resource_root()
        from window_icon import apply
        apply(self,root/'assets/pingulee.ico')
        from companion_chrome import disable_native_corners
        disable_native_corners(self)

    def add_half(self,section):
        # 내용 크기와 상관없이 두 팀이 정확히 반씩 차지하도록 세로 크기 힌트를 무시한다.
        section.setSizePolicy(QSizePolicy.Preferred,QSizePolicy.Ignored)
        self.host_layout.addWidget(section,1)

    def closeEvent(self,event):
        import app_settings
        if app_settings.get('minimize_to_tray'):
            self.hide();event.ignore();return
        # 트레이로 최소화를 끄면 닫기 버튼이 프로그램을 끝낸다.
        event.accept()
        quit=getattr(self.overlay,'_quit',None)
        if callable(quit):quit()
        else:QApplication.quit()
