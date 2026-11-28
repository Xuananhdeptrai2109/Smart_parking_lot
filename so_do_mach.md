# SƠ ĐỒ CẮM DÂY SMART PARKING — 2 ESP32 THƯỜNG

> **BẢN HIỆN TẠI: ESP32 số 1 (GATE) + ESP32 số 2 (FIRE). Không dùng sơ đồ một ESP32 chính cũ.**

Hệ thống dùng **2 ESP32 thường, 1 ESP32-CAM và 1 Arduino Uno**:

| Bo mạch | Chức năng | File nạp |
|---|---|---|
| **ESP32 thường số 1 — GATE** | 4 cảm biến cổng, 2 servo, giao tiếp Arduino | `firmware/esp32_main_controller/esp32_main_controller.ino` |
| **ESP32 thường số 2 — FIRE** | Cảm biến lửa/gas, servo vòi phun, relay bơm/còi | `firmware/esp32_fire_controller/esp32_fire_controller.ino` |
| **ESP32-CAM** | Chụp ảnh biển số | `firmware/esp32_cam/esp32_cam.ino` |
| **Arduino Uno** | 4 vị trí đỗ, 8 LED đỏ/xanh | `firmware/arduino_parking/arduino_parking.ino` |

> GPIO trùng số trên hai ESP32 là hai chân hoàn toàn khác nhau. Ví dụ GPIO27 của ESP32 số 1 (GATE) điều khiển servo cửa vào, còn GPIO27 của ESP32 số 2 (FIRE) điều khiển relay còi.

## 1. Nguồn điện

### Adapter 5 V–2 A: cấp phần logic

```text
Adapter (+5 V)
├── ESP32 số 1 (GATE) chân VIN/5V
├── ESP32 số 2 (FIRE) chân VIN/5V
├── Arduino Uno chân 5V
├── VCC hai cảm biến 3 chân trước barie (GPIO21 và GPIO22)
├── VCC cảm biến gas
├── Relay DC+
└── Relay COM2 (nguồn cho còi)

Adapter (-/GND)
├── ESP32 số 1 (GATE) GND
├── ESP32 số 2 (FIRE) GND
├── Arduino Uno GND
├── GND cả bốn cảm biến tại cổng
├── GND cảm biến gas
├── Relay DC-
├── Còi (-)
└── nối một điểm với Buck B OUT-
```

Nếu ESP32 reset hoặc relay chập chờn khi chạy đồng thời, đổi adapter logic sang loại 5 V–3 A tốt hơn.

Hai module TCRT5000 sau barie lấy VCC từ chân 3V3 của ESP32 GATE nếu module hỗ trợ 3,3 V. Nếu module yêu cầu 5 V, dùng Adapter +5 V và bộ chia áp trên từng đường DO như mục 2.

### Hai pin 3,7 V nối tiếp và Buck B: cấp tải

```text
Pin 2S/BMS (+) ── Buck B IN+
Pin 2S/BMS (-) ── Buck B IN-

Buck B OUT+ đã chỉnh đúng 5,0 V
├── dây đỏ của 3 servo (2 servo cổng + 1 servo vòi)
└── Relay COM1 (nguồn bơm)

Buck B OUT-
├── dây nâu/đen của 3 servo (2 servo cổng + 1 servo vòi)
├── Bơm (-)
└── nối một điểm với Adapter GND
```

Quy tắc bắt buộc:

- Chỉnh Buck B xuống `4,9–5,0 V` bằng đồng hồ trước khi cắm servo và bơm.
- Chỉ nối chung đường âm/GND; **không nối Adapter +5 V với Buck B OUT+**.
- Không cấp servo hoặc bơm từ chân `5V/3V3` của ESP32.
- Điện trở `220R` là điện trở cho LED, không phải cầu chì.
- ESP32-CAM dùng nguồn USB riêng trên đế nạp.

## 2. ESP32 thường số 1 — GATE

ESP32 này chỉ quản lý bốn cảm biến cổng, hai servo và Arduino. **Không nối RC522 hoặc thiết bị PCCC vào ESP32 số 1 (GATE).**

### Hai cảm biến 3 chân trước barie

Giữ nguyên hai module 3 chân cũ để phát hiện xe đến và bắt đầu chờ chụp biển số.

| Vị trí | VCC | GND | OUT |
|---|---|---|---|
| Làn vào — trước barie | Adapter +5 V | Adapter GND | Chia áp → ESP32 GATE GPIO21 |
| Làn ra — trước barie | Adapter +5 V | Adapter GND | Chia áp → ESP32 GATE GPIO22 |

