#!/usr/bin/env bash
# Host tests for firmware/petverse_intake/intake_logic.h (no ESP32 needed).
set -euo pipefail
cd "$(dirname "$0")"
g++ -std=c++17 -Wall -Wextra -Werror -I../petverse_intake -o test_intake test_intake_logic.cpp
./test_intake
