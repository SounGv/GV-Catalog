@echo off
chcp 65001 >nul
title GV print agent
cd /d "%~dp0"
if not exist "%~dp0gv-print-agent.ps1" goto missing
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0gv-print-agent.ps1"
pause
exit /b 0

:missing
echo.
echo  ไม่พบไฟล์ gv-print-agent.ps1 ในโฟลเดอร์เดียวกับไฟล์นี้
echo  น่าจะเปิดไฟล์นี้จากในไฟล์ zip โดยยังไม่ได้คลายไฟล์
echo.
echo  วิธีแก้: ปิดหน้าต่างนี้ แล้วคลิกขวาที่ไฟล์ zip เลือก Extract All
echo  คลายไว้เช่น C:\gv-print-agent แล้วดับเบิลคลิก GV-Print.bat ในโฟลเดอร์นั้น
echo.
pause
exit /b 1
