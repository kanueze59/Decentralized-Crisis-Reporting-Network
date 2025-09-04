# 🌍 Decentralized Crisis Reporting Network

Welcome to a revolutionary Web3 platform that empowers citizens to report real-time crises (like natural disasters, public safety threats, or humanitarian emergencies) while ensuring accuracy through on-chain validation. Using the Stacks blockchain and Clarity smart contracts, this project incentivizes truthful reporting with tokens, crowdsources validation to prevent misinformation, and provides verifiable situational awareness for responders, governments, and communities. It solves the real-world problem of unreliable information during crises by decentralizing trust and rewarding participation.

## ✨ Features

🔥 Citizen-submitted crisis reports with geolocation, descriptions, and evidence hashes  
🎁 Token rewards for validated reports to encourage timely submissions  
✅ On-chain validation by staked validators to ensure accuracy and filter spam  
📊 Immutable ledger of verified crises for real-time analytics and historical review  
🛡️ Staking mechanism for validators with slashing for bad behavior  
🗳️ Governance for community-driven updates to reward parameters and rules  
🚫 Dispute resolution to handle contested reports  
🌐 Integration-friendly API for off-chain apps (e.g., mobile reporting tools)

## 🛠 How It Works

**For Reporters (Citizens)**  
- Observe a crisis and gather evidence (e.g., photos, videos—generate hashes off-chain).  
- Submit a report via the ReportSubmission contract, including location, description, and evidence hash.  
- If validated by enough validators, receive tokens from the RewardPool contract as an incentive.  

**For Validators**  
- Stake tokens in the Staking contract to become eligible.  
- Review pending reports through the Validation contract and vote on their accuracy.  
- Earn rewards for correct validations; get slashed for malicious or incorrect votes.  

**For Users/Responders**  
- Query verified reports via the Analytics contract for real-time situational awareness.  
- Participate in governance votes using the Governance contract to adjust system parameters (e.g., reward amounts).  

**Overall Flow**  
1. A crisis occurs—citizen submits report.  
2. Validators stake and vote to validate.  
3. If consensus reached, report is marked verified, reporter rewarded, validators compensated.  
4. Disputes can be filed and resolved on-chain.  
5. All data is immutable on Stacks for transparency and auditability.  

This setup involves 8 smart contracts written in Clarity, ensuring modularity, security, and scalability.

## 📂 Smart Contracts Overview

1. **TokenContract** (SIP-10 Fungible Token): Manages the native incentive token (e.g., CRT - Crisis Report Token) for rewards and staking. Includes minting, burning, and transfer functions.  
2. **ReportSubmission**: Handles submission of new crisis reports, storing details like reporter principal, timestamp, geolocation, description, and evidence hash. Emits events for new reports.  
3. **Validation**: Allows staked validators to vote on report accuracy. Tracks votes, enforces quorum, and finalizes validation status.  
4. **RewardPool**: Manages a pool of tokens for distributing rewards to reporters and validators. Funds can be added via donations or governance.  
5. **Staking**: Enables users to stake tokens to become validators. Includes lock-up periods, slashing logic for bad votes, and unstaking.  
6. **Governance**: Facilitates DAO-style proposals and voting on system changes (e.g., reward multipliers, validation thresholds). Uses token-weighted voting.  
7. **DisputeResolution**: Allows filing disputes on validated reports, with a separate voting round by high-stake validators. Resolves to uphold or reverse decisions.  
8. **Analytics**: Provides read-only queries for aggregated data, like verified reports by location or time, without modifying state.  

## 🚀 Getting Started

- Clone the repo and deploy contracts to Stacks testnet using Clarinet.  
- Interact via Clarity console: e.g., call `register-report` in ReportSubmission.  
- Build a frontend dApp for easy reporting and validation.  

This project promotes accurate crisis response while fostering a token economy—join the fight against misinformation!