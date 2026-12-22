<div align="center">

<img src="assets/images/logo.png" width="128" alt="KiloNar's icon: a kettlebell weight inside a flame">

# KiloNar · كيلونار

**Finds out how many calories you really burn, and moves your target with it.**

For Android 8 and later, in English and Arabic. Free, open source, and your data stays on your phone.

[Download](https://github.com/moustafa-04/kilonar/releases/latest) · [العربية](README.ar.md) · [Privacy](docs/PRIVACY.md) · [Build it yourself](docs/BUILDING.md)

<img src="docs/images/en-today.png" width="24%" alt="The Today tab: the day's bar, calories and protein left"> <img src="docs/images/en-burn.png" width="24%" alt="Calories and burn: the estimate learned from weight and food"> <img src="docs/images/en-weight.png" width="24%" alt="The weight trend and the pace towards the goal"> <img src="docs/images/en-gym.png" width="24%" alt="The next workout with a weight for each exercise">

</div>

## Why another calorie app

Every calorie calculator guesses. It takes your height, weight and age, multiplies by how active you say you are, and two people with the same answers get the same number even when their bodies are hundreds of calories apart.

KiloNar only starts from that guess. Then it compares what you eat with what the scale does, week after week, and works out what *your* body burns. Your calorie target follows by itself, in small steps.

The name says it: a kilo, and *nar*, Arabic for fire.

## How it works

1. **Answer four short questions.** You get a target for today, worked out from formulas.
2. **Weigh yourself in the morning when you can, and log what you eat.** Type meals in, or let them come from any food app that writes to Health Connect.
3. **After three weeks the scale starts correcting the target. After about six, the app knows your real burn** and checks it again every week.

A day's weight is mostly noise: salt, carbs, sleep and sore muscles all hold water. The app follows the trend underneath, and when the scale jumps it tells you how much of the jump is likely water.

In the project's own test, an invented person burns 8% less than the formulas say. After a hundred days the app is within 4% of the truth, and the target has moved to match ([the test](src/test-utils/__tests__/demo-test.ts)).

## What's in it

- **Weight:** the trend, the pace towards your goal, an arrival date, and what a sudden swing is made of.
- **Calories:** your burn day by day from your steps and training, a target that moves at most a little each week, and how accurate the app has been so far.
- **Food:** quick logging, protein, how clean your calories are, and the nutrients you're short of.
- **Body:** tape measurements, body fat from the tape, sleep, resting heart rate and how ready you are to train.
- **Plan:** cutting, building and maintenance phases with dates; calories move from one to the next step by step.
- **Gym:** log workouts, see the next weight for each exercise, strength, records, plateaus and weekly volume. Workouts from Hevy can be imported.
- **Findings:** the app searches your own data for patterns, such as what your sleep does to your strength, and only shows the ones that hold up.
- **Reviews:** one page every week and one every month.

And four extras for those who need them, off until you turn them on: **Ramadan mode** (calories over iftar and suhoor, water in between, prayer times for your city), a **digestion and bloating log** with a summary for the doctor, a **strength goal** with an arrival date, and a **creatine trial** that takes its water out of your weight.

Units are metric: kilograms, centimetres and litres.

## Install

1. Download the APK from the [latest release](https://github.com/moustafa-04/kilonar/releases/latest) on your phone and open it.
2. Android asks once whether your browser may install apps. Allow it. If Play Protect wants to scan the app first, let it.

Small updates arrive by themselves the next time you open the app. When there's a new version to download, the app tells you; installing it over the old one keeps your data.

Food, steps, sleep and heart rate come from [Health Connect](https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata), which is part of Android 14 and later and a free app on Android 9 to 13. It's optional: everything can be typed in.

## Your data

There is no account, no ads, no tracking and no server. Everything is in a database on your phone. You can save a copy to a file, or to a hidden folder in your own Google Drive that only this app can open. More in the [privacy page](docs/PRIVACY.md).

The numbers are for following your own progress. They aren't medical advice: ask a doctor first if you're ill, pregnant, breastfeeding, take medication, or have had an eating disorder. The app won't set a goal under a healthy weight, and it won't cut calories for anyone under 18.

## For developers

React Native with Expo, TypeScript and SQLite. Each area lives in `src/modules/<name>` and plugs into the core through one contract, `AppModule`. [docs/BUILDING.md](docs/BUILDING.md) has how to run it, test it and fill it with demo data. Bug reports, translations and pull requests are welcome.

[MIT licensed](LICENSE).
