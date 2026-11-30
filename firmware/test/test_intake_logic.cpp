// Host tests for firmware/petverse_intake/intake_logic.h
// Build and run: bash firmware/test/run.sh
#include <cmath>
#include <cstdio>
#include <string>

#include "intake_logic.h"

static int g_failures = 0;
static int g_checks = 0;

#define CHECK(cond)                                                       \
  do {                                                                    \
    ++g_checks;                                                           \
    if (!(cond)) {                                                        \
      ++g_failures;                                                       \
      std::printf("  FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);       \
    }                                                                     \
  } while (0)

#define TEST(name) static void name()
#define RUN(name)                      \
  do {                                 \
    std::printf("%s\n", #name);        \
    name();                            \
  } while (0)

// Puts a machine into PET_SHOWN for pet 1 / visit 12.
static IntakeMachine shownMachine() {
  IntakeMachine m;
  m.onBootOk();
  m.onScanSent();
  m.onScanFound(1, 12, "Mingming", "cat");
  return m;
}

static void feedStable(IntakeMachine &m, float kg) {
  const float jitter[8] = {0.01f, -0.01f, 0.0f, 0.005f, -0.005f, 0.01f, -0.01f, 0.0f};
  for (int i = 0; i < 8; i++) m.onSample(kg + jitter[i]);
}

// ---------- StabilityWindow ----------

TEST(eight_samples_around_4_30_are_stable) {
  StabilityWindow w;
  const float s[8] = {4.29f, 4.31f, 4.30f, 4.30f, 4.31f, 4.29f, 4.30f, 4.31f};
  for (float v : s) w.push(v);
  CHECK(w.count() == 8);
  CHECK(std::fabs(w.mean() - 4.30f) < 0.01f);
  CHECK(w.stable());
}

TEST(fewer_than_eight_samples_are_not_stable) {
  StabilityWindow w;
  for (int i = 0; i < 7; i++) w.push(4.30f);
  CHECK(w.count() == 7);
  CHECK(!w.stable());
  w.push(4.30f);
  CHECK(w.stable());
}

TEST(eight_samples_at_0_1_are_not_stable) {
  StabilityWindow w;
  for (int i = 0; i < 8; i++) w.push(0.1f);
  CHECK(w.count() == 8);
  CHECK(!w.stable());
}

TEST(spike_resets_count) {
  StabilityWindow w;
  for (int i = 0; i < 8; i++) w.push(4.30f);
  CHECK(w.stable());
  w.push(6.0f);  // pet jumps
  CHECK(w.count() < 8);
  CHECK(!w.stable());
  CHECK(w.count() <= 1);
}

TEST(count_recovers_after_spike) {
  StabilityWindow w;
  for (int i = 0; i < 8; i++) w.push(4.30f);
  w.push(6.0f);
  for (int i = 0; i < 8; i++) w.push(4.30f);
  CHECK(w.count() == 8);
  CHECK(w.stable());
}

TEST(empty_window_counts_zero) {
  StabilityWindow w;
  CHECK(w.count() == 0);
  CHECK(!w.stable());
  CHECK(w.mean() == 0.0f);
  for (int i = 0; i < 8; i++) w.push(4.3f);
  w.clear();
  CHECK(w.count() == 0);
  CHECK(!w.stable());
}

TEST(negative_and_zero_weights_never_stable) {
  StabilityWindow w;
  for (int i = 0; i < 8; i++) w.push(-4.30f);  // load cell wired backwards
  CHECK(w.count() == 8);
  CHECK(!w.stable());
  w.clear();
  for (int i = 0; i < 8; i++) w.push(0.0f);  // empty scale
  CHECK(!w.stable());
  w.clear();
  for (int i = 0; i < 8; i++) w.push(0.19f);
  CHECK(!w.stable());
  w.clear();
  for (int i = 0; i < 8; i++) w.push(0.2f);
  CHECK(w.stable());
}

// ---------- makeMeasurementId ----------

TEST(measurement_id_format) {
  CHECK(makeMeasurementId("petverse-01", 12, 3) == "petverse-01-12-3");
  CHECK(makeMeasurementId("petverse-01", 0, 0) == "petverse-01-0-0");
  CHECK(makeMeasurementId("petverse-01", 4294967295u, 7) == "petverse-01-4294967295-7");
}

TEST(ids_differ_across_reboot) {
  // Before reboot: bootCount 12, first save is seq 1.
  IntakeMachine before = shownMachine();
  feedStable(before, 4.3f);
  CHECK(before.onConfirm("petverse-01", 12));
  std::string idBefore = before.measurementId;

  // After reboot: seq restarts at 0 in RAM, bootCount is 13.
  IntakeMachine after = shownMachine();
  feedStable(after, 4.3f);
  CHECK(after.onConfirm("petverse-01", 13));
  CHECK(after.measurementId != idBefore);
  CHECK(idBefore == "petverse-01-12-1");
  CHECK(after.measurementId == "petverse-01-13-1");
}

// ---------- State names ----------

TEST(state_names_match_api) {
  CHECK(std::string(stateName(State::BOOT_CHECK)) == "BOOT_CHECK");
  CHECK(std::string(stateName(State::READY)) == "READY");
  CHECK(std::string(stateName(State::LOOKUP)) == "LOOKUP");
  CHECK(std::string(stateName(State::PET_SHOWN)) == "PET_SHOWN");
  CHECK(std::string(stateName(State::WEIGHING)) == "WEIGHING");
  CHECK(std::string(stateName(State::STABLE)) == "STABLE");
  CHECK(std::string(stateName(State::SAVING)) == "SAVING");
  CHECK(std::string(stateName(State::SAVED)) == "SAVED");
  CHECK(std::string(stateName(State::FAILED)) == "FAILED");
}

// ---------- IntakeMachine ----------

TEST(happy_path) {
  IntakeMachine m;
  CHECK(m.state == State::BOOT_CHECK);
  m.onBootOk();
  CHECK(m.state == State::READY);
  m.onScanSent();
  CHECK(m.state == State::LOOKUP);
  m.onScanFound(1, 12, "Mingming", "cat");
  CHECK(m.state == State::PET_SHOWN);
  CHECK(m.petId == 1);
  CHECK(m.visitId == 12);
  CHECK(m.petName == "Mingming");
  CHECK(m.species == "cat");
  CHECK(m.tareMode == TareMode::EMPTY);

  m.onSample(0.05f);  // nothing on the scale yet
  CHECK(m.state == State::PET_SHOWN);
  m.onSample(4.3f);
  CHECK(m.state == State::WEIGHING);
  CHECK(std::fabs(m.weightKg - 4.3f) < 1e-6f);
  feedStable(m, 4.3f);
  CHECK(m.state == State::STABLE);

  CHECK(m.onConfirm("petverse-01", 12));
  CHECK(m.state == State::SAVING);
  CHECK(m.measurementId == "petverse-01-12-1");
  m.onSaveOk();
  CHECK(m.state == State::SAVED);
}

TEST(confirm_ignored_unless_stable_or_failed) {
  IntakeMachine m = shownMachine();
  CHECK(!m.onConfirm("petverse-01", 1));
  CHECK(m.state == State::PET_SHOWN);
  m.onSample(4.3f);
  CHECK(!m.onConfirm("petverse-01", 1));
  CHECK(m.state == State::WEIGHING);
  CHECK(m.measurementId.empty());
  CHECK(m.seq == 0);
}

TEST(stable_becomes_unstable_goes_back_to_weighing) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  CHECK(m.state == State::STABLE);
  m.onSample(5.5f);
  CHECK(m.state == State::WEIGHING);
}

TEST(samples_ignored_outside_weighing_states) {
  IntakeMachine m;
  m.onBootOk();
  m.onSample(4.3f);
  CHECK(m.state == State::READY);
  CHECK(m.window.count() == 0);
}

TEST(unknown_tag_after_weight_drops_weight_and_pet) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  CHECK(m.state == State::STABLE);
  m.onScanSent();
  CHECK(m.state == State::LOOKUP);
  m.onScanUnknown();
  CHECK(m.state == State::READY);
  CHECK(m.petId == 0);
  CHECK(m.visitId == 0);
  CHECK(m.petName.empty());
  CHECK(m.weightKg == 0.0f);
  CHECK(m.window.count() == 0);
  CHECK(m.measurementId.empty());
}

TEST(failed_retry_keeps_id) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  CHECK(m.onConfirm("petverse-01", 7));
  std::string id = m.measurementId;
  m.onSaveFail();
  CHECK(m.state == State::FAILED);
  CHECK(m.onConfirm("petverse-01", 7));
  CHECK(m.state == State::SAVING);
  CHECK(m.measurementId == id);
  CHECK(m.seq == 1);
  m.onSaveOk();
  CHECK(m.state == State::SAVED);
}

TEST(next_save_gets_next_seq) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  m.onConfirm("petverse-01", 7);
  m.onSaveOk();
  m.onScanSent();
  m.onScanFound(2, 13, "Bantay", "dog");
  feedStable(m, 18.0f);
  CHECK(m.onConfirm("petverse-01", 7));
  CHECK(m.measurementId == "petverse-01-7-2");
}

