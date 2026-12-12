"""다시 실행하면 기존 대시보드를 여는 로컬 연결."""
from PySide6.QtCore import QObject,Signal
from PySide6.QtNetwork import QLocalServer,QLocalSocket


class SingleInstance(QObject):
    requested=Signal()

    def __init__(self,parent=None):
        super().__init__(parent)
        self.server=QLocalServer(self)
        self.server.setSocketOptions(QLocalServer.UserAccessOption)
        self.server.newConnection.connect(self.receive)

    def claim(self,startup=False):
        name='pinglee-dashboard-v1'
        socket=QLocalSocket(self)
        socket.connectToServer(name)
        if socket.waitForConnected(500):
            socket.write(b'startup' if startup else b'show')
            socket.waitForBytesWritten(500)
            socket.disconnectFromServer()
            return False
        return self.server.listen(name)

    def receive(self):
        while self.server.hasPendingConnections():
            socket=self.server.nextPendingConnection()
            def consume(socket=socket):
                data=bytes(socket.readAll())
                if data==b'show':self.requested.emit()
                socket.disconnectFromServer();socket.deleteLater()
            socket.readyRead.connect(consume)
            if socket.bytesAvailable():consume()