### Hai module TCRT5000 4 chân sau barie

Cắm theo chữ in trên module; thứ tự chân có thể khác giữa các bo. Dùng `DO` (có thể ghi `D0`) để báo có/không có xe. Để trống `AO` (có thể ghi `A0`), không nối xuống GND.

| Vị trí | VCC nếu module hỗ trợ 3,3 V | GND | DO/D0 | AO/A0 |
|---|---|---|---|---|
| Làn vào — sau barie | ESP32 GATE 3V3 | GND chung | ESP32 GATE GPIO18 | Để trống |
| Làn ra — sau barie | ESP32 GATE 3V3 | GND chung | ESP32 GATE GPIO19 | Để trống |

Với module chạy ổn định ở 3,3 V và DO nằm trong mức logic 3,3 V, nối DO trực tiếp tới GPIO tương ứng. Nếu module yêu cầu cấp 5 V, nối VCC vào Adapter +5 V và đưa từng DO qua bộ chia áp dưới đây. Không đưa DO 5 V trực tiếp vào ESP32.

### Chia áp cho tín hiệu cổng cấp 5 V

Mỗi tín hiệu `OUT` hoặc `DO` cấp 5 V có một bộ chia riêng. Chỉ nối điểm `●` vào một GPIO tương ứng trong bảng.

```text
OUT/DO ── 10 kΩ ── 10 kΩ ──●── GPIO tương ứng
                                │
                              10 kΩ
                                │
                              10 kΩ
                                │
                              10 kΩ
                                │
                     Adapter GND/ESP32 GND
```

Mỗi bộ chia dùng 5 điện trở 10 kΩ: hai con từ OUT/DO tới điểm `●`, ba con từ điểm `●` xuống GND. Hai module cũ dùng 10 con; nếu cả hai TCRT5000 cũng cấp 5 V thì cộng thêm 10 con.

Đo tại điểm `●` so với GND. Với nguồn 5 V, kiểm tra trước khi nối GPIO rằng mức cao không vượt 3,3 V. Khi thử với firmware, kiểm tra lại hai mức tại GPIO: khi có xe gần 0 V và không quá khoảng 0,8 V (LOW), khi không có xe khoảng 2,5–3,3 V (HIGH). Nếu hai mức không đạt, ngắt tín hiệu và kiểm tra lại module, nguồn và bộ chia. Không nối chung các chân OUT/DO.

### Thử hai cảm biến sau barie

1. Ngắt nguồn servo và nạp firmware thử cổng `firmware/hardware_tests/esp32_gate_test/esp32_gate_test.ino`.
2. Đưa xe mẫu qua từng TCRT5000 và mở Serial Monitor. Làn vào phải thấy `[ENTRY PASSAGE] DETECTED` rồi `CLEAR`; làn ra phải thấy `[EXIT PASSAGE] DETECTED` rồi `CLEAR`. Cả firmware thử và firmware chính đều đọc LOW là có xe. Nếu log đảo chiều, kiểm tra cực tính DO của module trước khi bật nguồn servo.
3. TCRT5000 là cảm biến phản xạ tầm rất gần và phụ thuộc bề mặt xe. Căn biến trở với chính xe mẫu, đặt cảm biến để tín hiệu giữ ổn định lúc xe đi qua và chỉ về `CLEAR` sau khi đuôi xe đã qua thanh chắn. Nếu không giữ được tín hiệu ổn định ở vị trí lắp, dùng cảm biến chắn tia hoặc cảm biến có tầm phù hợp hơn.

