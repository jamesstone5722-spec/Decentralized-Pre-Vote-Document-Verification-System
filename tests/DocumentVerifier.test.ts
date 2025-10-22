import { describe, it, expect, beforeEach } from "vitest";
import { uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_USER = 101;
const ERR_INVALID_DOC_TYPE = 102;
const ERR_INVALID_ORACLE = 103;
const ERR_VERIFICATION_EXPIRED = 104;
const ERR_ALREADY_VERIFIED = 105;
const ERR_VERIFICATION_PENDING = 106;
const ERR_ORACLE_NOT_WHITELISTED = 107;
const ERR_INVALID_HASH = 109;
const ERR_USER_NOT_REGISTERED = 110;
const ERR_INVALID_STATUS = 111;
const ERR_MAX_REQUESTS_EXCEEDED = 112;
const ERR_REQUEST_NOT_FOUND = 114;
const ERR_INVALID_EXPIRY = 115;
const ERR_ORACLE_ALREADY_WHITELISTED = 116;
const ERR_INVALID_WHITELIST_FEE = 117;
const ERR_INVALID_MAX_ORACLES = 118;
const ERR_MAX_ORACLES_EXCEEDED = 119;
const ERR_INVALID_UPDATE_PARAM = 120;
const ERR_AUTHORITY_NOT_SET = 121;
const ERR_INVALID_AUTHORITY = 122;
const ERR_VERIFICATION_FAILED = 123;
const ERR_INVALID_DOC_LEVEL = 124;
const ERR_INVALID_REVOKE_REASON = 125;

interface Oracle {
  whitelisted: boolean;
  timestamp: number;
  feePaid: number;
}

interface VerificationRequest {
  user: string;
  docType: number;
  docHash: Uint8Array;
  oracle: string;
  timestamp: number;
  expiry: number;
  status: number;
}

interface UserVerification {
  verified: boolean;
  docType: number;
  timestamp: number;
  oracle: string;
  level: number;
}

interface RevokedVerification {
  revoked: boolean;
  reason: number;
  timestamp: number;
}

interface OraclePerformance {
  successes: number;
  failures: number;
  total: number;
}

interface Result<T> {
  ok: boolean;
  value: T | number;
}

class DocumentVerifierMock {
  state: {
    contractOwner: string;
    authorityContract: string | null;
    whitelistFee: number;
    maxOracles: number;
    maxRequestsPerUser: number;
    defaultExpiry: number;
    nextRequestId: number;
    oracles: Map<string, Oracle>;
    verificationRequests: Map<number, VerificationRequest>;
    userVerifications: Map<string, UserVerification>;
    userRequestCount: Map<string, number>;
    requestByUser: Map<string, number[]>;
    revokedVerifications: Map<string, RevokedVerification>;
    oraclePerformance: Map<string, OraclePerformance>;
  } = {
    contractOwner: "ST1OWNER",
    authorityContract: null,
    whitelistFee: 500,
    maxOracles: 50,
    maxRequestsPerUser: 5,
    defaultExpiry: 144,
    nextRequestId: 0,
    oracles: new Map(),
    verificationRequests: new Map(),
    userVerifications: new Map(),
    userRequestCount: new Map(),
    requestByUser: new Map(),
    revokedVerifications: new Map(),
    oraclePerformance: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1CALLER";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      contractOwner: "ST1OWNER",
      authorityContract: null,
      whitelistFee: 500,
      maxOracles: 50,
      maxRequestsPerUser: 5,
      defaultExpiry: 144,
      nextRequestId: 0,
      oracles: new Map(),
      verificationRequests: new Map(),
      userVerifications: new Map(),
      userRequestCount: new Map(),
      requestByUser: new Map(),
      revokedVerifications: new Map(),
      oraclePerformance: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1CALLER";
    this.stxTransfers = [];
  }

  setAuthorityContract(auth: string): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (auth === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_AUTHORITY };
    if (this.state.authorityContract !== null) return { ok: false, value: ERR_AUTHORITY_NOT_SET };
    this.state.authorityContract = auth;
    return { ok: true, value: true };
  }

  setWhitelistFee(newFee: number): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newFee < 0) return { ok: false, value: ERR_INVALID_WHITELIST_FEE };
    this.state.whitelistFee = newFee;
    return { ok: true, value: true };
  }

  setMaxOracles(newMax: number): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_MAX_ORACLES };
    this.state.maxOracles = newMax;
    return { ok: true, value: true };
  }

  setMaxRequestsPerUser(newMax: number): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_UPDATE_PARAM };
    this.state.maxRequestsPerUser = newMax;
    return { ok: true, value: true };
  }

  setDefaultExpiry(newExpiry: number): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newExpiry <= 0) return { ok: false, value: ERR_INVALID_EXPIRY };
    this.state.defaultExpiry = newExpiry;
    return { ok: true, value: true };
  }

  whitelistOracle(oracle: string): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_SET };
    const currentCount = Array.from(this.state.oracles.values()).filter(o => o.whitelisted).length;
    if (currentCount >= this.state.maxOracles) return { ok: false, value: ERR_MAX_ORACLES_EXCEEDED };
    if (oracle === this.caller) return { ok: false, value: ERR_INVALID_ORACLE };
    if (this.state.oracles.has(oracle) && this.state.oracles.get(oracle)!.whitelisted) return { ok: false, value: ERR_ORACLE_ALREADY_WHITELISTED };
    this.stxTransfers.push({ amount: this.state.whitelistFee, from: this.caller, to: this.state.authorityContract });
    this.state.oracles.set(oracle, { whitelisted: true, timestamp: this.blockHeight, feePaid: this.state.whitelistFee });
    return { ok: true, value: true };
  }

  submitForVerification(user: string, docType: number, docHash: Uint8Array, oracle: string, expiry: number): Result<number> {
    if (user === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_INVALID_USER };
    if (docType < 1 || docType > 10) return { ok: false, value: ERR_INVALID_DOC_TYPE };
    if (docHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (oracle === this.caller) return { ok: false, value: ERR_INVALID_ORACLE };
    if (expiry <= 0) return { ok: false, value: ERR_INVALID_EXPIRY };
    if (!this.state.oracles.has(oracle) || !this.state.oracles.get(oracle)!.whitelisted) return { ok: false, value: ERR_ORACLE_NOT_WHITELISTED };
    if (this.state.userVerifications.has(user) && this.state.userVerifications.get(user)!.verified) return { ok: false, value: ERR_ALREADY_VERIFIED };
    const currentCount = this.state.userRequestCount.get(user) || 0;
    if (currentCount >= this.state.maxRequestsPerUser) return { ok: false, value: ERR_MAX_REQUESTS_EXCEEDED };
    const requestId = this.state.nextRequestId;
    this.state.verificationRequests.set(requestId, {
      user,
      docType,
      docHash,
      oracle,
      timestamp: this.blockHeight,
      expiry: this.blockHeight + expiry,
      status: 0,
    });
    this.state.userRequestCount.set(user, currentCount + 1);
    const requestsList = this.state.requestByUser.get(user) || [];
    this.state.requestByUser.set(user, [...requestsList, requestId].slice(-10));
    this.state.nextRequestId++;
    return { ok: true, value: requestId };
  }

  confirmVerification(requestId: number, isValid: boolean, level: number): Result<boolean> {
    const request = this.state.verificationRequests.get(requestId);
    if (!request) return { ok: false, value: ERR_REQUEST_NOT_FOUND };
    if (this.caller !== request.oracle) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.blockHeight >= request.expiry) return { ok: false, value: ERR_VERIFICATION_EXPIRED };
    if (request.status !== 0) return { ok: false, value: ERR_VERIFICATION_PENDING };
    if (level < 1 || level > 5) return { ok: false, value: ERR_INVALID_DOC_LEVEL };
    const perf = this.state.oraclePerformance.get(this.caller) || { successes: 0, failures: 0, total: 0 };
    if (isValid) {
      this.state.userVerifications.set(request.user, {
        verified: true,
        docType: request.docType,
        timestamp: this.blockHeight,
        oracle: request.oracle,
        level,
      });
      this.state.verificationRequests.set(requestId, { ...request, status: 1 });
      this.state.oraclePerformance.set(this.caller, {
        successes: perf.successes + 1,
        failures: perf.failures,
        total: perf.total + 1,
      });
      return { ok: true, value: true };
    } else {
      this.state.verificationRequests.set(requestId, { ...request, status: 2 });
      this.state.oraclePerformance.set(this.caller, {
        successes: perf.successes,
        failures: perf.failures + 1,
        total: perf.total + 1,
      });
      return { ok: false, value: ERR_VERIFICATION_FAILED };
    }
  }

  revokeVerification(user: string, reason: number): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const verification = this.state.userVerifications.get(user);
    if (!verification) return { ok: false, value: ERR_USER_NOT_REGISTERED };
    if (!verification.verified) return { ok: false, value: ERR_INVALID_STATUS };
    if (reason < 1 || reason > 10) return { ok: false, value: ERR_INVALID_REVOKE_REASON };
    this.state.revokedVerifications.set(user, { revoked: true, reason, timestamp: this.blockHeight });
    this.state.userVerifications.set(user, { ...verification, verified: false });
    return { ok: true, value: true };
  }

  updateRequestStatus(requestId: number, newStatus: number): Result<boolean> {
    const request = this.state.verificationRequests.get(requestId);
    if (!request) return { ok: false, value: ERR_REQUEST_NOT_FOUND };
    if (this.caller !== request.oracle) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newStatus < 0 || newStatus > 3) return { ok: false, value: ERR_INVALID_STATUS };
    this.state.verificationRequests.set(requestId, { ...request, status: newStatus });
    return { ok: true, value: true };
  }

  getNextRequestId(): Result<number> {
    return { ok: true, value: this.state.nextRequestId };
  }

  checkRequestExpiry(requestId: number): Result<boolean> {
    const request = this.state.verificationRequests.get(requestId);
    if (!request) return { ok: false, value: ERR_REQUEST_NOT_FOUND };
    return { ok: true, value: this.blockHeight > request.expiry };
  }

  updateOracleStatus(oracle: string, whitelisted: boolean): Result<boolean> {
    if (this.caller !== this.state.contractOwner) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const info = this.state.oracles.get(oracle);
    if (!info) return { ok: false, value: ERR_INVALID_ORACLE };
    this.state.oracles.set(oracle, { ...info, whitelisted, timestamp: this.blockHeight });
    return { ok: true, value: true };
  }

  getWhitelistedOracleCount(): Result<number> {
    const count = Array.from(this.state.oracles.values()).filter(o => o.whitelisted).length;
    return { ok: true, value: count };
  }
}

