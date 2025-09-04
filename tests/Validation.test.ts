import { describe, expect, it, vi, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface ValidationRecord {
  status: number; // 0: Pending, 1: Verified, 2: Rejected, 3: Disputed
  startBlock: number;
  endBlock: number;
  yesVotes: number;
  noVotes: number;
  abstainVotes: number;
  totalVotes: number;
  totalStakeVoted: number;
}

interface ValidatorVote {
  vote: number;
  stakeAmount: number;
}

interface ValidatorStats {
  totalVotes: number;
  correctVotes: number;
  slashedAmount: number;
  reputation: number;
}

interface ContractState {
  owner: string;
  paused: boolean;
  totalValidators: number;
  quorumThreshold: number;
  reportsValidation: Map<number, ValidationRecord>;
  validatorVotes: Map<string, ValidatorVote>; // Key as `${reportId}-${validator}`
  validatorStats: Map<string, ValidatorStats>;
}

// Mock contract implementation
class ValidationMock {
  private state: ContractState = {
    owner: "deployer",
    paused: false,
    totalValidators: 0,
    quorumThreshold: 66,
    reportsValidation: new Map(),
    validatorVotes: new Map(),
    validatorStats: new Map(),
  };

  private VOTE_YES = 1;
  private VOTE_NO = 2;
  private VOTE_ABSTAIN = 3;
  private VOTING_PERIOD = 144;
  private MIN_STAKE_REQUIRED = 1000000;

  private ERR_NOT_AUTHORIZED = 100;
  private ERR_REPORT_NOT_FOUND = 101;
  private ERR_ALREADY_VOTED = 102;
  private ERR_VOTING_CLOSED = 103;
  private ERR_INSUFFICIENT_QUORUM = 104;
  private ERR_INVALID_VOTE = 105;
  private ERR_NOT_STAKED_VALIDATOR = 106;
  private ERR_VOTING_PERIOD_EXPIRED = 107;
  private ERR_DISPUTE_ALREADY_FILED = 108;
  private ERR_INVALID_STATUS = 109;
  private ERR_PAUSED = 110;

  private currentBlock = 1000; // Mock block height

  // Mock block height setter for tests
  setCurrentBlock(block: number) {
    this.currentBlock = block;
  }

  initiateValidation(reportId: number): ClarityResponse<boolean> {
    if (this.state.reportsValidation.has(reportId)) {
      return { ok: false, value: this.ERR_ALREADY_VOTED };
    }
    this.state.reportsValidation.set(reportId, {
      status: 0,
      startBlock: this.currentBlock,
      endBlock: this.currentBlock + this.VOTING_PERIOD,
      yesVotes: 0,
      noVotes: 0,
      abstainVotes: 0,
      totalVotes: 0,
      totalStakeVoted: 0,
    });
    return { ok: true, value: true };
  }

  voteOnReport(caller: string, reportId: number, vote: number): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (!this.state.validatorStats.has(caller)) {
      return { ok: false, value: this.ERR_NOT_STAKED_VALIDATOR };
    }
    const stake = this.state.validatorStats.get(caller)?.reputation || 0; // Using reputation as proxy for stake
    if (stake < this.MIN_STAKE_REQUIRED) {
      return { ok: false, value: this.ERR_NOT_STAKED_VALIDATOR };
    }
    if (![this.VOTE_YES, this.VOTE_NO, this.VOTE_ABSTAIN].includes(vote)) {
      return { ok: false, value: this.ERR_INVALID_VOTE };
    }
    const validation = this.state.reportsValidation.get(reportId);
    if (!validation) {
      return { ok: false, value: this.ERR_REPORT_NOT_FOUND };
    }
    const voteKey = `${reportId}-${caller}`;
    if (this.state.validatorVotes.has(voteKey)) {
      return { ok: false, value: this.ERR_ALREADY_VOTED };
    }
    if (this.currentBlock >= validation.endBlock) {
      return { ok: false, value: this.ERR_VOTING_PERIOD_EXPIRED };
    }
    this.state.validatorVotes.set(voteKey, { vote, stakeAmount: stake });
    if (vote === this.VOTE_YES) validation.yesVotes++;
    else if (vote === this.VOTE_NO) validation.noVotes++;
    else validation.abstainVotes++;
    validation.totalVotes++;
    validation.totalStakeVoted += stake;
    return { ok: true, value: true };
  }

  finalizeValidation(reportId: number): ClarityResponse<number> {
    const validation = this.state.reportsValidation.get(reportId);
    if (!validation) {
      return { ok: false, value: this.ERR_REPORT_NOT_FOUND };
    }
    if (this.currentBlock < validation.endBlock) {
      return { ok: false, value: this.ERR_VOTING_CLOSED };
    }
    const totalEffectiveVotes = validation.totalVotes - validation.abstainVotes;
    const yesPercent = totalEffectiveVotes > 0 ? (validation.yesVotes * 100) / totalEffectiveVotes : 0;
    const noPercent = totalEffectiveVotes > 0 ? (validation.noVotes * 100) / totalEffectiveVotes : 0;
    let newStatus = 0;
    if (yesPercent >= this.state.quorumThreshold) newStatus = 1;
    else if (noPercent >= this.state.quorumThreshold) newStatus = 2;
    if (newStatus === 0) {
      return { ok: false, value: this.ERR_INSUFFICIENT_QUORUM };
    }
    validation.status = newStatus;
    // Mock slashing and reputation update
    this.state.validatorVotes.forEach((voteInfo, key) => {
      if (!key.startsWith(`${reportId}-`)) return;
      const validator = key.split('-')[1];
      const stats = this.state.validatorStats.get(validator);
      if (stats) {
        stats.totalVotes++;
        const correct = (newStatus === 1 && voteInfo.vote === this.VOTE_YES) || (newStatus === 2 && voteInfo.vote === this.VOTE_NO);
        if (correct) {
          stats.correctVotes++;
          stats.reputation += 1;
        } else if (voteInfo.vote !== this.VOTE_ABSTAIN) {
          stats.reputation -= 1;
          stats.slashedAmount += voteInfo.stakeAmount / 10;
        }
      }
    });
    return { ok: true, value: newStatus };
  }

  fileDispute(caller: string, reportId: number, reason: string): ClarityResponse<boolean> {
    const validation = this.state.reportsValidation.get(reportId);
    if (!validation) {
      return { ok: false, value: this.ERR_REPORT_NOT_FOUND };
    }
    if (![1, 2].includes(validation.status)) {
      return { ok: false, value: this.ERR_INVALID_STATUS };
    }
    // Assume no disputes map for mock, always succeed if conditions met
    return { ok: true, value: true };
  }

  registerValidator(caller: string): ClarityResponse<boolean> {
    if (this.state.validatorStats.has(caller)) {
      return { ok: false, value: this.ERR_ALREADY_VOTED };
    }
    this.state.validatorStats.set(caller, {
      totalVotes: 0,
      correctVotes: 0,
      slashedAmount: 0,
      reputation: 100,
    });
    this.state.totalValidators++;
    return { ok: true, value: true };
  }

  pauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.owner) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.owner) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.paused = false;
    return { ok: true, value: true };
  }

  setQuorumThreshold(caller: string, newThreshold: number): ClarityResponse<boolean> {
    if (caller !== this.state.owner) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    if (newThreshold <= 50 || newThreshold > 100) {
      return { ok: false, value: this.ERR_INVALID_VOTE };
    }
    this.state.quorumThreshold = newThreshold;
    return { ok: true, value: true };
  }

  getValidationStatus(reportId: number): ClarityResponse<ValidationRecord | undefined> {
    return { ok: true, value: this.state.reportsValidation.get(reportId) };
  }

  getValidatorVote(reportId: number, validator: string): ClarityResponse<ValidatorVote | undefined> {
    return { ok: true, value: this.state.validatorVotes.get(`${reportId}-${validator}`) };
  }

  getValidatorStats(validator: string): ClarityResponse<ValidatorStats | undefined> {
    return { ok: true, value: this.state.validatorStats.get(validator) };
  }

  isContractPaused(): ClarityResponse<boolean> {
    return { ok: true, value: this.state.paused };
  }

  getQuorumThreshold(): ClarityResponse<number> {
    return { ok: true, value: this.state.quorumThreshold };
  }
}

