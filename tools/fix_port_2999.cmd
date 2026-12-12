@echo off
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -Verb RunAs -FilePath '%~f0'"
  exit /b
)
echo Releasing LoL live data port 2999 from Windows reservation...
netsh int ipv4 set dynamic tcp start=49152 num=16384
netsh int ipv6 set dynamic tcp start=49152 num=16384
net stop winnat
net start winnat
echo.
echo Reserved port ranges now:
netsh int ipv4 show excludedportrange protocol=tcp
echo.
echo Done. Restart League of Legends. If 2999 is still inside a range above, reboot the PC.
pause
