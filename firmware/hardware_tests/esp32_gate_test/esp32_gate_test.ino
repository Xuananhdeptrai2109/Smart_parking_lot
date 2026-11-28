/*
 * SMART PARKING - FOUR GATE SENSORS + TWO SERVOS TEST
 *
 * Local flow (no Wi-Fi/MQTT/backend/camera):
 * approach DETECTED 3s -> servo OPEN
 * passage DETECTED -> passage CLEAR -> servo CLOSED
 * Board: DOIT ESP32 DEVKIT V1; library: ESP32Servo.
 */
#include <ESP32Servo.h>

const uint8_t ENTRY_APPROACH_PIN = 21;
const uint8_t ENTRY_PASSAGE_PIN = 18;
const uint8_t EXIT_APPROACH_PIN = 22;
const uint8_t EXIT_PASSAGE_PIN = 19;
const uint8_t ENTRY_SERVO_PIN = 27;
const uint8_t EXIT_SERVO_PIN = 26;
const int CLOSED_ANGLE = 0;
const int OPEN_ANGLE = 90;
const int SERVO_MIN_PULSE_US = 600;
const int SERVO_MAX_PULSE_US = 2300;
const unsigned long DEBOUNCE_MS = 150;
const unsigned long CAPTURE_DELAY_MS = 3000;
const unsigned long SERVO_MOVE_MS = 900;

struct SensorState {
  bool raw = false;
  bool stable = false;
  unsigned long changedAt = 0;
};

struct LaneState {
  const char *name;
  uint8_t approachPin;
  uint8_t passagePin;
  uint8_t servoPin;
  Servo *servo;
  SensorState approach;
  SensorState passage;
  bool approachArmed = true;
  bool waiting = false;
  bool gateOpen = false;
  bool passageSeen = false;
  unsigned long detectedAt = 0;
  unsigned long detachAt = 0;
};

Servo entryServo;
Servo exitServo;
LaneState entryLane = {"ENTRY", ENTRY_APPROACH_PIN, ENTRY_PASSAGE_PIN,
                       ENTRY_SERVO_PIN, &entryServo};
LaneState exitLane = {"EXIT", EXIT_APPROACH_PIN, EXIT_PASSAGE_PIN,
                      EXIT_SERVO_PIN, &exitServo};

void attachServo(LaneState &lane) {
  if (lane.servo->attached()) return;
  lane.servo->setPeriodHertz(50);
  lane.servo->attach(lane.servoPin, SERVO_MIN_PULSE_US, SERVO_MAX_PULSE_US);
}

void setGate(LaneState &lane, bool open) {
  attachServo(lane);
  lane.servo->write(open ? OPEN_ANGLE : CLOSED_ANGLE);
  lane.gateOpen = open;
  if (open) {
    lane.passageSeen = lane.passage.stable;
    lane.detachAt = 0;
  } else {
    lane.waiting = false;
    lane.passageSeen = false;
    lane.detachAt = millis() + SERVO_MOVE_MS;
  }
  Serial.printf("[%s SERVO] %s angle=%d GPIO=%u\n", lane.name,
                open ? "OPEN" : "CLOSED",
                open ? OPEN_ANGLE : CLOSED_ANGLE, lane.servoPin);
}

bool updateSensor(SensorState &sensor, uint8_t pin) {
  bool current = digitalRead(pin) == LOW;
  unsigned long now = millis();
  if (current != sensor.raw) {
    sensor.raw = current;
    sensor.changedAt = now;
  }
  if (sensor.raw != sensor.stable && now - sensor.changedAt >= DEBOUNCE_MS) {
    sensor.stable = sensor.raw;
    return true;
  }
  return false;
}