describe("DocumentVerifier", () => {
  let contract: DocumentVerifierMock;

  beforeEach(() => {
    contract = new DocumentVerifierMock();
    contract.reset();
  });

  it("sets authority contract successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.setAuthorityContract("ST2AUTH");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2AUTH");
  });

  it("rejects invalid authority contract", () => {
    contract.caller = "ST1OWNER";
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AUTHORITY);
  });

  it("sets whitelist fee successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.setWhitelistFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.whitelistFee).toBe(1000);
  });
  
  it("rejects whitelisting without authority", () => {
    const result = contract.whitelistOracle("ST3ORACLE");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_SET);
  });

  it("submits verification request successfully", () => {
    contract.state.oracles.set("ST4ORACLE", { whitelisted: true, timestamp: 0, feePaid: 500 });
    const docHash = new Uint8Array(32).fill(1);
    const result = contract.submitForVerification("ST5USER", 1, docHash, "ST4ORACLE", 100);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const request = contract.state.verificationRequests.get(0);
    expect(request?.user).toBe("ST5USER");
    expect(request?.docType).toBe(1);
    expect(request?.status).toBe(0);
  });

  it("rejects invalid doc type", () => {
    const docHash = new Uint8Array(32).fill(1);
    const result = contract.submitForVerification("ST5USER", 11, docHash, "ST4ORACLE", 100);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DOC_TYPE);
  });

  it("confirms verification successfully", () => {
    contract.state.oracles.set("ST4ORACLE", { whitelisted: true, timestamp: 0, feePaid: 500 });
    const docHash = new Uint8Array(32).fill(1);
    contract.submitForVerification("ST5USER", 1, docHash, "ST4ORACLE", 100);
    contract.caller = "ST4ORACLE";
    const result = contract.confirmVerification(0, true, 3);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const verification = contract.state.userVerifications.get("ST5USER");
    expect(verification?.verified).toBe(true);
    expect(verification?.level).toBe(3);
  });

  it("rejects confirmation after expiry", () => {
    contract.state.oracles.set("ST4ORACLE", { whitelisted: true, timestamp: 0, feePaid: 500 });
    const docHash = new Uint8Array(32).fill(1);
    contract.submitForVerification("ST5USER", 1, docHash, "ST4ORACLE", 100);
    contract.blockHeight = 200;
    contract.caller = "ST4ORACLE";
    const result = contract.confirmVerification(0, true, 3);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_VERIFICATION_EXPIRED);
  });

  it("revokes verification successfully", () => {
    contract.state.oracles.set("ST4ORACLE", { whitelisted: true, timestamp: 0, feePaid: 500 });
    const docHash = new Uint8Array(32).fill(1);
    contract.submitForVerification("ST5USER", 1, docHash, "ST4ORACLE", 100);
    contract.caller = "ST4ORACLE";
    contract.confirmVerification(0, true, 3);
    contract.caller = "ST1OWNER";
    const result = contract.revokeVerification("ST5USER", 1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const revoked = contract.state.revokedVerifications.get("ST5USER");
    expect(revoked?.revoked).toBe(true);
  });

  it("updates request status successfully", () => {
    contract.state.oracles.set("ST4ORACLE", { whitelisted: true, timestamp: 0, feePaid: 500 });
    const docHash = new Uint8Array(32).fill(1);
    contract.submitForVerification("ST5USER", 1, docHash, "ST4ORACLE", 100);
    contract.caller = "ST4ORACLE";
    const result = contract.updateRequestStatus(0, 3);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const request = contract.state.verificationRequests.get(0);
    expect(request?.status).toBe(3);
  });

  it("gets next request id", () => {
    const result = contract.getNextRequestId();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
  });

  it("checks request expiry", () => {
    contract.state.oracles.set("ST4ORACLE", { whitelisted: true, timestamp: 0, feePaid: 500 });
    const docHash = new Uint8Array(32).fill(1);
    contract.submitForVerification("ST5USER", 1, docHash, "ST4ORACLE", 100);
    contract.blockHeight = 200;
    const result = contract.checkRequestExpiry(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
  });

  it("updates oracle status successfully", () => {
    contract.state.oracles.set("ST4ORACLE", { whitelisted: true, timestamp: 0, feePaid: 500 });
    contract.caller = "ST1OWNER";
    const result = contract.updateOracleStatus("ST4ORACLE", false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const oracle = contract.state.oracles.get("ST4ORACLE");
    expect(oracle?.whitelisted).toBe(false);
  });

  it("gets whitelisted oracle count", () => {
    contract.state.oracles.set("ST4ORACLE", { whitelisted: true, timestamp: 0, feePaid: 500 });
    const result = contract.getWhitelistedOracleCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
  });

  it("parses uint with Clarity", () => {
    const cv = uintCV(100);
    expect(cv.value).toEqual(BigInt(100));
  });
});