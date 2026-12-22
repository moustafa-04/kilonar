#!/usr/bin/env bash
# Run by android.yml with an emulator open: installs the APK, walks through it with Maestro,
# and leaves the screenshots and the phone's log in walk/.
#   walk.sh kilonar.apk first-run restore tour restore:ar tour:ar      (:ar: with the app in Arabic)
set -uo pipefail
app=io.github.moustafa04.kilonar
apk=$1
shift

mkdir -p walk
adb logcat -c || true
adb logcat -v time > walk/logcat.txt 2> /dev/null &
trap 'kill %1' EXIT
# A slow emulator complains about its own apps; its dialogs would cover ours.
adb shell settings put global hide_error_dialogs 1
# A tidy status bar, so the screenshots can go straight into the README.
adb shell settings put global sysui_demo_allowed 1
for bar in 'enter' 'notifications -e visible false' 'battery -e level 100 -e plugged false' 'network -e wifi show -e level 4' 'network -e mobile hide'; do
  adb shell am broadcast -a com.android.systemui.demo -e command $bar > /dev/null
done
adb install -r "$apk" || exit 1
for file in demo-*.json; do
  [ -e "$file" ] && adb push "$file" "/sdcard/Download/kilonar-$file"
done
adb push .maestro/hevy.csv /sdcard/Download/hevy.csv
# The file picker lists what the phone has scanned.
adb shell content call --uri content://media --method scan_volume --arg external_primary > /dev/null 2>&1 || true

failed=0
for walk in "$@"; do
  flow=${walk%%:*}
  words=en
  [ "$walk" = "$flow:ar" ] && words=ar
  name=$flow-$words
  echo "::group::$name"
  case $flow in
    first-run | restore)
      # A phone that has never seen the app, in this language (Android 13 and later can say so per app).
      adb shell pm clear $app
      adb shell cmd locale set-app-locales $app --user 0 --locales $words > /dev/null 2>&1 || true
      ;;
    import)
      id=$(adb shell "content query --uri content://media/external/file --projection _id --where \"_display_name='hevy.csv'\"" | grep -o '_id=[0-9]*' | head -1 | cut -d= -f2)
      adb shell am force-stop $app
      adb shell am start -a android.intent.action.SEND -t text/csv --eu android.intent.extra.STREAM "content://media/external/file/$id" --grant-read-uri-permission -p $app
      ;;
  esac
  (cd walk && maestro test -e WORDS=$words --debug-output "$name" --flatten-debug-output "../.maestro/$flow.yaml") || {
    failed=1
    echo "::error::$name stopped"
    adb exec-out screencap -p > "walk/$name-stopped.png"
    adb exec-out uiautomator dump /dev/tty > "walk/$name-stopped.xml" 2>&1 || true
  }
  echo "::endgroup::"
done

# A crash that the walk survived counts too.
if grep -E "FATAL EXCEPTION|Fatal signal" walk/logcat.txt; then failed=1; fi
exit $failed
