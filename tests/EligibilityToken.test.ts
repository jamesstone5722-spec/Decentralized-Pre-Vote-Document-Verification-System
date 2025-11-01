import { describe, it, expect, beforeEach } from "vitest";
import { Cl, ClarityType } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_ALREADY_VERIFIED = 101;
const ERR_NOT_VERIFIED = 102;
const ERR_VERIFIER_NOT_SET = 107;
const ERR_VERIFIER_ALREADY_SET = 108;
const ERR_USER_BLACKLISTED = 109;
const ERR_TOKEN_LOCKED = 110;
const ERR_INSUFFICIENT_BALANCE = 111;
const ERR_TOKEN_NOT_LOCKED = 112;
const ERR_LOCK_PERIOD_NOT_EXPIRED = 113;
const ERR_LOCK_PERIOD_TOO_SHORT = 114;
const ERR_LOCK_PERIOD_TOO_LONG = 115;

interface VerificationEntry {
  verified: boolean;
  "verified-at": bigint;
  verifier: string;
  revoked: boolean;
}

interface LockEntry {
  amount: bigint;
  "locked-at": bigint;
  "unlock-at": bigint;
}

class EligibilityTokenMock {
  accounts: Map<string, bigint> = new Map();
  totalSupply: bigint = 0n;
  verifier: string | null = null;
  tokenLocked: boolean = false;
  lockUntilBlock: bigint = 0n;
  minLockPeriod: bigint = 144n;
  maxLockPeriod: bigint = 525600n;
  verifications: Map<string, VerificationEntry> = new Map();
  blacklist: Set<string> = new Set();
  locks: Map<string, LockEntry> = new Map();
  blockHeight: bigint = 100n;
  caller: string = "ST1USER";

  constructor() {
    this.reset();
  }

  reset() {
    this.accounts = new Map([["ST1USER", 0n]]);
    this.totalSupply = 0n;
    this.verifier = null;
    this.tokenLocked = false;
    this.lockUntilBlock = 0n;
    this.verifications = new Map();
    this.blacklist = new Set();
    this.locks = new Map();
    this.blockHeight = 100n;
    this.caller = "ST1USER";
  }

  getBalance(user: string): bigint {
    return this.accounts.get(user) ?? 0n;
  }

  setVerifier(newVerifier: string): { ok: boolean; value: boolean } {
    if (this.verifier !== null) return { ok: false, value: false };
    if (newVerifier === this.caller) return { ok: false, value: false };
    this.verifier = newVerifier;
    return { ok: true, value: true };
  }

  verifyUser(user: string): { ok: boolean; value: boolean | number } {
    if (!this.verifier) return { ok: false, value: ERR_VERIFIER_NOT_SET };
    if (this.caller !== this.verifier) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.blacklist.has(user)) return { ok: false, value: ERR_USER_BLACKLISTED };

    const existing = this.verifications.get(user);
    if (existing?.verified && !existing.revoked) return { ok: false, value: ERR_ALREADY_VERIFIED };

    this.verifications.set(user, {
      verified: true,
      "verified-at": this.blockHeight,
      verifier: this.caller,
      revoked: false,
    });

    const balance = this.getBalance(user);
    if (balance === 0n) {
      this.accounts.set(user, 1n);
      this.totalSupply += 1n;
    }

    return { ok: true, value: true };
  }

  revokeVerification(user: string): { ok: boolean; value: boolean | number } {
    if (!this.verifier) return { ok: false, value: ERR_VERIFIER_NOT_SET };
    if (this.caller !== this.verifier) return { ok: false, value: ERR_NOT_AUTHORIZED };

    const entry = this.verifications.get(user);
    if (!entry || !entry.verified || entry.revoked) return { ok: false, value: ERR_NOT_VERIFIED };

    this.verifications.set(user, { ...entry, verified: false, revoked: true });
    const balance = this.getBalance(user);
    if (balance > 0n) {
      this.accounts.set(user, 0n);
      this.totalSupply -= 1n;
    }

    return { ok: true, value: true };
  }

  blacklistUser(user: string): { ok: boolean; value: boolean | number } {
    if (!this.verifier) return { ok: false, value: ERR_VERIFIER_NOT_SET };
    if (this.caller !== this.verifier) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.blacklist.add(user);
    this.revokeVerification(user);
    return { ok: true, value: true };
  }

  removeFromBlacklist(user: string): { ok: boolean; value: boolean } {
    if (!this.verifier) return { ok: false, value: false };
    if (this.caller !== this.verifier) return { ok: false, value: false };
    this.blacklist.delete(user);
    return { ok: true, value: true };
  }

  lockTokens(amount: bigint, lockPeriod: bigint): { ok: boolean; value: boolean | number } {
    if (this.tokenLocked) return { ok: false, value: ERR_TOKEN_LOCKED };
    if (lockPeriod < this.minLockPeriod) return { ok: false, value: ERR_LOCK_PERIOD_TOO_SHORT };
    if (lockPeriod > this.maxLockPeriod) return { ok: false, value: ERR_LOCK_PERIOD_TOO_LONG };

    const balance = this.getBalance(this.caller);
    if (balance < amount) return { ok: false, value: ERR_INSUFFICIENT_BALANCE };

    if (this.locks.has(this.caller)) return { ok: false, value: ERR_TOKEN_NOT_LOCKED };

    this.locks.set(this.caller, {
      amount,
      "locked-at": this.blockHeight,
      "unlock-at": this.blockHeight + lockPeriod,
    });

    return { ok: true, value: true };
  }

  unlockTokens(): { ok: boolean; value: boolean | number } {
    const lock = this.locks.get(this.caller);
    if (!lock) return { ok: false, value: ERR_TOKEN_NOT_LOCKED };
    if (this.blockHeight < lock["unlock-at"]) return { ok: false, value: ERR_LOCK_PERIOD_NOT_EXPIRED };

    this.locks.delete(this.caller);
    return { ok: true, value: true };
  }

  adminLockTokenSystem(untilBlock: bigint): { ok: boolean; value: boolean | number } {
    if (!this.verifier) return { ok: false, value: ERR_VERIFIER_NOT_SET };
    if (this.caller !== this.verifier) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (untilBlock <= this.blockHeight) return { ok: false, value: 0 };
    this.tokenLocked = true;
    this.lockUntilBlock = untilBlock;
    return { ok: true, value: true };
  }

  adminUnlockTokenSystem(): { ok: boolean; value: boolean } {
    if (!this.verifier) return { ok: false, value: false };
    if (this.caller !== this.verifier) return { ok: false, value: false };
    this.tokenLocked = false;
    this.lockUntilBlock = 0n;
    return { ok: true, value: true };
  }

  transfer(amount: bigint, sender: string, recipient: string): { ok: boolean; value: boolean | number } {
    if (this.tokenLocked) return { ok: false, value: ERR_TOKEN_LOCKED };
    if (!this.verifications.get(sender)?.verified) return { ok: false, value: ERR_NOT_VERIFIED };
    if (!this.verifications.get(recipient)?.verified) return { ok: false, value: ERR_NOT_VERIFIED };
    if (this.blacklist.has(sender) || this.blacklist.has(recipient)) return { ok: false, value: ERR_USER_BLACKLISTED };
    if (this.getBalance(sender) < amount) return { ok: false, value: ERR_INSUFFICIENT_BALANCE };
    if (this.locks.has(sender)) return { ok: false, value: ERR_TOKEN_LOCKED };

    this.accounts.set(sender, this.getBalance(sender) - amount);
    this.accounts.set(recipient, this.getBalance(recipient) + amount);
    return { ok: true, value: true };
  }
}

