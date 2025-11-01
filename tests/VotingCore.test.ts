import { describe, it, expect, beforeEach } from "vitest";
import { ClarityValue, cvToString, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_PROPOSAL_ID = 101;
const ERR_INVALID_CHOICE = 102;
const ERR_PROPOSAL_NOT_ACTIVE = 103;
const ERR_ALREADY_VOTED = 104;
const ERR_NO_ELIGIBILITY = 105;
const ERR_INVALID_VOTE_WEIGHT = 106;
const ERR_PROPOSAL_EXPIRED = 107;
const ERR_INVALID_QUORUM = 112;
const ERR_QUORUM_NOT_MET = 113;
const ERR_INVALID_DELEGATE = 114;
const ERR_DELEGATION_EXPIRED = 115;
const ERR_INVALID_STATUS = 120;

interface Vote {
  choice: number;
  weight: number;
  timestamp: number;
}

interface Delegation {
  delegate: string;
  expiry: number;
}

interface ProposalStatus {
  voted: number;
  passed: boolean;
}

interface Proposal {
  active: boolean;
  start: number;
  end: number;
  options: number[];
  quorum: number;
  totalEligible: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class MockEligibilityTrait {
  hasEligibility(voter: string): Result<boolean> {
    return { ok: true, value: true };
  }

  getVoteWeight(voter: string): Result<number> {
    return { ok: true, value: 1 };
  }
}

class MockProposalTrait {
  proposals: Map<number, Proposal> = new Map();

  getProposal(id: number): Result<Proposal> {
    const proposal = this.proposals.get(id);
    return proposal ? { ok: true, value: proposal } : { ok: false, value: 0 };
  }

  isProposalActive(id: number): Result<boolean> {
    const proposal = this.proposals.get(id);
    return proposal ? { ok: true, value: proposal.active } : { ok: false, value: false };
  }
}

class VotingCoreMock {
  state: {
    eligibilityContract: string;
    proposalContract: string;
    maxProposals: number;
    voteFee: number;
    admin: string;
    votes: Map<string, Vote>;
    voteCounts: Map<string, number>;
    delegations: Map<string, Delegation>;
    proposalStatus: Map<number, ProposalStatus>;
  } = {
    eligibilityContract: "SP000000000000000000002Q6VF78",
    proposalContract: "SP000000000000000000002Q6VF78",
    maxProposals: 1000,
    voteFee: 10,
    admin: "ST1ADMIN",
    votes: new Map(),
    voteCounts: new Map(),
    delegations: new Map(),
    proposalStatus: new Map(),
  };

  blockHeight: number = 100;
  caller: string = "ST1VOTER";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];
  eligibilityTrait: MockEligibilityTrait = new MockEligibilityTrait();
  proposalTrait: MockProposalTrait = new MockProposalTrait();

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      eligibilityContract: "SP000000000000000000002Q6VF78",
      proposalContract: "SP000000000000000000002Q6VF78",
      maxProposals: 1000,
      voteFee: 10,
      admin: "ST1ADMIN",
      votes: new Map(),
      voteCounts: new Map(),
      delegations: new Map(),
      proposalStatus: new Map(),
    };
    this.blockHeight = 100;
    this.caller = "ST1VOTER";
    this.stxTransfers = [];
    this.eligibilityTrait = new MockEligibilityTrait();
    this.proposalTrait = new MockProposalTrait();
  }

  private getVoteKey(proposalId: number, voter: string): string {
    return `${proposalId}-${voter}`;
  }

  private getVoteCountKey(proposalId: number, choice: number): string {
    return `${proposalId}-${choice}`;
  }

  private getDelegationKey(delegator: string, proposalId: number): string {
    return `${delegator}-${proposalId}`;
  }

  setEligibilityContract(newContract: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.eligibilityContract = newContract;
    return { ok: true, value: true };
  }

  setProposalContract(newContract: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.proposalContract = newContract;
    return { ok: true, value: true };
  }

  setMaxProposals(newMax: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newMax <= 0) return { ok: false, value: ERR_INVALID_QUORUM };
    this.state.maxProposals = newMax;
    return { ok: true, value: true };
  }

  setVoteFee(newFee: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.voteFee = newFee;
    return { ok: true, value: true };
  }

  castVote(proposalId: number, choice: number): Result<boolean> {
    if (proposalId <= 0) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    const proposalRes = this.proposalTrait.getProposal(proposalId);
    if (!proposalRes.ok) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    const proposal = proposalRes.value;
    const eligibleRes = this.eligibilityTrait.hasEligibility(this.caller);
    if (!eligibleRes.ok || !eligibleRes.value) return { ok: false, value: ERR_NO_ELIGIBILITY };
    const weightRes = this.eligibilityTrait.getVoteWeight(this.caller);
    if (!weightRes.ok) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    const weight = weightRes.value;
    if (weight <= 0) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    if (!proposal.options.includes(choice)) return { ok: false, value: ERR_INVALID_CHOICE };
    const activeRes = this.proposalTrait.isProposalActive(proposalId);
    if (!activeRes.ok || !activeRes.value) return { ok: false, value: ERR_PROPOSAL_NOT_ACTIVE };
    const voteKey = this.getVoteKey(proposalId, this.caller);
    if (this.state.votes.has(voteKey)) return { ok: false, value: ERR_ALREADY_VOTED };
    if (!proposal.active) return { ok: false, value: ERR_PROPOSAL_NOT_ACTIVE };
    if (this.blockHeight > proposal.end) return { ok: false, value: ERR_PROPOSAL_EXPIRED };
    this.stxTransfers.push({ amount: this.state.voteFee, from: this.caller, to: this.state.admin });
    this.state.votes.set(voteKey, { choice, weight, timestamp: this.blockHeight });
    const countKey = this.getVoteCountKey(proposalId, choice);
    const currentCount = this.state.voteCounts.get(countKey) || 0;
    this.state.voteCounts.set(countKey, currentCount + weight);
    const currentStatus = this.state.proposalStatus.get(proposalId) || { voted: 0, passed: false };
    this.state.proposalStatus.set(proposalId, { voted: currentStatus.voted + weight, passed: currentStatus.passed });
    return { ok: true, value: true };
  }

  delegateVote(proposalId: number, delegate: string, expiry: number): Result<boolean> {
    if (proposalId <= 0) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    if (delegate === this.caller) return { ok: false, value: ERR_INVALID_DELEGATE };
    if (expiry <= this.blockHeight) return { ok: false, value: ERR_DELEGATION_EXPIRED };
    const voteKey = this.getVoteKey(proposalId, this.caller);
    if (this.state.votes.has(voteKey)) return { ok: false, value: ERR_ALREADY_VOTED };
    const delegationKey = this.getDelegationKey(this.caller, proposalId);
    this.state.delegations.set(delegationKey, { delegate, expiry });
    return { ok: true, value: true };
  }

  castDelegatedVote(proposalId: number, choice: number, delegator: string): Result<boolean> {
    if (proposalId <= 0) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    const delegationKey = this.getDelegationKey(delegator, proposalId);
    const delegation = this.state.delegations.get(delegationKey);
    if (!delegation) return { ok: false, value: ERR_INVALID_DELEGATE };
    if (delegation.delegate !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (delegation.expiry <= this.blockHeight) return { ok: false, value: ERR_DELEGATION_EXPIRED };
    const proposalRes = this.proposalTrait.getProposal(proposalId);
    if (!proposalRes.ok) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    const proposal = proposalRes.value;
    const eligibleRes = this.eligibilityTrait.hasEligibility(delegator);
    if (!eligibleRes.ok || !eligibleRes.value) return { ok: false, value: ERR_NO_ELIGIBILITY };
    const weightRes = this.eligibilityTrait.getVoteWeight(delegator);
    if (!weightRes.ok) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    const weight = weightRes.value;
    if (weight <= 0) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    if (!proposal.options.includes(choice)) return { ok: false, value: ERR_INVALID_CHOICE };
    const activeRes = this.proposalTrait.isProposalActive(proposalId);
    if (!activeRes.ok || !activeRes.value) return { ok: false, value: ERR_PROPOSAL_NOT_ACTIVE };
    const voteKey = this.getVoteKey(proposalId, delegator);
    if (this.state.votes.has(voteKey)) return { ok: false, value: ERR_ALREADY_VOTED };
    if (!proposal.active) return { ok: false, value: ERR_PROPOSAL_NOT_ACTIVE };
    if (this.blockHeight > proposal.end) return { ok: false, value: ERR_PROPOSAL_EXPIRED };
    this.stxTransfers.push({ amount: this.state.voteFee, from: this.caller, to: this.state.admin });
    this.state.votes.set(voteKey, { choice, weight, timestamp: this.blockHeight });
    const countKey = this.getVoteCountKey(proposalId, choice);
    const currentCount = this.state.voteCounts.get(countKey) || 0;
    this.state.voteCounts.set(countKey, currentCount + weight);
    const currentStatus = this.state.proposalStatus.get(proposalId) || { voted: 0, passed: false };
    this.state.proposalStatus.set(proposalId, { voted: currentStatus.voted + weight, passed: currentStatus.passed });
    return { ok: true, value: true };
  }

  tallyProposal(proposalId: number): Result<number> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const proposalRes = this.proposalTrait.getProposal(proposalId);
    if (!proposalRes.ok) return { ok: false, value: ERR_INVALID_PROPOSAL_ID };
    const proposal = proposalRes.value;
    const status = this.state.proposalStatus.get(proposalId);
    if (!status) return { ok: false, value: ERR_INVALID_STATUS };
    if (this.blockHeight <= proposal.end) return { ok: false, value: ERR_PROPOSAL_NOT_ACTIVE };
    const quorumMet = status.voted >= (proposal.quorum * proposal.totalEligible) / 100;
    if (!quorumMet) return { ok: false, value: ERR_QUORUM_NOT_MET };
    let maxChoice = 0;
    let maxCount = 0;
    for (const choice of proposal.options) {
      const countKey = this.getVoteCountKey(proposalId, choice);
      const count = this.state.voteCounts.get(countKey) || 0;
      if (count > maxCount) {
        maxCount = count;
        maxChoice = choice;
      }
    }
    this.state.proposalStatus.set(proposalId, { voted: status.voted, passed: true });
    return { ok: true, value: maxChoice };
  }

  getVote(proposalId: number, voter: string): Vote | null {
    const voteKey = this.getVoteKey(proposalId, voter);
    return this.state.votes.get(voteKey) || null;
  }

  getVoteCount(proposalId: number, choice: number): number {
    const countKey = this.getVoteCountKey(proposalId, choice);
    return this.state.voteCounts.get(countKey) || 0;
  }

  hasVoted(proposalId: number, voter: string): boolean {
    const voteKey = this.getVoteKey(proposalId, voter);
    return this.state.votes.has(voteKey);
  }

  getDelegation(delegator: string, proposalId: number): Delegation | null {
    const delegationKey = this.getDelegationKey(delegator, proposalId);
    return this.state.delegations.get(delegationKey) || null;
  }

  getProposalStatus(proposalId: number): ProposalStatus | null {
    return this.state.proposalStatus.get(proposalId) || null;
  }
}

