// Copyright 2026 XTE Industries LLC
// SPDX-License-Identifier: FSL-1.1-MIT
#include "VaporSelectionDigest.h"
#ifdef __APPLE__
#include <CommonCrypto/CommonDigest.h>
#else
#include <openssl/evp.h>
#endif

int vapor_selection_sha256(const uint8_t *input, size_t length, uint8_t output[32]) {
#ifdef __APPLE__
    return length <= UINT32_MAX && CC_SHA256(input, (CC_LONG)length, output) != NULL;
#else
    unsigned int size = 0;
    return EVP_Digest(input, length, output, &size, EVP_sha256(), NULL) == 1 && size == 32;
#endif
}
