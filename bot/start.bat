@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Сначала установите Node.js с сайта https://nodejs.org и запустите этот файл снова.
  pause
  exit /b 1
)

if exist token.txt goto have_token
echo Вставьте токен от @BotFather (правая кнопка мыши = вставить) и нажмите Enter:
set /p TOKEN="> "
>token.txt echo %TOKEN%
:have_token
set /p BOT_TOKEN=<token.txt

if exist webapp.txt goto have_url
echo Ссылка на миниапку https://... (можно просто нажать Enter и пропустить):
set /p URL="> "
>webapp.txt echo %URL%
:have_url
set /p WEBAPP_URL=<webapp.txt

echo.
echo Запускаю бота... Остановить: закрыть это окно или Ctrl+C.
echo Если токен ввели с ошибкой — удалите файл token.txt и запустите снова.
echo.
node bot.js
pause