describe("EligibilityToken", () => {
  let mock: EligibilityTokenMock;

  beforeEach(() => {
    mock = new EligibilityTokenMock();
    mock.reset();
  });

  it("sets verifier contract successfully", () => {
    const result = mock.setVerifier("ST2VERIFIER");
    expect(result.ok).toBe(true);
    expect(mock.verifier).toBe("ST2VERIFIER");
  });

  it("rejects setting verifier twice", () => {
    mock.setVerifier("ST2VERIFIER");
    const result = mock.setVerifier("ST3VERIFIER");
    expect(result.ok).toBe(false);
  });

  it("verifies user and mints 1 token", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    const result = mock.verifyUser("ST1USER");
    expect(result.ok).toBe(true);
    expect(mock.getBalance("ST1USER")).toBe(1n);
    expect(mock.totalSupply).toBe(1n);
  });

  it("rejects verification by non-verifier", () => {
    mock.setVerifier("ST2VERIFIER");
    const result = mock.verifyUser("ST1USER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects re-verifying already verified user", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    mock.verifyUser("ST1USER");
    const result = mock.verifyUser("ST1USER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ALREADY_VERIFIED);
  });

  it("revokes verification and burns token", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    mock.verifyUser("ST1USER");
    const result = mock.revokeVerification("ST1USER");
    expect(result.ok).toBe(true);
    expect(mock.getBalance("ST1USER")).toBe(0n);
    expect(mock.totalSupply).toBe(0n);
  });

  it("blacklists user and revokes automatically", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    mock.verifyUser("ST1USER");
    const result = mock.blacklistUser("ST1USER");
    expect(result.ok).toBe(true);
    expect(mock.blacklist.has("ST1USER")).toBe(true);
    expect(mock.getBalance("ST1USER")).toBe(0n);
  });

  it("locks tokens for a period", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    mock.verifyUser("ST1USER");
    mock.caller = "ST1USER";
    const result = mock.lockTokens(1n, 200n);
    expect(result.ok).toBe(true);
    const lock = mock.locks.get("ST1USER");
    expect(lock?.amount).toBe(1n);
    expect(lock?.["unlock-at"]).toBe(300n);
  });

  it("unlocks tokens after period", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    mock.verifyUser("ST1USER");
    mock.caller = "ST1USER";
    mock.lockTokens(1n, 200n);
    mock.blockHeight = 301n;
    const result = mock.unlockTokens();
    expect(result.ok).toBe(true);
    expect(mock.locks.has("ST1USER")).toBe(false);
  });

  it("rejects unlock before period ends", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    mock.verifyUser("ST1USER");
    mock.caller = "ST1USER";
    mock.lockTokens(1n, 200n);
    const result = mock.unlockTokens();
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_LOCK_PERIOD_NOT_EXPIRED);
  });

  it("admin locks entire token system", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    const result = mock.adminLockTokenSystem(500n);
    expect(result.ok).toBe(true);
    expect(mock.tokenLocked).toBe(true);
    expect(mock.lockUntilBlock).toBe(500n);
  });

  it("prevents transfer when system is locked", () => {
    mock.setVerifier("ST2VERIFIER");
    mock.caller = "ST2VERIFIER";
    mock.verifyUser("ST1USER");
    mock.verifyUser("ST3RECIPIENT");
    mock.adminLockTokenSystem(500n);
    mock.caller = "ST1USER";
    const result = mock.transfer(1n, "ST1USER", "ST3RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TOKEN_LOCKED);
  });
});