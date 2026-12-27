# On the runner, with the app installed on $DEVICE: writes the state, looks at every drawing and at Compare.
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
APP=app.beyond.fitness; HERE=.maestro/look; OUT=maestro-output; mkdir -p $OUT
# The first start, filmed: the opening, then the welcome.
xcrun simctl io "$DEVICE" recordVideo --codec=h264 --force $OUT/opening.mp4 > /dev/null 2>&1 & REC=$!
sleep 3; xcrun simctl launch "$DEVICE" $APP > /dev/null; sleep 12; kill -INT $REC; wait $REC || true
xcrun simctl terminate "$DEVICE" $APP; sleep 1
node $HERE/state.mjs "$(xcrun simctl get_app_container "$DEVICE" $APP data)"
look() { maestro --device "$DEVICE" test "$HERE/$1.yaml" --test-output-dir $OUT 2>&1 | tee "$OUT/$1.log"; return "${PIPESTATUS[0]}"; }
BAD=0
film() { xcrun simctl io "$DEVICE" recordVideo --codec=h264 --force "$OUT/$1.mp4" > /dev/null 2>&1 & REC=$!; sleep 2; look "$1"; local rc=$?; kill -INT $REC; wait $REC || true; return $rc; }
look tour || BAD=1
film island || BAD=1
xcrun simctl terminate "$DEVICE" $APP; sleep 1
node $HERE/state.mjs "$(xcrun simctl get_app_container "$DEVICE" $APP data)"
look compare || look compare || BAD=1
look cards || look cards || BAD=1
look more || BAD=1
exit $BAD
