@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo 충남·부여 교육 뉴스 브리핑 서버를 시작합니다...
echo 브라우저에서 http://localhost:3456 으로 접속하세요.
start "" "http://localhost:3456"
node server.js
pause
