// Sshwifty - A Web SSH client
//
// Copyright (C) 2019-2026 Ni Rui <ranqus@gmail.com>
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU Affero General Public License as
// published by the Free Software Foundation, either version 3 of the
// License, or (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU Affero General Public License for more details.
//
// You should have received a copy of the GNU Affero General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

export const GCMNonceSize = 12;
export const GCMKeyBitLen = 128;

/**
 * Build AES GCM Encryption/Decryption key
 *
 * @param {Uint8Array} keyData Key data
 */
export function buildGCMKey(keyData) {
  return window.crypto.subtle.importKey(
    "raw",
    keyData,
    {
      name: "AES-GCM",
      length: GCMKeyBitLen,
    },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypt data
 *
 * @param {CryptoKey} key Key
 * @param {Uint8Array} iv Nonce
 * @param {Uint8Array} plaintext Data to be encrypted
 */
export function encryptGCM(key, iv, plaintext) {
  return window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv, tagLength: GCMKeyBitLen },
    key,
    plaintext,
  );
}

/**
 * Decrypt data
 *
 * @param {CryptoKey} key Key
 * @param {Uint8Array} iv Nonce
 * @param {Uint8Array} cipherText Data to be decrypted
 */
export function decryptGCM(key, iv, cipherText) {
  return window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv, tagLength: GCMKeyBitLen },
    key,
    cipherText,
  );
}

/**
 * generate Random nonce
 *
 */
export function generateNonce() {
  return window.crypto.getRandomValues(new Uint8Array(GCMNonceSize));
}

/**
 * Increase nonce by one
 *
 * @param {Uint8Array} nonce Nonce data
 *
 * @returns {Uint8Array} New nonce
 *
 */
export function increaseNonce(nonce) {
  for (let i = nonce.length; i > 0; i--) {
    nonce[i - 1]++;

    if (nonce[i - 1] <= 0) {
      continue;
    }

    break;
  }

  return nonce;
}

/**
 * Generate a hash if given data with PBKDF2
 *
 * @param {Uint8Array} data Data to hash
 * @param {Uint8Array} salt Salt used to hash
 * @param {Integer} cost Cost of the generation
 * @param {Integer} size Size of the resulting hash
 */
export async function pbkdf2(data, salt, cost, size) {
  const key = await window.crypto.subtle.importKey(
    "raw",
    data,
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-512",
      salt: salt,
      iterations: cost,
    },
    key,
    size * 8,
  );
}