void handleLane(LaneState &lane) {
  unsigned long now = millis();
  if (updateSensor(lane.approach, lane.approachPin)) {
    Serial.printf("[%s APPROACH] %s GPIO=%u\n", lane.name,
                  lane.approach.stable ? "DETECTED" : "CLEAR", lane.approachPin);
    if (lane.approach.stable) {
      if (lane.approachArmed && !lane.gateOpen) {
        lane.waiting = true;
        lane.detectedAt = now;
        Serial.printf("[%s] Vehicle detected; opening after 3 seconds\n", lane.name);
      }
      lane.approachArmed = false;
    } else {
      lane.approachArmed = true;
      if (lane.waiting && !lane.gateOpen) {
        lane.waiting = false;
        Serial.printf("[%s] Cancelled before 3 seconds\n", lane.name);
      }
    }
  }

  if (lane.waiting && !lane.gateOpen && lane.approach.stable &&
      now - lane.detectedAt >= CAPTURE_DELAY_MS) {
    lane.waiting = false;
    Serial.printf("[%s] Simulated plate authorized\n", lane.name);
    setGate(lane, true);
  }

  if (updateSensor(lane.passage, lane.passagePin)) {
    Serial.printf("[%s PASSAGE] %s GPIO=%u\n", lane.name,
                  lane.passage.stable ? "DETECTED" : "CLEAR", lane.passagePin);
    if (lane.gateOpen && lane.passage.stable) {
      lane.passageSeen = true;
    } else if (lane.gateOpen && lane.passageSeen) {
      Serial.printf("[%s] Vehicle cleared passage sensor -> CLOSE\n", lane.name);
      setGate(lane, false);
    }
  }

  if (lane.servo->attached() && lane.detachAt &&
      (long)(now - lane.detachAt) >= 0) {
    lane.servo->detach();
    lane.detachAt = 0;
    pinMode(lane.servoPin, OUTPUT);
    digitalWrite(lane.servoPin, LOW);
  }
}

void initializeLane(LaneState &lane) {
  pinMode(lane.approachPin, INPUT_PULLUP);
  pinMode(lane.passagePin, INPUT_PULLUP);
  lane.approach.raw = lane.approach.stable = digitalRead(lane.approachPin) == LOW;
  lane.passage.raw = lane.passage.stable = digitalRead(lane.passagePin) == LOW;
  lane.approachArmed = !lane.approach.stable;
  lane.approach.changedAt = lane.passage.changedAt = millis();
  attachServo(lane);
  lane.servo->write(CLOSED_ANGLE);
  delay(SERVO_MOVE_MS);
  lane.servo->detach();
  pinMode(lane.servoPin, OUTPUT);
  digitalWrite(lane.servoPin, LOW);
}

void printStatus() {
  Serial.printf("[STATUS] ENTRY approach=%s passage=%s gate=%s | EXIT approach=%s passage=%s gate=%s\n",
                entryLane.approach.stable ? "DETECTED" : "CLEAR",
                entryLane.passage.stable ? "DETECTED" : "CLEAR",
                entryLane.gateOpen ? "OPEN" : "CLOSED",
                exitLane.approach.stable ? "DETECTED" : "CLEAR",
                exitLane.passage.stable ? "DETECTED" : "CLEAR",
                exitLane.gateOpen ? "OPEN" : "CLOSED");
}

void handleCommand() {
  if (!Serial.available()) return;
  char command = toupper(Serial.read());
  if (command == 'E') setGate(entryLane, true);
  else if (command == 'X') setGate(exitLane, true);
  else if (command == 'C') {
    setGate(entryLane, false);
    setGate(exitLane, false);
  } else if (command == 'S') printStatus();
}

void setup() {
  Serial.begin(115200);
  delay(300);
  initializeLane(entryLane);
  initializeLane(exitLane);
  Serial.println("=== FOUR GATE SENSORS + TWO SERVOS TEST READY ===");
  Serial.println("ENTRY: approach=GPIO21 passage=GPIO18 servo=GPIO27");
  Serial.println("EXIT : approach=GPIO22 passage=GPIO19 servo=GPIO26");
  Serial.println("Flow: approach 3s -> OPEN; passage DETECTED -> CLEAR -> CLOSED");
  Serial.println("Commands: E=open entry, X=open exit, C=close both, S=status");
  printStatus();
}

void loop() {
  handleLane(entryLane);
  handleLane(exitLane);
  handleCommand();
  delay(5);
}
