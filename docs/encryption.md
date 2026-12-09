# Vault encryption design (Phase 2)

Everything is encrypted and decrypted **in the browser**. The server and Telegram only ever see ciphertext, wrapped keys and random salts. There is no server-side recovery: losing both the passphrase and the recovery key means losing the vault.

## Keys

```
passphrase ──Argon2id(salt, 64 MiB, t=3, p=1)──► KEK_pass ─┐
recovery key (32 random bytes) ──HKDF-SHA256───► KEK_rec ──┤ AES-256-GCM wrap
                                                           ▼
                         DK  (vault data key, 32 random bytes, generated once)
                          │ HKDF-SHA256 (salt = "tele-shelf/v1")
          ┌───────────────┼──────────────────┐
     wrapKey          nameKey             macKey
   (AES-GCM:         (AES-GCM:           (HMAC-SHA256:
   wraps file keys)  names & captions)   dedupe ids)
```

- `User.vaultKeys` (JSON) stores: the KDF params and salt, `DK` wrapped by `KEK_pass`, and `DK` wrapped by `KEK_rec`. All wrapped values are `base64(iv) . base64(ciphertext+tag)`.
- A wrong passphrase is detected by the AES-GCM tag failing on unwrap. No separate verifier is stored.
- Changing the passphrase rewraps `DK` only. Files are not re-encrypted.
- The unlocked keys live **in memory only** (non-extractable `CryptoKey`s). They are never written to storage. The vault auto-locks after 10 minutes of inactivity.

## Files

- Each file gets a random 256-bit **file key** `FK` and an 8-byte random **nonce**. `FK` is wrapped with `wrapKey` and stored in `File.wrappedKey`, and the nonce in `File.encNonce`.
- Content is split into **segments of 524,272 bytes** of plaintext. Each segment encrypts to exactly **524,288 bytes (512 KiB)**, which is one Telegram upload/download part, so encryption streams with no buffering.
  - Segment IV = `nonce (8 bytes) ‖ uint32_be(segmentIndex)`, where the index is global across Telegram chunks.
  - AAD = one byte: `1` for the final segment, `0` otherwise. This detects truncation and appended data.
- Telegram documents are named `<random>.bin` with mime `application/octet-stream`. Captions are `#teleshelf v1e <base64(iv‖gcm(json))>` encrypted with `nameKey`, so the recovery metadata is still in Telegram, but encrypted.
- **Thumbnails** (~320 px WebP) are encrypted with `FK` as `iv(12) ‖ gcm(webp)`. The browser's thumbnail cache stores the **encrypted** bytes and decrypts them in memory.

## Metadata

| Field | Vault file / folder |
|---|---|
| `name` | `enc:v1:<base64 iv>:<base64 ct>` (AES-GCM with `nameKey`) |
| `sha256` | `HMAC-SHA256(macKey, plaintext sha256)`, so per-user dedupe still works without revealing content hashes |
| `size` | plaintext size (visible to our server, not to Telegram beyond ciphertext size) |
| `mimeType` | plaintext (needed for preview type); Telegram sees only `application/octet-stream` |
| `Chunk.size` | ciphertext bytes |

Vault files never appear in the Gallery, and can't be moved between the Vault and normal Files (the crypto differs).