TEST(new_scan_clears_unsaved_weight) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  m.onTareHold();  // not in PET_SHOWN, so ignored
  m.onScanSent();
  m.onScanFound(2, 13, "Bantay", "dog");
  CHECK(m.state == State::PET_SHOWN);
  CHECK(m.petId == 2);
  CHECK(m.petName == "Bantay");
  CHECK(m.weightKg == 0.0f);
  CHECK(m.window.count() == 0);
  CHECK(m.measurementId.empty());
  CHECK(m.tareMode == TareMode::EMPTY);
}

TEST(new_scan_after_failed_clears_id) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  m.onConfirm("petverse-01", 7);
  m.onSaveFail();
  m.onScanSent();
  m.onScanFound(2, 13, "Bantay", "dog");
  CHECK(m.measurementId.empty());
  feedStable(m, 18.0f);
  m.onConfirm("petverse-01", 7);
  CHECK(m.measurementId == "petverse-01-7-2");
}

TEST(scan_ignored_while_saving) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  m.onConfirm("petverse-01", 7);
  m.onScanSent();
  CHECK(m.state == State::SAVING);
  m.onScanFound(2, 13, "Bantay", "dog");
  CHECK(m.state == State::SAVING);
  CHECK(m.petId == 1);
  m.onScanUnknown();
  CHECK(m.state == State::SAVING);
  CHECK(m.petId == 1);
  CHECK(m.measurementId == "petverse-01-7-1");
}

