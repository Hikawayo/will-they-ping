import { webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createEncryptedEnvelope,
  decryptEnvelope,
  encryptWithExistingDek,
  generateRecoveryKey,
} from "./crypto";

if (!globalThis.crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto });
}

describe("client-side zero-knowledge encryption", () => {
  it("encrypts and decrypts via passphrase and recovery key", async () => {
    const recoveryKey = generateRecoveryKey();
    expect(recoveryKey).toMatch(/^WTP-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    const sample = JSON.stringify({
      version: 1,
      records: [{ date: "2026-12-07", overtime: "on_time", pingLevel: 0 }],
    });

    // Use lower iteration count in unit tests for speed while testing exact PBKDF2 + AES-GCM path
    const env = await createEncryptedEnvelope(sample, "my-secret-pass", recoveryKey, 10_000);
    expect(env.payload).not.toContain("2026-12-07");

    const viaPass = await decryptEnvelope(env.payload, env.cryptoMeta, "my-secret-pass", "passphrase");
    expect(viaPass.plaintextJson).toBe(sample);

    const viaRecovery = await decryptEnvelope(env.payload, env.cryptoMeta, recoveryKey, "recovery_key");
    expect(viaRecovery.plaintextJson).toBe(sample);

    // Re-encrypt updated payload with unlocked DEK
    const updated = JSON.stringify({ version: 1, records: [] });
    const reEncrypted = await encryptWithExistingDek(updated, viaPass.rawDek, env.cryptoMeta);
    const decryptedUpdated = await decryptEnvelope(
      reEncrypted.payload,
      reEncrypted.cryptoMeta,
      "my-secret-pass",
      "passphrase"
    );
    expect(decryptedUpdated.plaintextJson).toBe(updated);

    // Wrong passphrase must fail
    await expect(
      decryptEnvelope(env.payload, env.cryptoMeta, "wrong-pass", "passphrase")
    ).rejects.toThrow();
  });
});
