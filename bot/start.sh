#!/bin/sh
# Запуск бота на Mac/Linux: в терминале  sh start.sh
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Сначала установите Node.js: https://nodejs.org"
  exit 1
fi

if [ ! -f token.txt ]; then
  printf "Вставьте токен от @BotFather и нажмите Enter: "
  read T
  echo "$T" > token.txt
fi

if [ ! -f webapp.txt ]; then
  printf "Ссылка на миниапку https://... (Enter — пропустить): "
  read U
  echo "$U" > webapp.txt
fi

echo
echo "Запускаю бота... Остановить: Ctrl+C."
echo "Если токен ввели с ошибкой — удалите token.txt и запустите снова."
echo
BOT_TOKEN="$(cat token.txt)" WEBAPP_URL="$(cat webapp.txt 2>/dev/null)" node bot.js
