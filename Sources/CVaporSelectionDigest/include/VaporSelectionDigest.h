// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
#ifndef VAPOR_SELECTION_DIGEST_H
#define VAPOR_SELECTION_DIGEST_H
#include <stddef.h>
#include <stdint.h>
int vapor_selection_sha256(const uint8_t *input, size_t length, uint8_t output[32]);
#endif
