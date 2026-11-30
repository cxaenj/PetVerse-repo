#pragma once
// PetVerse intake logic: pure C++17, no Arduino includes.
// Compiled by the ESP32 sketch and by the host tests in firmware/test/.
// No exceptions or iostream here so it builds unchanged with the ESP32 toolchain.

#include <cmath>
#include <cstdint>
#include <cstdio>
#include <string>

constexpr int STABLE_SAMPLES = 8;
constexpr float STABLE_TOL_KG = 0.05f;
constexpr float MIN_WEIGHT_KG = 0.2f;

// Ring of the last STABLE_SAMPLES weights.
class StabilityWindow {
 public:
  void push(float kg) {
    buf_[head_] = kg;
    head_ = (head_ + 1) % STABLE_SAMPLES;
    if (size_ < STABLE_SAMPLES) size_++;
  }

  void clear() {
    head_ = 0;
    size_ = 0;
  }

  int size() const { return size_; }

  // Mean of the samples currently in the window (0 when empty).
  float mean() const {
    if (size_ == 0) return 0.0f;
    double sum = 0;
    for (int i = 0; i < size_; i++) sum += buf_[i];
    return static_cast<float>(sum / size_);
  }

  // Number of most recent consecutive samples within STABLE_TOL_KG of the mean (0..8).
  int count() const {
    if (size_ == 0) return 0;
    const float m = mean();
    int n = 0;
    for (int i = 0; i < size_; i++) {
      int idx = (head_ - 1 - i + STABLE_SAMPLES) % STABLE_SAMPLES;
      if (std::fabs(buf_[idx] - m) <= STABLE_TOL_KG) n++;
      else break;
    }
    return n;
  }

  // Full window, all settled, and heavy enough to be a pet (never true for zero or negative).
  bool stable() const { return count() == STABLE_SAMPLES && mean() >= MIN_WEIGHT_KG; }

  // Dynamic animal stability check for moving/unsteady pets:
  // Requires at least 6 of 8 samples within dynamic tolerance (ignoring occasional paw twitches)
  bool dynamicStable(float dynamicTol = 0.12f) const {
    if (size_ < STABLE_SAMPLES || mean() < MIN_WEIGHT_KG) return false;
    const float m = mean();
    int within = 0;
    for (int i = 0; i < size_; i++) {
      if (std::fabs(buf_[i] - m) <= dynamicTol) within++;
    }
    return within >= 6;
  }

 private:
  float buf_[STABLE_SAMPLES] = {0};
  int head_ = 0;
  int size_ = 0;
};

// "<deviceId>-<bootCount>-<seq>", e.g. "petverse-01-12-3".
inline std::string makeMeasurementId(const char* deviceId, uint32_t bootCount, uint32_t seq) {
  char tail[24];
  std::snprintf(tail, sizeof(tail), "-%lu-%lu", static_cast<unsigned long>(bootCount),
                static_cast<unsigned long>(seq));
  std::string id(deviceId ? deviceId : "");
  id += tail;
  return id;
}

enum class State { BOOT_CHECK, READY, LOOKUP, PET_SHOWN, WEIGHING, STABLE, SAVING, SAVED, FAILED };

// Matches the IntakeState strings in docs/api.md.
inline const char* stateName(State s) {
  switch (s) {
    case State::BOOT_CHECK: return "BOOT_CHECK";
    case State::READY: return "READY";
    case State::LOOKUP: return "LOOKUP";
    case State::PET_SHOWN: return "PET_SHOWN";
    case State::WEIGHING: return "WEIGHING";
    case State::STABLE: return "STABLE";
    case State::SAVING: return "SAVING";
    case State::SAVED: return "SAVED";
    case State::FAILED: return "FAILED";
  }
  return "READY";
}

enum class TareMode { EMPTY, CARRIER };

inline const char* tareModeName(TareMode t) { return t == TareMode::CARRIER ? "carrier" : "empty"; }