Tham khảo [sơ đồ module TCRT5000](https://www.100y.com.tw/pdf_file/54-TCRT5000-Module.pdf), [đặc tính phản xạ TCRT5000](https://www.vishay.com/docs/83760/tcrt5000.pdf) và [mức logic ESP32](https://documentation.espressif.com/esp32_datasheet_en.html).

### Hai servo thanh chắn

| Servo | Dây servo | Nối với |
|---|---|---|
| Cửa vào | Đỏ — V+ | Buck B OUT+ 5 V |
| Cửa vào | Nâu/đen — GND | Buck B OUT- |
| Cửa vào | Vàng/cam/trắng — Signal | ESP32 số 1 (GATE) GPIO27 |
| Cửa ra | Đỏ — V+ | Buck B OUT+ 5 V |
| Cửa ra | Nâu/đen — GND | Buck B OUT- |
| Cửa ra | Vàng/cam/trắng — Signal | ESP32 số 1 (GATE) GPIO26 |

### RC522

Luồng mới xác thực hoàn toàn bằng biển số nên tháo toàn bộ RC522. GPIO18 và GPIO19 được chuyển sang hai cảm biến sau barie như bảng trên; GPIO5 và GPIO23 để trống.

### UART giữa ESP32 số 1 (GATE) và Arduino

```text
ESP32 số 1 (GATE) GPIO17/TX2 ───────────── Arduino A3/RX

Arduino D6/TX ── 10 kΩ ──●────────────── ESP32 số 1 (GATE) GPIO32/RX
                          │
                        10 kΩ
                          │
                        10 kΩ
                          │
                Arduino/ESP32 GND

ESP32 số 1 (GATE) GND ─────────────────── Arduino GND
```

Điện trở đầu tiên là nhánh trên 10 kΩ; hai điện trở còn lại mắc nối tiếp thành
nhánh dưới 20 kΩ. Bộ chia đưa mức TX 5 V của Arduino về khoảng 3,33 V an toàn
cho GPIO32 ESP32. Không dùng chân RX0/TX0 của Arduino cho đường này; firmware
dùng `A3/D6` làm SoftwareSerial.

## 3. Arduino Uno — bốn vị trí đỗ

### Cảm biến vị trí

| Vị trí | VCC | GND | OUT |
|---|---|---|---|
| A1 | Arduino 5V | Arduino GND | D2 |
| A2 | Arduino 5V | Arduino GND | D3 |
| A3 | Arduino 5V | Arduino GND | D4 |
| A4 | Arduino 5V | Arduino GND | D5 |

### LED đỏ và xanh

Mỗi LED rời phải có **một điện trở 220–330 Ω riêng**:

```text
Chân Arduino ── điện trở 220–330 Ω ── chân dài LED (+)
                                           chân ngắn LED (-) ── GND
```

| Vị trí | LED đỏ | LED xanh |
|---|---|---|
| A1 | D7 | D12 |
| A2 | D8 | D13 |
| A3 | D9 | A0 |
| A4 | D10 | A1 |

Không nối LED trực tiếp vào `5V`, `3V3` hoặc chân tín hiệu khi chưa có điện trở hạn dòng.

## 4. ESP32 thường số 2 — FIRE

ESP32 này chỉ quản lý hệ thống PCCC.

### Bốn cảm biến lửa

Nên cấp module lửa bằng 3,3 V:

| Vị trí | VCC | GND | AO | DO |
|---|---|---|---|---|
| NW — trên trái | ESP32 số 2 (FIRE) 3V3 | ESP32 số 2 (FIRE) GND | GPIO34 | Không nối |
| NE — trên phải | ESP32 số 2 (FIRE) 3V3 | ESP32 số 2 (FIRE) GND | GPIO35 | Không nối |
| SW — dưới trái | ESP32 số 2 (FIRE) 3V3 | ESP32 số 2 (FIRE) GND | GPIO36/VP | Không nối |
| SE — dưới phải | ESP32 số 2 (FIRE) 3V3 | ESP32 số 2 (FIRE) GND | GPIO39/VN | Không nối |

Nếu module lửa bắt buộc dùng 5 V, mỗi AO phải qua bộ chia áp riêng giống sau và cần mua thêm điện trở:

```text
AO ── 10 kΩ ── 10 kΩ ──●── GPIO34/35/36/39
                         │
                       10 kΩ
                         │
                       10 kΩ
                         │
                       10 kΩ
                         │
                        GND
```

### Cảm biến khí gas

| Chân module gas | Nối với |
|---|---|
| VCC | Adapter +5 V |
| GND | Adapter GND |
| AO | Qua chia áp tới ESP32 số 2 (FIRE) GPIO32 |
| DO | Không nối |

```text
Gas AO ── 10 kΩ ── 10 kΩ ──●── ESP32 số 2 (FIRE) GPIO32
                             │
                           10 kΩ
                             │
                           10 kΩ
                             │
                           10 kΩ
                             │
                  Adapter GND/ESP32 GND
```

Với bốn cảm biến lửa và hai TCRT5000 đều dùng 3,3 V, tổng cộng cần 18 điện trở 10 kΩ: 10 con cho hai cảm biến 3 chân trước barie, 3 con cho UART và 5 con cho gas. Cộng thêm 5 con cho mỗi TCRT5000 chuyển sang nguồn 5 V.

### Một servo hướng vòi phun

| Thiết bị | Dây servo | Nối với |
|---|---|---|
| Servo vòi phun | Đỏ — V+ | Buck B OUT+ 5 V |
| Servo vòi phun | Nâu/đen — GND | Buck B OUT- |
| Servo vòi phun | Vàng/cam/trắng — Signal | ESP32 số 2 (FIRE) GPIO25 |

`GPIO26` của ESP32 FIRE để trống, không nối servo thứ hai.

### Vị trí cơ khí vùng cháy 40 × 18 cm

```text
              cạnh 40 cm
       NW ●────────────────────● NE
          │                    │
          │                    │ 18 cm
          │                    │
       SW ●────────────────────● SE
                    │
              cách khoảng 5 cm
                    │
          [servo + vòi phun]
```

- Bốn đầu cảm biến hướng hơi chúc xuống và hướng vào vùng bên trong hình chữ nhật.
- Servo/vòi đặt ngoài, chính giữa cạnh `SW–SE`, hướng ban đầu vào tâm vùng cháy.
- Góc mặc định trong firmware: `SW=15°`, `NW=49°`, `NE=131°`, `SE=165°`, vị trí nghỉ `90°`.
- Nếu servo quay ngược, đổi cặp góc `SW ↔ SE` và `NW ↔ NE` trong firmware.
- Chỉ lửa vượt ngưỡng mới bật còi, quay servo và bật bơm. Gas vượt ngưỡng chỉ gửi cảnh báo để nhân viên kiểm tra.

### Relay hai kênh

#### Chân điều khiển relay

| Relay | Nối với |
|---|---|
| DC+ | Adapter +5 V |
| DC- | Adapter GND và ESP32 số 2 (FIRE) GND |
| IN1 | ESP32 số 2 (FIRE) GPIO14 — bơm |
| IN2 | ESP32 số 2 (FIRE) GPIO27 — còi |

#### Kênh 1: bơm

```text
Buck B OUT+ ── cầu chì phù hợp ── COM1
NO1 ───────────────────────────── Bơm (+)
Bơm (-) ───────────────────────── Buck B OUT-
NC1 ───────────────────────────── Không nối
```

#### Kênh 2: còi TMB12A05 5 V hai chân

```text
Adapter +5 V ── COM2
NO2 ─────────── Còi (+)
Còi (-) ─────── Adapter GND
NC2 ─────────── Không nối
```

Firmware hiện dùng relay kích mức LOW. Lần thử đầu chưa nối bơm/còi vào COM/NO; kiểm tra relay đóng/ngắt đúng trước.

### Nút dừng khẩn cấp

Sử dụng nút thường hở:

```text
ESP32 số 2 (FIRE) GPIO13 ── nút STOP ── ESP32 số 2 (FIRE) GND
```

Không cần điện trở ngoài vì firmware dùng `INPUT_PULLUP`.

## 5. ESP32-CAM

- Cắm ESP32-CAM đầy đủ vào đế nạp USB.
- Chọn board Arduino IDE: `AI Thinker ESP32-CAM`.
- Cấp nguồn bằng cổng USB của đế, nên dùng nguồn USB 5 V ổn định từ 1 A.
- Không nối thêm nguồn vào chân 5V của ESP32-CAM khi đang cấp USB.
- ESP32-CAM truyền dữ liệu qua Wi-Fi/MQTT nên không cần dây tín hiệu sang hai ESP32 thường.

## 6. Kiểm tra trước khi bật nguồn

1. Ngắt adapter, pin và USB khi đang cắm hoặc chuyển dây.
2. Đo adapter đúng khoảng 5,0 V và đúng cực `+/-`.
3. Đo Buck B đúng `4,9–5,0 V` trước khi nối servo/bơm.
4. Xác nhận Adapter +5 V không nối với Buck B OUT+.
5. Xác nhận Adapter GND, Buck B OUT-, ESP32 số 1 (GATE) GND, ESP32 số 2 (FIRE) GND và Arduino GND đã chung nhau.
6. Xác nhận RC522 đã tháo khỏi ESP32 GATE. GPIO18 nhận DO của TCRT5000 làn vào, GPIO19 nhận DO của TCRT5000 làn ra; cả hai chân AO bỏ trống.
7. Điện áp tại mọi GPIO ESP32 không được vượt 3,3 V.
8. ESP32 số 1 (GATE) chỉ nối thiết bị cổng/Arduino; ESP32 số 2 (FIRE) chỉ nối thiết bị PCCC.
9. Thử riêng đủ bốn cảm biến và hai servo trước; thử relay không tải trước; cuối cùng mới nối bơm và còi.
