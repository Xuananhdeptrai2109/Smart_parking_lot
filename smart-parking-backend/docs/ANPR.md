# Camera and license-plate recognition

## Data flow

1. The approach sensor detects a vehicle continuously for three seconds, then
   the Gate ESP32 creates an `eventId` and publishes a camera capture request.
2. The ESP32-CAM captures one shared JPEG for the two lanes.
3. The camera uploads the JPEG to `POST /api/v1/anpr/recognize` over HTTPS.
4. The backend stores the original image and calls Plate Recognizer with region `vn`.
5. For `ENTRY`, the backend selects a plate from the right half of the image. For
   `EXIT`, it selects a plate from the left half.
6. The camera publishes the image URL and recognized plate to the Gate ESP32 over
   MQTT. The Gate sends the plate-only access request.
7. The backend stores the capture in `CameraCapture` and the entry/exit image on
   the parking session.

The provider token exists only in the backend environment. The ESP32-CAM uses a
separate device key generated in the ignored `anpr_credentials.h` file. Do not
reuse the MQTT password for image-upload authentication.

## Production activation

1. Set `PLATE_RECOGNIZER_TOKEN` in `.env.production` on AWS.
2. Allow inbound TCP ports 80 and 443 in the EC2 Security Group. Caddy then
   obtains and renews the HTTPS certificate for `3-105-215-46.sslip.io`.
3. Run `node scripts/configure-anpr.js 3-105-215-46.sslip.io` before deploying
   to generate and synchronize the dedicated camera key.
4. Set `USE_MOCK_ANPR=false` in `firmware/esp32_cam/esp32_cam.ino`.
5. Set `USE_MOCK_CAMERA=false` in
   `firmware/esp32_main_controller/esp32_main_controller.ino`.
6. Upload both sketches and perform the test scenario below.

The stored images live in the Docker volume `anpr-images`, so rebuilding the
backend container does not delete them.

## Real test scenario

- Register the test plate with `POST /api/v1/access/vehicles` first.
- ENTRY: show the plate on the right half, keep the entry approach sensor active
  for three seconds, and verify that the entry gate opens. Trigger and then clear
  the entry passage sensor to close it.
- EXIT: show the same plate on the left half, keep the exit approach sensor active
  for three seconds, complete sandbox payment, and verify that the exit gate
  opens. Trigger and clear the exit passage sensor to close it.
- Check the dashboard/session record for the recognized plate, entry/exit time,
  and both stored image links.

Expected ESP32-CAM log:

```text
[CAMERA] Request event=... direction=ENTRY
[CAMERA] Capturing event=... direction=ENTRY
[ANPR] Result event=... published=YES
```

If recognition fails, the HTTP error body and the saved image URL are logged so
the camera angle, light, focus, lane half, and confidence threshold can be checked.