describe("VotingCore", () => {
  let contract: VotingCoreMock;

  beforeEach(() => {
    contract = new VotingCoreMock();
    contract.reset();
  });

  it("sets eligibility contract successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setEligibilityContract("ST2NEW");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.eligibilityContract).toBe("ST2NEW");
  });

  it("rejects set eligibility by non-admin", () => {
    contract.caller = "ST1VOTER";
    const result = contract.setEligibilityContract("ST2NEW");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets proposal contract successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setProposalContract("ST3NEW");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.proposalContract).toBe("ST3NEW");
  });

  it("sets max proposals successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setMaxProposals(500);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.maxProposals).toBe(500);
  });

  it("rejects invalid max proposals", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setMaxProposals(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_QUORUM);
  });

  it("sets vote fee successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setVoteFee(20);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.voteFee).toBe(20);
  });

  it("casts vote successfully", () => {
    contract.proposalTrait.proposals.set(1, {
      active: true,
      start: 50,
      end: 150,
      options: [1, 2, 3],
      quorum: 50,
      totalEligible: 100,
    });
    const result = contract.castVote(1, 2);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const vote = contract.getVote(1, "ST1VOTER");
    expect(vote?.choice).toBe(2);
    expect(vote?.weight).toBe(1);
    expect(vote?.timestamp).toBe(100);
    expect(contract.getVoteCount(1, 2)).toBe(1);
    const status = contract.getProposalStatus(1);
    expect(status?.voted).toBe(1);
    expect(status?.passed).toBe(false);
    expect(contract.stxTransfers).toEqual([{ amount: 10, from: "ST1VOTER", to: "ST1ADMIN" }]);
  });

  it("rejects vote on invalid proposal", () => {
    const result = contract.castVote(0, 2);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PROPOSAL_ID);
  });

  it("rejects vote with invalid choice", () => {
    contract.proposalTrait.proposals.set(1, {
      active: true,
      start: 50,
      end: 150,
      options: [1, 2, 3],
      quorum: 50,
      totalEligible: 100,
    });
    const result = contract.castVote(1, 4);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CHOICE);
  });

  it("rejects vote without eligibility", () => {
    contract.proposalTrait.proposals.set(1, {
      active: true,
      start: 50,
      end: 150,
      options: [1, 2, 3],
      quorum: 50,
      totalEligible: 100,
    });
    contract.eligibilityTrait.hasEligibility = () => ({ ok: true, value: false });
    const result = contract.castVote(1, 2);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NO_ELIGIBILITY);
  });

  it("rejects double vote", () => {
    contract.proposalTrait.proposals.set(1, {
      active: true,
      start: 50,
      end: 150,
      options: [1, 2, 3],
      quorum: 50,
      totalEligible: 100,
    });
    contract.castVote(1, 2);
    const result = contract.castVote(1, 3);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ALREADY_VOTED);
  });

  it("rejects vote on expired proposal", () => {
    contract.proposalTrait.proposals.set(1, {
      active: true,
      start: 50,
      end: 99,
      options: [1, 2, 3],
      quorum: 50,
      totalEligible: 100,
    });
    const result = contract.castVote(1, 2);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PROPOSAL_EXPIRED);
  });

  it("delegates vote successfully", () => {
    const result = contract.delegateVote(1, "ST2DELEGATE", 200);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const delegation = contract.getDelegation("ST1VOTER", 1);
    expect(delegation?.delegate).toBe("ST2DELEGATE");
    expect(delegation?.expiry).toBe(200);
  });

  it("rejects self-delegation", () => {
    const result = contract.delegateVote(1, "ST1VOTER", 200);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DELEGATE);
  });

  it("rejects expired delegation", () => {
    const result = contract.delegateVote(1, "ST2DELEGATE", 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_DELEGATION_EXPIRED);
  });

  it("rejects delegated vote without delegation", () => {
    const result = contract.castDelegatedVote(1, 2, "ST1VOTER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_DELEGATE);
  });

  it("rejects delegated vote by wrong delegate", () => {
    contract.delegateVote(1, "ST3WRONG", 200);
    contract.caller = "ST2DELEGATE";
    const result = contract.castDelegatedVote(1, 2, "ST1VOTER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("tallies proposal successfully", () => {
    contract.proposalTrait.proposals.set(1, {
      active: true,
      start: 50,
      end: 150,
      options: [1, 2, 3],
      quorum: 50,
      totalEligible: 100,
    });
    contract.castVote(1, 2);
    contract.blockHeight = 151;
    contract.state.proposalStatus.set(1, { voted: 50, passed: false });
    contract.caller = "ST1ADMIN";
    const result = contract.tallyProposal(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
    const status = contract.getProposalStatus(1);
    expect(status?.passed).toBe(true);
  });

  it("rejects tally by non-admin", () => {
    const result = contract.tallyProposal(1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects tally without quorum", () => {
    contract.proposalTrait.proposals.set(1, {
      active: true,
      start: 50,
      end: 150,
      options: [1, 2, 3],
      quorum: 50,
      totalEligible: 100,
    });
    contract.castVote(1, 2);
    contract.blockHeight = 151;
    contract.state.proposalStatus.set(1, { voted: 49, passed: false });
    contract.caller = "ST1ADMIN";
    const result = contract.tallyProposal(1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_QUORUM_NOT_MET);
  });

  it("handles Clarity types correctly", () => {
    const proposalId = uintCV(1);
    expect(cvToString(proposalId)).toBe("u1");
  });
});