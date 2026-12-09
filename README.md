<div align="center">

<img src="src/assets/generated/icon.png" width="110" alt="Sipsitter logo">

# Sipsitter

**Laddoo, your little sipsitter, walks onto your screen to remind you to drink water and take breaks.**

🌐 [sipsitter.web.app](https://sipsitter.web.app)

[![Download](https://img.shields.io/badge/Download-v1.4.0-1f8ee0?style=for-the-badge)](https://github.com/Sabariks092/hyderation-buddy/releases/download/v1.4.0/Sipsitter-Setup-1.4.0.exe)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-4cb6f5?style=for-the-badge&logo=windows&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-33-19324a?style=for-the-badge&logo=electron&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-2c8a62?style=for-the-badge)

<br>

<img src="src/assets/generated/lavender/preview.png" width="150" alt="Lavender">
<img src="src/assets/generated/mint/preview.png" width="150" alt="Mint">
<img src="src/assets/generated/pearl/preview.png" width="150" alt="Pearl">
<img src="src/assets/generated/ruby/preview.png" width="150" alt="Ruby">
<img src="src/assets/generated/scarlet/preview.png" width="150" alt="Scarlet">

</div>

---

## 💧 What it does

Sipsitter lives quietly in your system tray. When it is time for water, Laddoo walks in from the
edge of your screen in one of five looks, waves, and shows a friendly message. Click
**I drank it**, snooze, or dismiss, and Laddoo walks away again.

<div align="center">
<img src="docs/reminder.png" width="420" alt="A water reminder card from Laddoo">
</div>

## 🧘 Break reminders (new in 1.4)

Laddoo also reminds you to step away from the screen. She walks in, does a big stretch with you and
shows a calm green card: tap **I took a break** and she keeps count for the day.

- ⏰ **At a set time:** once, every day, Mon–Fri, or the days you pick (lunch, an evening walk…)
- 🔁 **Every few minutes:** every 20, 45, 60 minutes or any interval, between the hours you work, on the days you choose
- ⚡ **One-click presets:** hourly break, stretch every 45 min, 20-20-20 eye break, lunch at 1 PM, evening walk
- 💬 **Your own words:** each break can have its own name and message
- 🤝 **Plays nicely with water reminders:** a break that comes due while a water reminder is showing waits its turn

<div align="center">
<img src="docs/break-reminder.png" width="420" alt="A green break reminder card from Laddoo">
</div>

## ✨ Features

| | |
|---|---|
| 🧘 **Break reminders** | Set like alarms (once, every day, chosen days) or every few minutes, with presets |
| 🚶‍♀️ **Meet Laddoo** | Your hand-drawn assistant in five looks, with smooth walk, turn, wave and idle animations |
| 📊 **Hydration dashboard** | A 7-day chart of your glasses per day, today's total, weekly total and daily average |
| ⏰ **Flexible schedule** | Remind every 1 to 480 minutes, with one-click presets from 15 minutes to 2 hours |
| 🌙 **Quiet hours** | No reminders during the hours you choose, or while your PC is locked |
| 💬 **Your own messages** | 30 built-in messages plus any you write yourself, with `{name}` for your name |
| 🎭 **Pick Laddoo's look** | A surprise look each time, take turns in order, or always the same one |
| 😴 **Snooze and pause** | Snooze a reminder for a few minutes or pause everything for an hour from the tray |
| 🚀 **Starts with Windows** | Launches silently in the tray and begins reminding straight away |
| 🔒 **Private** | Everything stays on your PC. No account, no internet connection, no tracking |

## 📸 Screenshots

<div align="center">

**Dashboard: your week at a glance**

<img src="docs/dashboard.png" width="720" alt="Settings window with the hydration dashboard: a bar chart of glasses per day, today's total and a reset button">

<br><br>

**Choose Laddoo's look**

<img src="docs/avatars.png" width="720" alt="Choosing Laddoo's look: Lavender, Mint, Pearl, Ruby and Scarlet">

<br><br>

**Breaks your way**

<img src="docs/breaks.png" width="720" alt="Break reminder settings with presets and a list of scheduled breaks">

</div>

## 📥 Install

1. [Download the Sipsitter installer](https://github.com/Sabariks092/hyderation-buddy/releases/download/v1.4.0/Sipsitter-Setup-1.4.0.exe).
2. Run the installer and follow the steps.
3. Laddoo greets you a few seconds after the first launch. After that, look for the Sipsitter icon in the system tray.

> **Windows SmartScreen:** the installer is not code-signed, so Windows may show a "Windows protected your PC"
> notice. Choose **More info → Run anyway**.

## 🎮 Using it

- **Tray icon, left click:** open settings and the dashboard.
- **Tray icon, right click:** remind me now, take a break now, log a glass, pause for an hour, turn reminders on or off, quit.
- **Reminder bubble:** *I drank it* adds a glass to today's count, *Snooze* brings Laddoo back later, *✕* dismisses. On a break card, *I took a break* adds to today's breaks.
- **Dashboard:** the *Reset* button sets today's count back to zero. Earlier days are kept.

## 🧑‍🤝‍🧑 Meet Laddoo

Laddoo is your sipsitter, the little assistant who drops by with a glass-of-water nudge. One Laddoo, five looks:

| Laddoo · Lavender | Laddoo · Mint | Laddoo · Pearl | Laddoo · Ruby | Laddoo · Scarlet |
|:---:|:---:|:---:|:---:|:---:|
| <img src="src/assets/generated/lavender/portrait.png" width="96" alt=""> | <img src="src/assets/generated/mint/portrait.png" width="96" alt=""> | <img src="src/assets/generated/pearl/portrait.png" width="96" alt=""> | <img src="src/assets/generated/ruby/portrait.png" width="96" alt=""> | <img src="src/assets/generated/scarlet/portrait.png" width="96" alt=""> |
| Wavy hair, lilac smocked top | Sleek side braid, pearl earrings and mint shirt | Curly bun, gold specs and floral kurta | Curly hair, round glasses, floral dress | Twin braids, red kurta and ID lanyard |

## 🛠️ Build from source

Requires [Node.js](https://nodejs.org) 18 or newer on Windows.

```bash
git clone https://github.com/Sabariks092/hyderation-buddy.git
cd hyderation-buddy
npm install

npm start          # run the app in development
npm run dist       # regenerate the artwork and build the installer into dist/
```

| Command | What it does |
|---|---|
| `npm start` | Runs the app with Electron |
| `npm run generate` | Renders every sprite sheet and icon, then packs the sprites |
| `npm run sprites` | Only re-packs the existing sprite sheets into animated AVIF |
| `npm run check:sprites` | Compares the packed sprites with their PNG sources |
| `npm run dist` | Builds `dist/Sipsitter Setup <version>.exe` |

### Project layout

```
src/
  main.js          main process: scheduling, tray, windows
  store.js         settings and drinking history (JSON in the user's app-data folder)
  sprites.js       unpacks the animated AVIF sprites into sprite sheets
  overlay/         the transparent window the avatar walks in
  bubble/          the clickable message bubble
  settings/        settings window and dashboard
  assets/generated generated artwork
scripts/
  generate-assets.js   renders the characters and their animations
  to-avif.js           packs sprite sheets into small animated AVIF files
```

### How the installer stays small

The animations are 273 frames per character. Stored as PNG sprite sheets they take 62 MB. Packed as
animated AVIF, where each frame is compressed against the one before it, they take about 5 MB, and
the app unpacks them back into sprite sheets in a fraction of a second when a reminder starts.

## 📄 License

MIT. The bundled fonts, Fredoka and Nunito, are under the SIL Open Font License (see `src/assets/fonts`).

<div align="center">
<br>
<b>Stay hydrated. 💙</b>
</div>
