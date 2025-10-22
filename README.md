# VeriVote: Decentralized Pre-Vote Document Verification System

## Overview

VeriVote is a Web3 project built on the Stacks blockchain using Clarity smart contracts. It addresses real-world problems in voting systems, such as voter fraud, identity spoofing, and lack of transparency in elections, corporate governance, or DAO decision-making. By requiring pre-vote document verification (e.g., ID proofs, residency documents, or eligibility certificates), VeriVote ensures only verified participants can vote, leveraging blockchain's immutability and decentralization to create tamper-proof records.

### Key Problems Solved
- **Voter Fraud Prevention**: Traditional systems often rely on centralized authorities prone to manipulation. VeriVote decentralizes verification, using cryptographic hashes and oracles to confirm documents without revealing sensitive data.
- **Transparency and Auditability**: All verifications and votes are on-chain, allowing public audits while preserving privacy through zero-knowledge proofs (integrated via Clarity's capabilities).
- **Accessibility in Underserved Areas**: In regions with poor infrastructure, blockchain enables remote verification and voting without physical presence.
- **Corporate/DAO Governance**: Ensures shareholders or members prove ownership/eligibility before voting on proposals, reducing disputes.
- **Election Integrity**: Applicable to community elections, referendums, or even national pilots, minimizing duplicate or invalid votes.

The system involves 6 core smart contracts written in Clarity, providing a robust, modular architecture.

## Architecture

VeriVote operates as follows:
1. Users register and submit document hashes for verification.
2. An oracle or decentralized verifier confirms authenticity.
3. Verified users receive eligibility tokens.
4. Proposals are created and voted on by token holders.
5. Votes are tallied securely, with results revealed post-voting period.
6. All actions are logged for auditing.

The project uses Stacks' Bitcoin-anchored security for finality and SIP standards for tokens.

## Smart Contracts

The project consists of 6 solid Clarity smart contracts, each handling a specific aspect for modularity, security, and upgradability. Contracts are designed with error handling, access controls (e.g., principal checks), and event emissions for off-chain monitoring.

1. **UserRegistry.clar**  
   - Purpose: Manages user registration and storage of hashed documents (e.g., using SHA-256 for privacy).  
   - Key Functions:  
     - `register-user (user principal, doc-hash (buff 32))`: Registers a user with a document hash.  
     - `get-user-status (user principal)`: Retrieves verification status.  
     - Security: Only the user can update their own data; emits events on registration.  
   - Traits/Dependencies: None (base contract).

2. **DocumentVerifier.clar**  
   - Purpose: Handles document verification logic, integrating with external oracles for real-world checks (e.g., via Stacks oracles).  
   - Key Functions:  
     - `submit-for-verification (user principal, doc-type uint, oracle principal)`: Initiates verification request.  
     - `confirm-verification (oracle principal, user principal, is-valid bool)`: Oracle callback to mark as verified.  
     - Security: Restricted to whitelisted oracles; uses timeouts to prevent stalls.  
   - Traits/Dependencies: Interacts with UserRegistry for status updates.

3. **EligibilityToken.clar** (SIP-010 compliant fungible token)  
   - Purpose: Issues voting eligibility tokens (e.g., 1 token per verified user) to prevent multiple votes. Tokens are soulbound-like (non-transferable).  
   - Key Functions:  
     - `mint-eligibility (user principal)`: Mints token upon verification (called by DocumentVerifier).  
     - `check-balance (user principal)`: Verifies if user has eligibility.  
     - Security: Minting restricted to verifier contract; no transfer function.  
   - Traits/Dependencies: Implements ft-trait for fungible tokens.

4. **ProposalManager.clar**  
   - Purpose: Creates and manages voting proposals, storing details like description, options, and duration.  
   - Key Functions:  
     - `create-proposal (creator principal, description (string-ascii 256), options (list 10 uint), duration uint)`: Deploys a new proposal.  
     - `get-proposal-details (proposal-id uint)`: Retrieves proposal info.  
     - Security: Only verified admins or DAO members can create; proposal IDs are auto-incremented.  
   - Traits/Dependencies: Checks EligibilityToken for creator validity.

5. **VotingCore.clar**  
   - Purpose: Core voting logic, allowing verified users to cast votes on proposals.  
   - Key Functions:  
     - `cast-vote (user principal, proposal-id uint, choice uint)`: Records vote if eligible and within time.  
     - `has-voted (user principal, proposal-id uint)`: Checks if user already voted.  
     - Security: One vote per token; uses maps for vote storage to prevent double-spending.  
   - Traits/Dependencies: Integrates with EligibilityToken and ProposalManager.

6. **ResultsAggregator.clar**  
   - Purpose: Tallies votes and reveals results after proposal end, with optional quorum checks.  
   - Key Functions:  
     - `tally-votes (proposal-id uint)`: Computes results (called post-duration).  
     - `get-results (proposal-id uint)`: Public read of tallied outcomes.  
     - Security: Only callable after proposal expiry; emits final events.  
   - Traits/Dependencies: Reads from VotingCore; supports extensions for weighted voting.

## Installation and Setup

### Prerequisites
- Stacks CLI (for deployment and testing).
- Clarinet (Clarity development toolkit).
- Node.js (for any frontend integration, optional).

### Steps
1. Clone the repository:
   ```
   git clone this repo
   cd verivote
   ```
2. Install Clarinet:
   ```
   cargo install clarinet
   ```
3. Initialize the project:
   ```
   clarinet new verivote
   ```
   (Add the .clar files to `contracts/` directory.)
4. Test contracts:
   ```
   clarinet test
   ```
5. Deploy to Stacks testnet:
   ```
   clarinet deploy --testnet
   ```

## Usage

### For Developers
- Write tests in `tests/` using Clarinet's framework.
- Deploy each contract in sequence: Start with UserRegistry, then dependencies.
- Example interaction (in Clarinet console):
  ```
  ::advance_chain_tip 1
  (contract-call? .user-registry register-user tx-sender (sha256 "doc-content"))
  ```

### For Users
- Integrate with a dApp frontend (e.g., using Hiro Wallet for Stacks).
- Flow: Register → Verify Documents → Receive Token → Vote on Proposals → View Results.

## Security Considerations
- All contracts use principal-based access controls.
- Avoid storing raw documents; use hashes for privacy.
- Audits recommended before mainnet deployment.
- Potential integrations: Zero-knowledge proofs for enhanced privacy (via external libraries if Clarity supports).

## Roadmap
- v1.0: Core contracts and basic dApp.
- v1.1: Oracle integrations (e.g., Chainlink on Stacks).
- v2.0: Multi-chain support and mobile app.

## License
MIT License. See LICENSE file for details.