TEST(carrier_tare_only_in_pet_shown) {
  IntakeMachine m;
  m.onBootOk();
  m.onTareHold();
  CHECK(m.tareMode == TareMode::EMPTY);

  m = shownMachine();
  m.onSample(0.1f);
  m.onTareHold();
  CHECK(m.tareMode == TareMode::CARRIER);
  CHECK(m.window.count() == 0);
  CHECK(m.state == State::PET_SHOWN);

  IntakeMachine w = shownMachine();
  w.onSample(4.3f);
  CHECK(w.state == State::WEIGHING);
  w.onTareHold();
  CHECK(w.tareMode == TareMode::EMPTY);
}

TEST(carrier_mode_survives_until_new_scan) {
  IntakeMachine m = shownMachine();
  m.onTareHold();
  feedStable(m, 4.3f);
  CHECK(m.state == State::STABLE);
  CHECK(m.tareMode == TareMode::CARRIER);
  m.onConfirm("petverse-01", 1);
  m.onSaveOk();
  m.onScanSent();
  m.onScanFound(1, 12, "Mingming", "cat");
  CHECK(m.tareMode == TareMode::EMPTY);
}

TEST(negative_weights_never_reach_stable_in_machine) {
  IntakeMachine m = shownMachine();
  for (int i = 0; i < 20; i++) m.onSample(-4.3f);
  CHECK(m.state == State::PET_SHOWN);
  CHECK(!m.onConfirm("petverse-01", 1));
}

TEST(clear_returns_to_ready) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  m.onClear();
  CHECK(m.state == State::READY);
  CHECK(m.petId == 0);
  CHECK(m.weightKg == 0.0f);
  CHECK(m.window.count() == 0);
}