// Test setup
const accounts = {
  deployer: "deployer",
  validator1: "validator_1",
  validator2: "validator_2",
  validator3: "validator_3",
  user: "user_1",
};

describe("Validation Contract", () => {
  let contract: ValidationMock;

  beforeEach(() => {
    contract = new ValidationMock();
    vi.resetAllMocks();
    // Register validators
    contract.registerValidator(accounts.validator1);
    contract.registerValidator(accounts.validator2);
    contract.registerValidator(accounts.validator3);
    // Set initial reputation high enough
    const stats1 = contract.getValidatorStats(accounts.validator1).value!;
    stats1.reputation = 2000000;
    const stats2 = contract.getValidatorStats(accounts.validator2).value!;
    stats2.reputation = 2000000;
    const stats3 = contract.getValidatorStats(accounts.validator3).value!;
    stats3.reputation = 2000000;
  });

  it("should initiate validation for a report", () => {
    const result = contract.initiateValidation(1);
    expect(result).toEqual({ ok: true, value: true });
    const status = contract.getValidationStatus(1).value!;
    expect(status.status).toBe(0);
    expect(status.startBlock).toBe(1000);
    expect(status.endBlock).toBe(1000 + 144);
  });

  it("should allow validators to vote on a report", () => {
    contract.initiateValidation(1);
    const vote1 = contract.voteOnReport(accounts.validator1, 1, 1); // YES
    expect(vote1).toEqual({ ok: true, value: true });
    const vote2 = contract.voteOnReport(accounts.validator2, 1, 1); // YES
    expect(vote2).toEqual({ ok: true, value: true });
    const status = contract.getValidationStatus(1).value!;
    expect(status.yesVotes).toBe(2);
    expect(status.totalVotes).toBe(2);
  });

  it("should prevent non-validators from voting", () => {
    contract.initiateValidation(1);
    const vote = contract.voteOnReport(accounts.user, 1, 1);
    expect(vote).toEqual({ ok: false, value: 106 });
  });

  it("should prevent double voting", () => {
    contract.initiateValidation(1);
    contract.voteOnReport(accounts.validator1, 1, 1);
    const secondVote = contract.voteOnReport(accounts.validator1, 1, 2);
    expect(secondVote).toEqual({ ok: false, value: 102 });
  });

  it("should finalize validation after period with quorum", () => {
    contract.initiateValidation(1);
    contract.voteOnReport(accounts.validator1, 1, 1); // YES
    contract.voteOnReport(accounts.validator2, 1, 1); // YES
    contract.voteOnReport(accounts.validator3, 1, 2); // NO
    contract.setCurrentBlock(1000 + 145); // After period
    const finalize = contract.finalizeValidation(1);
    expect(finalize).toEqual({ ok: true, value: 1 }); // Verified
    const status = contract.getValidationStatus(1).value!;
    expect(status.status).toBe(1);
    // Check reputation updates
    const stats3 = contract.getValidatorStats(accounts.validator3).value!;
    expect(stats3.reputation).toBe(1999999); // Decreased
    expect(stats3.slashedAmount).toBe(200000); // 10% of 2M
  });

  it("should allow filing dispute on finalized report", () => {
    contract.initiateValidation(1);
    contract.voteOnReport(accounts.validator1, 1, 1);
    contract.voteOnReport(accounts.validator2, 1, 1);
    contract.setCurrentBlock(1000 + 145);
    contract.finalizeValidation(1);
    const dispute = contract.fileDispute(accounts.user, 1, "Invalid evidence");
    expect(dispute).toEqual({ ok: true, value: true });
  });

  it("should pause and unpause contract", () => {
    const pause = contract.pauseContract(accounts.deployer);
    expect(pause).toEqual({ ok: true, value: true });
    expect(contract.isContractPaused()).toEqual({ ok: true, value: true });
    const voteDuringPause = contract.voteOnReport(accounts.validator1, 1, 1);
    expect(voteDuringPause).toEqual({ ok: false, value: 110 });
    const unpause = contract.unpauseContract(accounts.deployer);
    expect(unpause).toEqual({ ok: true, value: true });
    expect(contract.isContractPaused()).toEqual({ ok: true, value: false });
  });

  it("should allow owner to set quorum threshold", () => {
    const setThreshold = contract.setQuorumThreshold(accounts.deployer, 70);
    expect(setThreshold).toEqual({ ok: true, value: true });
    expect(contract.getQuorumThreshold()).toEqual({ ok: true, value: 70 });
  });

  it("should prevent invalid quorum threshold", () => {
    const setThreshold = contract.setQuorumThreshold(accounts.deployer, 40);
    expect(setThreshold).toEqual({ ok: false, value: 105 });
  });
});