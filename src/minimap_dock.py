"""Place the overlay immediately to the left of the standard minimap."""
def position(widget):
    from PySide6.QtWidgets import QApplication
    from PySide6.QtCore import QPoint
    from chat_ocr import game_rect
    rect = game_rect()
    if rect:
        x,y,w,h = rect
        screen = QApplication.screenAt(QPoint(x+w//2,y+h//2)) or widget.screen()
        scale = screen.devicePixelRatio()
        origin = screen.geometry().topLeft()
        # Qt coordinates are logical; game client coordinates are physical.
        right = origin.x()+(x+w-origin.x()*scale)/scale
        bottom = origin.y()+(y+h-origin.y()*scale)/scale
        side = h*.285/scale
    else:
        bounds = widget.screen().availableGeometry()
        right,bottom = bounds.right()+1,bounds.bottom()+1
        side = bounds.height()*.285
    widget.move(round(right-side-widget.width()-10),round(bottom-widget.height()-44))