TEST(inactivity_timeout_exits_active_tag) {
  IntakeMachine m = shownMachine();
  CHECK(m.state == State::PET_SHOWN);
  CHECK(m.petId == 1);
  m.onInactivityTimeout();
  CHECK(m.state == State::READY);
  CHECK(m.petId == 0);
  CHECK(m.petName.empty());
  CHECK(m.weightKg == 0.0f);
}

TEST(inactivity_timeout_during_weighing_exits_tag) {
  IntakeMachine m = shownMachine();
  m.onSample(4.3f);
  CHECK(m.state == State::WEIGHING);
  m.onInactivityTimeout();
  CHECK(m.state == State::READY);
  CHECK(m.petId == 0);
  CHECK(m.weightKg == 0.0f);
}

TEST(inactivity_timeout_ignored_while_saving) {
  IntakeMachine m = shownMachine();
  feedStable(m, 4.3f);
  CHECK(m.onConfirm("petverse-01", 1));
  CHECK(m.state == State::SAVING);
  m.onInactivityTimeout();
  CHECK(m.state == State::SAVING);
  CHECK(m.petId == 1);
}

TEST(unsteady_cat_locks_with_dynamic_averaging) {
  IntakeMachine m = shownMachine();
  // Feed 15 samples with +/- 0.08kg jitter (exceeds tight 0.05kg tolerance, so remains WEIGHING)
  const float jitter[4] = {0.08f, -0.07f, 0.06f, -0.08f};
  for (int i = 0; i < 15; i++) {
    m.onSample(4.30f + jitter[i % 4]);
  }
  CHECK(m.state == State::WEIGHING);

  // On the 16th sample, activeSamples >= 16 and dynamicStable(0.12f) triggers STABLE!
  m.onSample(4.30f + jitter[15 % 4]);
  CHECK(m.state == State::STABLE);
  CHECK(std::fabs(m.weightKg - 4.30f) < 0.10f);
}

TEST(force_stable_allows_instant_lock_during_weighing) {
  IntakeMachine m = shownMachine();
  m.onSample(4.32f);
  m.onSample(4.28f);
  CHECK(m.state == State::WEIGHING);
  CHECK(m.forceStable());
  CHECK(m.state == State::STABLE);
  CHECK(m.onConfirm("petverse-01", 1));
  CHECK(m.state == State::SAVING);
}

int main() {
  RUN(eight_samples_around_4_30_are_stable);
  RUN(fewer_than_eight_samples_are_not_stable);
  RUN(eight_samples_at_0_1_are_not_stable);
  RUN(spike_resets_count);
  RUN(count_recovers_after_spike);
  RUN(empty_window_counts_zero);
  RUN(negative_and_zero_weights_never_stable);
  RUN(measurement_id_format);
  RUN(ids_differ_across_reboot);
  RUN(state_names_match_api);
  RUN(happy_path);
  RUN(confirm_ignored_unless_stable_or_failed);
  RUN(stable_becomes_unstable_goes_back_to_weighing);
  RUN(samples_ignored_outside_weighing_states);
  RUN(unknown_tag_after_weight_drops_weight_and_pet);
  RUN(failed_retry_keeps_id);
  RUN(next_save_gets_next_seq);
  RUN(new_scan_clears_unsaved_weight);
  RUN(new_scan_after_failed_clears_id);
  RUN(scan_ignored_while_saving);
  RUN(carrier_tare_only_in_pet_shown);
  RUN(carrier_mode_survives_until_new_scan);
  RUN(negative_weights_never_reach_stable_in_machine);
  RUN(clear_returns_to_ready);
  RUN(inactivity_timeout_exits_active_tag);
  RUN(inactivity_timeout_during_weighing_exits_tag);
  RUN(inactivity_timeout_ignored_while_saving);
  RUN(unsteady_cat_locks_with_dynamic_averaging);
  RUN(force_stable_allows_instant_lock_during_weighing);

  std::printf("\n%d checks, %d failed\n", g_checks, g_failures);
  return g_failures == 0 ? 0 : 1;
}