class IntakeMachine {
 public:
  State state = State::BOOT_CHECK;
  int32_t petId = 0;    // 0 = no pet
  int32_t visitId = 0;  // 0 = no visit
  std::string petName;
  std::string species;
  float weightKg = 0.0f;      // latest reading, or the window mean once STABLE
  std::string measurementId;  // set by onConfirm, kept for retries
  uint32_t seq = 0;           // saves started this boot
  TareMode tareMode = TareMode::EMPTY;
  StabilityWindow window;
  int activeSamples = 0;

  bool weighingState() const {
    return state == State::PET_SHOWN || state == State::WEIGHING || state == State::STABLE;
  }

  void onBootOk() {
    if (state == State::BOOT_CHECK) state = State::READY;
  }

  // A tag was read and the lookup request is about to go out. Ignored while saving.
  void onScanSent() {
    if (state == State::BOOT_CHECK || state == State::SAVING) return;
    state = State::LOOKUP;
  }

  void onScanFound(int32_t pet, int32_t visit, const char* name, const char* sp) {
    if (state != State::LOOKUP) return;
    petId = pet;
    visitId = visit;
    petName = name ? name : "";
    species = sp ? sp : "";
    resetWeight();
    state = State::PET_SHOWN;
  }

  void onScanUnknown() {
    if (state != State::LOOKUP) return;
    clearSession();
    state = State::READY;
  }

  void onSample(float kg) {
    if (!weighingState()) return;
    window.push(kg);

    if (kg >= MIN_WEIGHT_KG) {
      activeSamples++;
    } else {
      activeSamples = 0;
    }

    // 1. Calm lock: tight tolerance (<= 50g) settles in 8 samples (<1s)
    if (window.stable()) {
      weightKg = window.mean();
      state = State::STABLE;
      return;
    }

    // 2. Dynamic animal lock: unsteady cat fidgeting/moving on the scale
    // After pet presence accumulates (16+ samples, ~1.5-2s), use dynamic motion tolerance
    if (activeSamples >= 16 && window.dynamicStable(0.12f)) {
      weightKg = window.mean();
      state = State::STABLE;
      return;
    }

    weightKg = kg;
    if (state == State::PET_SHOWN && kg < MIN_WEIGHT_KG) return;
    state = State::WEIGHING;
  }

  // Force-stable: allow staff to instantly lock and save an uncooperative/moving cat
  bool forceStable() {
    if (state == State::WEIGHING && window.size() > 0 && window.mean() >= MIN_WEIGHT_KG) {
      weightKg = window.mean();
      state = State::STABLE;
      return true;
    }
    return false;
  }

  // Short button press. STABLE starts a new save; FAILED retries with the same id.
  bool onConfirm(const char* deviceId, uint32_t bootCount) {
    if (state == State::STABLE) {
      measurementId = makeMeasurementId(deviceId, bootCount, ++seq);
      state = State::SAVING;
      return true;
    }
    if (state == State::FAILED && !measurementId.empty()) {
      state = State::SAVING;
      return true;
    }
    return false;
  }

  void onSaveOk() {
    if (state == State::SAVING) state = State::SAVED;
  }

  void onSaveFail() {
    if (state == State::SAVING) state = State::FAILED;
  }

  // Button held 2 s: the scale was tared. With a pet shown and nothing settled yet,
  // the platform holds the empty carrier, so the next weight is "weighed in carrier".
  void onTareHold() {
    if (!weighingState()) return;
    if (state == State::PET_SHOWN) tareMode = TareMode::CARRIER;
    window.clear();
    weightKg = 0.0f;
    state = State::PET_SHOWN;
  }

  void onClear() {
    if (state == State::SAVING) return;
    clearSession();
    state = State::READY;
  }

  // Inactivity timeout: drops the active pet session and returns to READY. Ignored while saving.
  void onInactivityTimeout() {
    onClear();
  }

 private:
  void resetWeight() {
    window.clear();
    weightKg = 0.0f;
    activeSamples = 0;
    measurementId.clear();
    tareMode = TareMode::EMPTY;
  }

  void clearSession() {
    petId = 0;
    visitId = 0;
    petName.clear();
    species.clear();
    resetWeight();
  }
};
